// Pure forecast math for the Gravey Weather plugin. Qt-free so Node can
// unit-test the color bands and hi-lo bar construction.

var BLOCK_CHAR = "\u2588"
var EMPTY_CHAR = "\u2591"
var DEFAULT_BLOCK_COUNT = 28
var TIMELINE_SLOTS = 24

// Fahrenheit bands the panel paints. Colors step every 5°F from hot red
// down to deep navy. The old decade anchors (90/80/70/…) stay the same;
// the half-steps in between are intermediate hues.
var TEMP_BANDS = [
  { min: 95, color: "#A01820", name: "deep red" },
  { min: 90, color: "#CE2029", name: "firetruck red" },
  { min: 85, color: "#E74C1C", name: "red-orange" },
  { min: 80, color: "#FF7A00", name: "orange" },
  { min: 75, color: "#E89104", name: "amber" },
  { min: 70, color: "#C9A208", name: "dark yellow" },
  { min: 65, color: "#7CAB26", name: "yellow-green" },
  { min: 60, color: "#2F9E44", name: "green" },
  { min: 55, color: "#249A67", name: "green-teal" },
  { min: 50, color: "#1A9B8A", name: "blue-green" },
  { min: 45, color: "#2289A0", name: "teal-blue" },
  { min: 40, color: "#2B6CB0", name: "blue" },
  { min: 35, color: "#24509A", name: "mid blue" },
  { min: 30, color: "#1E3A8A", name: "darker blue" },
  { min: 25, color: "#152B68", name: "navy" },
  { min: -Infinity, color: "#0F2347", name: "deep navy" }
]

function parseLocationFile(raw) {
  var unset = { name: "", latitude: null, longitude: null }
  try {
    var data = JSON.parse(String(raw || ""))
    if (!data || typeof data !== "object") return unset

    var latitude = parseFloat(data.latitude)
    var longitude = parseFloat(data.longitude)
    var hasCoordinates = !isNaN(latitude) && !isNaN(longitude)
    return {
      name: typeof data.name === "string" ? data.name.replace(/^\s+|\s+$/g, "") : "",
      latitude: hasCoordinates ? latitude : null,
      longitude: hasCoordinates ? longitude : null
    }
  } catch (e) {
    return unset
  }
}

function parseGeocodingResults(raw) {
  try {
    var data = JSON.parse(String(raw || "{}"))
    var results = data.results
    if (!results || !results.length) return []

    var out = []
    for (var i = 0; i < results.length; i++) {
      var r = results[i]
      if (!r || !r.name || r.latitude === undefined || r.longitude === undefined) continue
      var region = [r.admin1, r.country].filter(function(part) { return !!part }).join(", ")
      out.push({
        name: String(r.name),
        description: region,
        latitude: r.latitude,
        longitude: r.longitude
      })
    }
    return out
  } catch (e) {
    return []
  }
}

function locationCommit(text, suggestions, selectedIndex) {
  var name = String(text || "").replace(/^\s+|\s+$/g, "")
  if (name === "") return { name: "", latitude: null, longitude: null }

  var choices = suggestions || []
  var index = Math.max(0, Math.min(parseInt(selectedIndex, 10) || 0, choices.length - 1))
  var suggestion = choices[index]
  if (suggestion) return suggestion

  return { name: name, latitude: null, longitude: null }
}

function parseIpLocation(raw) {
  try {
    var data = JSON.parse(String(raw || ""))
    if (!data || data.success === false) return null
    var latitude = parseFloat(data.latitude)
    var longitude = parseFloat(data.longitude)
    if (isNaN(latitude) || isNaN(longitude)) return null
    var name = String(data.city || data.region || "").replace(/^\s+|\s+$/g, "")
    return { name: name, latitude: latitude, longitude: longitude }
  } catch (e) {
    return null
  }
}

function roundedTemp(value) {
  if (value === undefined || value === null || value === "") return ""
  var n = parseFloat(String(value))
  return isNaN(n) ? "" : Math.round(n)
}

function toFahrenheit(celsius) {
  var n = parseFloat(String(celsius))
  return isNaN(n) ? NaN : (n * 9 / 5) + 32
}

function toCelsius(fahrenheit) {
  var n = parseFloat(String(fahrenheit))
  return isNaN(n) ? NaN : (n - 32) * 5 / 9
}

function normalizedUnit(value) {
  return String(value || "").replace(/^\s+|\s+$/g, "").toLowerCase()
}

function localeUsesImperial(localeName) {
  var name = String(localeName || "").replace(".", "_")
  return /^en[_-]US($|[_.-])/.test(name) || /^en[_-]LR($|[_.-])/.test(name) || /^my($|[_.-])/.test(name)
}

function shouldUseImperial(unitOverride, localeName) {
  var unit = normalizedUnit(unitOverride)
  if (unit === "imperial") return true
  if (unit === "metric") return false
  return localeUsesImperial(localeName)
}

function dayName(dateString, formatter) {
  if (!dateString) return ""
  var d = new Date(dateString + "T12:00:00")
  if (isNaN(d.getTime())) return ""
  if (formatter) return formatter(d)
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()]
}

function forecastDayLabel(dateString, todayString, formatter) {
  if (!dateString) return ""
  if (String(dateString).slice(0, 10) === String(todayString || "").slice(0, 10)) return "Today"
  var name = dayName(dateString, formatter)
  return name ? name.slice(0, 3) : ""
}

function colorForTempF(tempF) {
  var n = parseFloat(String(tempF))
  if (isNaN(n)) return TEMP_BANDS[TEMP_BANDS.length - 1].color
  for (var i = 0; i < TEMP_BANDS.length; i++) {
    if (n >= TEMP_BANDS[i].min) return TEMP_BANDS[i].color
  }
  return TEMP_BANDS[TEMP_BANDS.length - 1].color
}

function colorForDisplayTemp(temp, useImperial) {
  return colorForTempF(useImperial ? temp : toFahrenheit(temp))
}

function tempLegendEntries(useImperial) {
  var imperial = useImperial === true
  var entries = []
  for (var i = 0; i < TEMP_BANDS.length; i++) {
    var band = TEMP_BANDS[i]
    var minF = band.min
    var label
    if (!isFinite(minF)) {
      label = imperial ? "<25\u00b0" : ("<" + roundedTemp(toCelsius(25)) + "\u00b0")
    } else {
      var display = imperial ? minF : roundedTemp(toCelsius(minF))
      label = display + "\u00b0"
    }
    entries.push({
      color: band.color,
      label: label,
      minF: isFinite(minF) ? minF : null
    })
  }
  return entries
}

function openMeteoForecastUrl(latitude, longitude) {
  return "https://api.open-meteo.com/v1/forecast"
    + "?latitude=" + encodeURIComponent(String(latitude))
    + "&longitude=" + encodeURIComponent(String(longitude))
    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,relative_humidity_2m_max,sunrise,sunset"
    + "&hourly=temperature_2m,relative_humidity_2m,precipitation,weather_code"
    + "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day"
    + "&forecast_days=7"
    + "&timezone=auto"
}

function nwsActiveAlertsUrl(latitude, longitude) {
  return "https://api.weather.gov/alerts/active"
    + "?point=" + encodeURIComponent(String(latitude) + "," + String(longitude))
}

function nhcCurrentStormsUrl() {
  return "https://www.nhc.noaa.gov/CurrentStorms.json"
}

function nhcAtlanticOutlookUrl() {
  return "https://www.nhc.noaa.gov/xml/TWOAT.xml"
}

var LOCAL_ALERT_EVENT_RE = /(tornado|severe\s+thunderstorm|thunderstorm|tropical\s+storm|hurricane|storm\s+(warning|watch)|extreme\s+wind|flash\s+flood)/i

function isLocalSevereAlertEvent(event) {
  return LOCAL_ALERT_EVENT_RE.test(String(event || ""))
}

function alertSeverityRank(severity, event) {
  var e = String(event || "").toLowerCase()
  if (/warning/.test(e)) return 0
  if (/watch/.test(e)) return 1
  var s = String(severity || "").toLowerCase()
  if (s === "extreme") return 0
  if (s === "severe") return 1
  if (s === "moderate") return 2
  return 3
}

function alertAccentColor(event, severity) {
  var e = String(event || "").toLowerCase()
  if (/tornado/.test(e) && /warning/.test(e)) return "#CE2029"
  if (/warning/.test(e)) return "#E74C1C"
  if (/watch/.test(e)) return "#FF7A00"
  if (String(severity || "").toLowerCase() === "extreme") return "#CE2029"
  if (String(severity || "").toLowerCase() === "severe") return "#E74C1C"
  return "#E89104"
}

function parseNwsAlerts(raw) {
  try {
    var data = JSON.parse(String(raw || ""))
    var features = data && data.features ? data.features : []
    var alerts = []
    for (var i = 0; i < features.length; i++) {
      var props = features[i] && features[i].properties ? features[i].properties : null
      if (!props) continue
      if (String(props.status || "").toLowerCase() === "test") continue
      if (!isLocalSevereAlertEvent(props.event)) continue
      var headline = typeof props.headline === "string" ? props.headline.replace(/^\s+|\s+$/g, "") : ""
      var event = typeof props.event === "string" ? props.event.replace(/^\s+|\s+$/g, "") : "Alert"
      alerts.push({
        id: props.id || (features[i].id || String(i)),
        event: event,
        severity: props.severity || "",
        urgency: props.urgency || "",
        certainty: props.certainty || "",
        headline: headline || event,
        area: typeof props.areaDesc === "string" ? props.areaDesc.replace(/^\s+|\s+$/g, "") : "",
        expires: props.ends || props.expires || "",
        accent: alertAccentColor(event, props.severity)
      })
    }
    alerts.sort(function(a, b) {
      return alertSeverityRank(a.severity, a.event) - alertSeverityRank(b.severity, b.event)
    })
    return alerts
  } catch (e) {
    return []
  }
}

function nhcClassificationLabel(code) {
  switch (String(code || "").toUpperCase()) {
    case "HU": return "Hurricane"
    case "TS": return "Tropical Storm"
    case "TD": return "Tropical Depression"
    case "SS": return "Subtropical Storm"
    case "SD": return "Subtropical Depression"
    case "PT": return "Potential Tropical Cyclone"
    case "PC": return "Post-Tropical Cyclone"
    case "TY": return "Typhoon"
    case "ST": return "Super Typhoon"
    default: return code ? String(code).toUpperCase() : "Tropical System"
  }
}

function compassFromDegrees(deg) {
  var n = parseFloat(String(deg))
  if (isNaN(n)) return ""
  var dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
  var idx = Math.round((((n % 360) + 360) % 360) / 22.5) % 16
  return dirs[idx]
}

function nhcBasinRank(id) {
  var text = String(id || "").toLowerCase()
  var prefix = text.slice(0, 2)
  if (prefix === "al" || prefix === "at") return 0
  if (prefix === "ep") return 1
  if (prefix === "cp") return 2
  return 3
}

function nhcOceanLabel(idOrText) {
  var text = String(idOrText || "")
  var compact = text.replace(/[^a-zA-Z0-9]/g, "").toLowerCase()
  var prefix = compact.slice(0, 2)
  if (prefix === "al" || prefix === "at") return "Atlantic"
  if (prefix === "ep") return "East Pacific"
  if (prefix === "cp") return "Central Pacific"
  if (/eastpacific|easternpacific/i.test(compact) || /east\s+pacific|eastern\s+pacific/i.test(text)) return "East Pacific"
  if (/centralpacific/i.test(compact) || /central\s+pacific/i.test(text)) return "Central Pacific"
  if (/atlantic|caribbean|gulf/i.test(text)) return "Atlantic"
  return "Atlantic"
}

function nhcShortName(title, fallbackName) {
  if (fallbackName) return String(fallbackName)
  var raw = String(title || "").replace(/^\s+|\s+$/g, "")
  var paren = raw.match(/\(([^)]+)\)/)
  if (paren) {
    var inside = paren[1].replace(/^\s+|\s+$/g, "")
    if (/^(AL|EP|CP)\d+/i.test(inside)) return inside.toUpperCase()
    if (/remnants of\s+/i.test(inside)) return inside.replace(/remnants of\s+/i, "").replace(/^\s+|\s+$/g, "")
    return inside
  }
  return raw
}

function nhcChanceText(chance48, chance7) {
  if (chance48) return String(chance48)
  if (chance7) return String(chance7)
  return ""
}

function nhcChancePercent(chance) {
  var n = parseInt(String(chance || "").replace("%", ""), 10)
  return isNaN(n) ? NaN : n
}

function nhcIconKind(options) {
  options = options || {}
  var title = String(options.title || "")
  var name = String(options.name || "")
  var code = String(options.classificationCode || "").toUpperCase()
  var kind = String(options.kind || "")

  if (code === "PC" || /remnant|post-tropical|post tropical/i.test(title) || /remnant|post-tropical/i.test(name))
    return "remnants"
  if (code === "HU" || code === "TY" || code === "ST")
    return "hurricane"
  if (code === "TS" || code === "SS" || code === "PT")
    return "storm"
  if (code === "TD" || code === "SD")
    return "depression"
  if (kind === "storm")
    return "depression"

  var pct = nhcChancePercent(options.chance)
  if (isNaN(pct) || pct <= 0) return "formationNone"
  if (pct < 40) return "formationLow"
  if (pct <= 60) return "formationMedium"
  return "formationHigh"
}

function parseNhcStorms(raw) {
  try {
    var data = JSON.parse(String(raw || ""))
    var storms = data && data.activeStorms ? data.activeStorms : []
    var out = []
    for (var i = 0; i < storms.length; i++) {
      var s = storms[i]
      if (!s || typeof s !== "object") continue
      var classification = nhcClassificationLabel(s.classification)
      var intensity = s.intensity === undefined || s.intensity === null || s.intensity === ""
        ? ""
        : String(s.intensity)
      var movement = ""
      var dir = compassFromDegrees(s.movementDir)
      var speed = parseFloat(String(s.movementSpeed))
      if (dir && !isNaN(speed)) movement = dir + " at " + Math.round(speed) + " kt"
      else if (dir) movement = dir
      else if (!isNaN(speed)) movement = Math.round(speed) + " kt"
      var advisoryUrl = ""
      if (s.forecastGraphics && s.forecastGraphics.url) advisoryUrl = s.forecastGraphics.url
      else if (s.publicAdvisory && s.publicAdvisory.url) advisoryUrl = s.publicAdvisory.url
      else if (s.binNumber) {
        var bin = String(s.binNumber).toLowerCase()
        advisoryUrl = "https://www.nhc.noaa.gov/graphics_" + bin + ".shtml"
      }
      var ocean = nhcOceanLabel(s.binNumber || s.id || "")
      var blurbParts = []
      if (intensity !== "") blurbParts.push(classification + " · " + intensity + " kt")
      else blurbParts.push(classification)
      var where = [s.latitude || "", s.longitude || "", movement, s.pressure ? String(s.pressure) + " mb" : ""]
        .filter(function(part) { return part && String(part).replace(/^\s+|\s+$/g, "") !== "" })
        .join(" · ")
      if (where) blurbParts.push(where)
      var row = {
        id: s.id || String(i),
        name: nhcShortName("", s.name || "Unnamed"),
        ocean: ocean,
        chance: "100%",
        chanceLabel: "formed",
        blurb: blurbParts.join("\n"),
        classification: classification,
        classificationCode: s.classification || "",
        intensityKt: intensity,
        intensityText: intensity === "" ? classification : classification + " · " + intensity + " kt",
        position: [s.latitude || "", s.longitude || ""].join(" ").replace(/^\s+|\s+$/g, ""),
        movement: movement,
        pressure: s.pressure ? String(s.pressure) + " mb" : "",
        lastUpdate: s.lastUpdate || "",
        url: advisoryUrl || "https://www.nhc.noaa.gov/",
        basinRank: nhcBasinRank(s.binNumber || s.id),
        kind: "storm"
      }
      row.iconKind = nhcIconKind(row)
      out.push(row)
    }
    out.sort(function(a, b) {
      if (a.basinRank !== b.basinRank) return a.basinRank - b.basinRank
      return String(a.name).localeCompare(String(b.name))
    })
    return out
  } catch (e) {
    return []
  }
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/\r/g, "")
}

function collapseWhitespace(text) {
  return String(text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").replace(/^\s+|\s+$/g, "")
}

function parseNhcOutlook(raw) {
  var text = String(raw || "")
  var descMatch = text.match(/<item>[\s\S]*?<description>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/description>/i)
  if (!descMatch) return []
  var body = collapseWhitespace(stripHtml(descMatch[1]))
  if (!body) return []

  var systems = []
  var headerRe = /^(.+?\([^)]+\))\s*:\s*$/gm
  var headers = []
  var match
  while ((match = headerRe.exec(body)) !== null) {
    headers.push({ title: match[1].replace(/^\s+|\s+$/g, ""), index: match.index, end: match.index + match[0].length })
  }
  if (headers.length === 0) {
    if (/formation chance/i.test(body) || /tropical/i.test(body)) {
      var summary = body.replace(/^[\s\S]*?(For the North Atlantic[\s\S]*?:)\s*/i, "")
      summary = collapseWhitespace(summary).slice(0, 280)
      if (summary) {
        systems.push({
          id: "outlook",
          title: "Atlantic Tropical Weather Outlook",
          name: "Outlook",
          ocean: "Atlantic",
          chance: "",
          chanceLabel: "",
          blurb: summary,
          summary: summary,
          chance48: "",
          chance7: "",
          url: "https://www.nhc.noaa.gov/",
          kind: "outlook",
          basinRank: 0,
          iconKind: "formationNone"
        })
      }
    }
    return systems
  }

  for (var i = 0; i < headers.length; i++) {
    var start = headers[i].end
    var stop = i + 1 < headers.length ? headers[i + 1].index : body.length
    var chunk = collapseWhitespace(body.slice(start, stop))
    var chance48 = ""
    var chance7 = ""
    var m48 = chunk.match(/Formation chance through 48 hours[^\n]*?([\d]{1,3})\s*percent/i)
    var m7 = chunk.match(/Formation chance through 7 days[^\n]*?([\d]{1,3})\s*percent/i)
    if (m48) chance48 = m48[1] + "%"
    if (m7) chance7 = m7[1] + "%"
    var summary = chunk
      .replace(/\*\s*Formation chance through 48 hours[\s\S]*$/i, "")
      .replace(/\*\s*Formation chance through 7 days[\s\S]*$/i, "")
    summary = collapseWhitespace(summary).slice(0, 280)
    var chance = nhcChanceText(chance48, chance7)
    var blurbBits = []
    if (summary) blurbBits.push(summary)
    if (chance48 || chance7) {
      blurbBits.push([
        chance48 ? ("48h " + chance48) : "",
        chance7 ? ("7d " + chance7) : ""
      ].filter(function(part) { return part !== "" }).join(" · "))
    }
    systems.push({
      id: "outlook-" + i,
      title: headers[i].title,
      name: nhcShortName(headers[i].title, ""),
      ocean: nhcOceanLabel(headers[i].title),
      chance: chance,
      chanceLabel: chance,
      blurb: blurbBits.join("\n"),
      summary: summary,
      chance48: chance48,
      chance7: chance7,
      url: "https://www.nhc.noaa.gov/",
      kind: "outlook",
      basinRank: 0,
      iconKind: nhcIconKind({
        kind: "outlook",
        title: headers[i].title,
        name: nhcShortName(headers[i].title, ""),
        chance: chance
      })
    })
  }
  return systems
}

function isRainWeatherCode(code) {
  var c = parseInt(String(code || ""), 10)
  if (isNaN(c)) return false
  return (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || (c >= 95 && c <= 99)
}

function isThunderWeatherCode(code) {
  var c = parseInt(String(code || ""), 10)
  if (isNaN(c)) return false
  return c === 95 || c === 96 || c === 99
}

function isRaining(weatherCode, precipitation) {
  var precip = parseFloat(String(precipitation))
  if (!isNaN(precip) && precip > 0) return true
  return isRainWeatherCode(weatherCode)
}

function timelineWeatherIcon(raining, thundering) {
  if (thundering) return ""
  if (raining) return ""
  return ""
}

function hourFromIso(time) {
  var stamp = String(time || "")
  var match = stamp.match(/T(\d{2})/)
  if (!match) return NaN
  return parseInt(match[1], 10)
}

function dateFromIso(time) {
  return String(time || "").slice(0, 10)
}

function hourLabel(hour) {
  var h = parseInt(hour, 10)
  if (isNaN(h)) return ""
  h = ((h % 24) + 24) % 24
  var hour12 = h % 12
  if (hour12 === 0) hour12 = 12
  return hour12 + (h < 12 ? "a" : "p")
}

function parseIsoClock(iso) {
  var match = String(iso || "").match(/T(\d{2}):(\d{2})/)
  if (!match) return null
  var hour = parseInt(match[1], 10)
  var minute = parseInt(match[2], 10)
  if (isNaN(hour) || isNaN(minute)) return null
  hour = ((hour % 24) + 24) % 24
  minute = Math.max(0, Math.min(59, minute))
  return { hour: hour, minute: minute, fraction: hour + minute / 60 }
}

function clockLabel(hour, minute) {
  var h = parseInt(hour, 10)
  var m = parseInt(minute, 10)
  if (isNaN(h)) return ""
  if (isNaN(m)) m = 0
  h = ((h % 24) + 24) % 24
  m = Math.max(0, Math.min(59, m))
  var hour12 = h % 12
  if (hour12 === 0) hour12 = 12
  var mm = String(m)
  if (mm.length < 2) mm = "0" + mm
  return hour12 + ":" + mm + (h < 12 ? "a" : "p")
}

function sunEventsForDate(report, dateString) {
  var daily = report && report.daily ? report.daily : null
  if (!daily || !daily.time || !daily.time.length) return []
  var date = String(dateString || "").slice(0, 10)
  var index = -1
  for (var i = 0; i < daily.time.length; i++) {
    if (String(daily.time[i]).slice(0, 10) === date) {
      index = i
      break
    }
  }
  if (index < 0) return []

  var events = []
  var kinds = [
    { key: "sunrise", kind: "sunrise", icon: "" },
    { key: "sunset", kind: "sunset", icon: "" }
  ]
  for (var k = 0; k < kinds.length; k++) {
    var series = daily[kinds[k].key]
    if (!series || series[index] === undefined || series[index] === null) continue
    var clock = parseIsoClock(series[index])
    if (!clock) continue
    events.push({
      kind: kinds[k].kind,
      icon: kinds[k].icon,
      timeLabel: clockLabel(clock.hour, clock.minute),
      hour: clock.hour,
      minute: clock.minute,
      fraction: clock.fraction
    })
  }
  return events
}

function timelineTitle(dateString, todayString, formatter) {
  if (!dateString) return "Today"
  if (String(dateString).slice(0, 10) === String(todayString || "").slice(0, 10)) return "Today"
  return dayName(dateString, formatter) || dateString
}

function resolveSelectedDate(selectedDate, todayString, availableDates) {
  var today = String(todayString || "").slice(0, 10)
  var selected = String(selectedDate || "").slice(0, 10)
  var dates = availableDates || []
  if (selected && dates.indexOf(selected) !== -1) return selected
  if (today && dates.indexOf(today) !== -1) return today
  return dates.length ? dates[0] : today
}

function parseHourlyHours(report) {
  var hourly = report && report.hourly ? report.hourly : null
  if (!hourly || !hourly.time || !hourly.time.length) return []

  var result = []
  for (var i = 0; i < hourly.time.length; i++) {
    var time = hourly.time[i]
    var tempC = parseFloat(String(hourly.temperature_2m ? hourly.temperature_2m[i] : ""))
    if (isNaN(tempC)) continue
    var humidity = roundedTemp(hourly.relative_humidity_2m ? hourly.relative_humidity_2m[i] : "")
    var precipitation = hourly.precipitation ? hourly.precipitation[i] : 0
    var weatherCode = hourly.weather_code ? hourly.weather_code[i] : null
    result.push({
      time: time,
      date: dateFromIso(time),
      hour: hourFromIso(time),
      tempC: roundedTemp(tempC),
      tempF: roundedTemp(toFahrenheit(tempC)),
      humidity: humidity,
      precipitation: precipitation,
      weatherCode: weatherCode,
      raining: isRaining(weatherCode, precipitation),
      thunder: isThunderWeatherCode(weatherCode)
    })
  }
  return result
}

function hoursForDate(hours, dateString) {
  var date = String(dateString || "").slice(0, 10)
  var slots = []
  for (var hour = 0; hour < 24; hour++) slots.push(null)
  for (var i = 0; i < (hours || []).length; i++) {
    var item = hours[i]
    if (!item || item.date !== date) continue
    if (item.hour >= 0 && item.hour < 24) slots[item.hour] = item
  }
  return slots
}

function nextDateString(dateString) {
  var parts = String(dateString || "").split("-")
  if (parts.length !== 3) return ""
  var year = parseInt(parts[0], 10)
  var month = parseInt(parts[1], 10)
  var day = parseInt(parts[2], 10)
  if (isNaN(year) || isNaN(month) || isNaN(day)) return ""
  var next = new Date(Date.UTC(year, month - 1, day + 1))
  if (isNaN(next.getTime())) return ""
  var mm = String(next.getUTCMonth() + 1)
  var dd = String(next.getUTCDate())
  if (mm.length < 2) mm = "0" + mm
  if (dd.length < 2) dd = "0" + dd
  return next.getUTCFullYear() + "-" + mm + "-" + dd
}

function mixRounded(left, right, t) {
  var a = parseFloat(String(left))
  var b = parseFloat(String(right))
  if (isNaN(a) && isNaN(b)) return ""
  if (isNaN(a)) return roundedTemp(b)
  if (isNaN(b)) return roundedTemp(a)
  return roundedTemp(a + (b - a) * t)
}

function displayTempForHour(item, useImperial) {
  if (!item) return ""
  return useImperial ? item.tempF : item.tempC
}

function nowHalfHourSlot(currentHour, currentMinute) {
  var hour = parseInt(currentHour, 10)
  var minute = parseInt(currentMinute, 10)
  if (isNaN(hour)) return -1
  hour = ((hour % 24) + 24) % 24
  if (isNaN(minute)) minute = 0
  return hour * 2 + (minute >= 30 ? 1 : 0)
}

function buildHourlyTimeline(report, dateString, options) {
  options = options || {}
  var today = options.today || ""
  var useImperial = options.useImperial === true
  var currentHour = parseInt(options.currentHour, 10)
  var formatter = options.dayFormatter
  var date = String(dateString || today).slice(0, 10)
  var hourlySlots = hoursForDate(parseHourlyHours(report), date)
  var hours = []

  for (var hour = 0; hour < TIMELINE_SLOTS; hour++) {
    var item = hourlySlots[hour]
    var temp = displayTempForHour(item, useImperial)
    var humidity = item ? item.humidity : ""
    var raining = !!(item && item.raining)
    var thundering = !!(item && item.thunder)
    var weatherIcon = timelineWeatherIcon(raining, thundering)
    hours.push({
      hour: hour,
      minute: 0,
      slot: hour,
      hourLabel: hourLabel(hour),
      showHourLabel: hour % 2 === 0,
      showReading: true,
      temp: temp,
      tempText: temp === "" ? "" : temp + "\u00b0",
      humidity: humidity,
      humidityText: humidity === "" ? "" : humidity + "%",
      color: temp === "" ? "" : colorForDisplayTemp(temp, useImperial),
      raining: raining,
      thunder: thundering,
      weatherCode: item ? item.weatherCode : null,
      rainIcon: weatherIcon,
      weatherIcon: weatherIcon,
      icon: weatherIcon,
      isNow: date === String(today).slice(0, 10) && hour === currentHour
    })
  }

  return {
    date: date,
    title: timelineTitle(date, today, formatter),
    hours: hours,
    readings: hours,
    sunEvents: sunEventsForDate(report, date)
  }
}

function parseForecastDays(report) {
  var daily = report && report.daily ? report.daily : null
  if (!daily || !daily.time || !daily.time.length) return []

  var result = []
  for (var i = 0; i < daily.time.length && result.length < 7; i++) {
    var maxC = daily.temperature_2m_max ? daily.temperature_2m_max[i] : ""
    var minC = daily.temperature_2m_min ? daily.temperature_2m_min[i] : ""
    var lowC = parseFloat(String(minC))
    var highC = parseFloat(String(maxC))
    if (isNaN(lowC) || isNaN(highC)) continue
    if (highC < lowC) {
      var swap = lowC
      lowC = highC
      highC = swap
    }
    var humidity = daily.relative_humidity_2m_mean && daily.relative_humidity_2m_mean[i] !== undefined
      ? daily.relative_humidity_2m_mean[i]
      : (daily.relative_humidity_2m_max ? daily.relative_humidity_2m_max[i] : "")
    result.push({
      date: daily.time[i],
      weatherCode: daily.weather_code ? daily.weather_code[i] : null,
      lowC: roundedTemp(lowC),
      highC: roundedTemp(highC),
      lowF: roundedTemp(toFahrenheit(lowC)),
      highF: roundedTemp(toFahrenheit(highC)),
      humidity: roundedTemp(humidity)
    })
  }
  return result
}

function parseCurrentCondition(report) {
  var current = report && report.current ? report.current : null
  if (!current || current.temperature_2m === undefined || current.temperature_2m === null) return null
  return {
    tempC: roundedTemp(current.temperature_2m),
    tempF: roundedTemp(toFahrenheit(current.temperature_2m)),
    feelsC: roundedTemp(current.apparent_temperature),
    feelsF: roundedTemp(toFahrenheit(current.apparent_temperature)),
    humidity: roundedTemp(current.relative_humidity_2m),
    windKmh: roundedTemp(current.wind_speed_10m),
    windMph: roundedTemp(parseFloat(String(current.wind_speed_10m)) * 0.621371),
    weatherCode: current.weather_code,
    isDay: current.is_day
  }
}

function weekScale(days, useImperial) {
  var lo = Infinity
  var hi = -Infinity
  for (var i = 0; i < (days || []).length; i++) {
    var day = days[i]
    var low = useImperial ? day.lowF : day.lowC
    var high = useImperial ? day.highF : day.highC
    if (low < lo) lo = low
    if (high > hi) hi = high
  }
  if (!isFinite(lo) || !isFinite(hi)) return { min: 0, max: 1 }
  var pad = Math.max(1, Math.round((hi - lo) * 0.06))
  return { min: lo - pad, max: hi + pad }
}

function clampedBlockCount(value) {
  var n = parseInt(value, 10)
  if (isNaN(n)) n = DEFAULT_BLOCK_COUNT
  return Math.max(12, Math.min(40, n))
}

function buildRangeBlocks(dayLow, dayHigh, scaleMin, scaleMax, blockCount, useImperial) {
  var count = clampedBlockCount(blockCount)
  var span = scaleMax - scaleMin
  if (!(span > 0)) span = 1

  var low = Math.min(dayLow, dayHigh)
  var high = Math.max(dayLow, dayHigh)
  var blocks = []
  var filledCount = 0

  for (var i = 0; i < count; i++) {
    var temp = scaleMin + ((i + 0.5) * span / count)
    var filled = temp >= low && temp <= high
    if (filled) filledCount++
    blocks.push({
      filled: filled,
      ch: filled ? BLOCK_CHAR : EMPTY_CHAR,
      temp: temp,
      color: filled ? colorForDisplayTemp(temp, useImperial) : ""
    })
  }

  if (filledCount === 0 && count > 0) {
    var mid = (low + high) / 2
    var nearest = 0
    var nearestDist = Infinity
    for (var j = 0; j < blocks.length; j++) {
      var dist = Math.abs(blocks[j].temp - mid)
      if (dist < nearestDist) {
        nearestDist = dist
        nearest = j
      }
    }
    blocks[nearest].filled = true
    blocks[nearest].ch = BLOCK_CHAR
    blocks[nearest].color = colorForDisplayTemp(mid, useImperial)
  }

  return blocks
}

function buildDayHourBlocks(hourlySlots, useImperial) {
  var slots = hourlySlots || []
  var blocks = []
  for (var hour = 0; hour < TIMELINE_SLOTS; hour++) {
    var item = hour < slots.length ? slots[hour] : null
    var temp = displayTempForHour(item, useImperial)
    var hasTemp = temp !== "" && temp !== undefined && temp !== null
    blocks.push({
      filled: hasTemp,
      ch: hasTemp ? BLOCK_CHAR : EMPTY_CHAR,
      temp: hasTemp ? temp : "",
      hour: hour,
      color: hasTemp ? colorForDisplayTemp(temp, useImperial) : ""
    })
  }
  return blocks
}

function forecastHourAxisLabels() {
  return [
    { hour: 0, text: hourLabel(0) },
    { hour: 12, text: hourLabel(12) },
    { hour: 23, text: hourLabel(23) }
  ]
}

function buildForecastView(report, options) {
  options = options || {}
  var today = options.today || ""
  var useImperial = options.useImperial === true
  var blockCount = clampedBlockCount(options.blockCount)
  var formatter = options.dayFormatter
  var days = parseForecastDays(report)
  var scale = weekScale(days, useImperial)
  var allHours = parseHourlyHours(report)
  var rows = []

  for (var i = 0; i < days.length; i++) {
    var day = days[i]
    var low = useImperial ? day.lowF : day.lowC
    var high = useImperial ? day.highF : day.highC
    rows.push({
      date: day.date,
      label: forecastDayLabel(day.date, today, formatter),
      icon: iconForOpenMeteoCode(day.weatherCode),
      low: low,
      high: high,
      lowText: low + "\u00b0",
      highText: high + "\u00b0",
      humidity: day.humidity,
      humidityText: day.humidity === "" || day.humidity === undefined || day.humidity === null ? "" : day.humidity + "%",
      blocks: buildRangeBlocks(low, high, scale.min, scale.max, blockCount, useImperial),
      hourBlocks: buildDayHourBlocks(hoursForDate(allHours, day.date), useImperial)
    })
  }

  return { days: rows, scale: scale }
}

function currentIcon(current, fallback) {
  if (!current) return fallback || ""
  if (current.weatherCode !== undefined && current.weatherCode !== null)
    return iconForOpenMeteoCode(current.weatherCode, Number(current.isDay) === 0)
  return fallback || ""
}

function barLabel(current, useImperial, showTemp) {
  var icon = currentIcon(current, "")
  if (!current) return icon
  if (showTemp === false) return icon
  var temp = useImperial ? current.tempF : current.tempC
  if (temp === "" || temp === undefined || temp === null) return icon
  return icon ? (icon + "  " + temp + "\u00b0") : (temp + "\u00b0")
}

function iconForOpenMeteoCode(code, night) {
  var c = parseInt(String(code || "0"), 10)
  if (c === 0) return iconForCode(113, night)
  if (c === 1 || c === 2) return iconForCode(116, night)
  if (c === 3) return iconForCode(119, night)
  if (c === 45 || c === 48) return iconForCode(143, night)
  if (c === 51 || c === 53 || c === 55 || c === 56 || c === 57 || c === 61) return iconForCode(266, night)
  if (c === 63 || c === 65 || c === 66 || c === 67 || c === 80 || c === 81 || c === 82) return iconForCode(308, night)
  if (c === 71 || c === 73 || c === 75 || c === 77 || c === 85 || c === 86) return iconForCode(338, night)
  if (c === 95 || c === 96 || c === 99) return iconForCode(389, night)
  return iconForCode(119, night)
}

function iconForCode(code, night) {
  var c = parseInt(String(code || "0"), 10)
  switch (c) {
    case 113: return night ? "" : ""
    case 116: return night ? "" : ""
    case 119: case 122: return ""
    case 143: case 248: case 260: return night ? "\ue346" : "\ue313"
    case 176: case 263: case 353: return night ? "" : ""
    case 179: case 227: case 230: case 323: case 326: case 368: return night ? "" : ""
    case 182: case 185: case 281: case 284: case 311: case 314:
    case 317: case 320: case 350: case 362: case 365: case 374: case 377: return ""
    case 200: case 386: case 389: case 392: case 395: return ""
    case 266: case 293: case 296: case 299: case 302: case 305: case 308: case 356: case 359: return ""
    case 329: case 332: case 335: case 338: case 371: return ""
    default: return ""
  }
}

if (typeof module !== "undefined") {
  module.exports = {
    BLOCK_CHAR: BLOCK_CHAR,
    EMPTY_CHAR: EMPTY_CHAR,
    TIMELINE_SLOTS: TIMELINE_SLOTS,
    DEFAULT_BLOCK_COUNT: DEFAULT_BLOCK_COUNT,
    TEMP_BANDS: TEMP_BANDS,
    parseLocationFile: parseLocationFile,
    parseGeocodingResults: parseGeocodingResults,
    locationCommit: locationCommit,
    parseIpLocation: parseIpLocation,
    roundedTemp: roundedTemp,
    toFahrenheit: toFahrenheit,
    toCelsius: toCelsius,
    normalizedUnit: normalizedUnit,
    localeUsesImperial: localeUsesImperial,
    shouldUseImperial: shouldUseImperial,
    dayName: dayName,
    forecastDayLabel: forecastDayLabel,
    colorForTempF: colorForTempF,
    colorForDisplayTemp: colorForDisplayTemp,
    tempLegendEntries: tempLegendEntries,
    openMeteoForecastUrl: openMeteoForecastUrl,
    nwsActiveAlertsUrl: nwsActiveAlertsUrl,
    nhcCurrentStormsUrl: nhcCurrentStormsUrl,
    nhcAtlanticOutlookUrl: nhcAtlanticOutlookUrl,
    isLocalSevereAlertEvent: isLocalSevereAlertEvent,
    parseNwsAlerts: parseNwsAlerts,
    nhcClassificationLabel: nhcClassificationLabel,
    compassFromDegrees: compassFromDegrees,
    nhcOceanLabel: nhcOceanLabel,
    nhcShortName: nhcShortName,
    nhcIconKind: nhcIconKind,
    parseNhcStorms: parseNhcStorms,
    parseNhcOutlook: parseNhcOutlook,
    stripHtml: stripHtml,
    isRainWeatherCode: isRainWeatherCode,
    isThunderWeatherCode: isThunderWeatherCode,
    isRaining: isRaining,
    timelineWeatherIcon: timelineWeatherIcon,
    hourFromIso: hourFromIso,
    dateFromIso: dateFromIso,
    hourLabel: hourLabel,
    parseIsoClock: parseIsoClock,
    clockLabel: clockLabel,
    sunEventsForDate: sunEventsForDate,
    timelineTitle: timelineTitle,
    resolveSelectedDate: resolveSelectedDate,
    parseHourlyHours: parseHourlyHours,
    hoursForDate: hoursForDate,
    nextDateString: nextDateString,
    mixRounded: mixRounded,
    nowHalfHourSlot: nowHalfHourSlot,
    buildHourlyTimeline: buildHourlyTimeline,
    parseForecastDays: parseForecastDays,
    parseCurrentCondition: parseCurrentCondition,
    weekScale: weekScale,
    clampedBlockCount: clampedBlockCount,
    buildRangeBlocks: buildRangeBlocks,
    buildDayHourBlocks: buildDayHourBlocks,
    forecastHourAxisLabels: forecastHourAxisLabels,
    buildForecastView: buildForecastView,
    currentIcon: currentIcon,
    barLabel: barLabel,
    iconForOpenMeteoCode: iconForOpenMeteoCode,
    iconForCode: iconForCode
  }
}
