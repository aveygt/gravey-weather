// Tests for Model.js — color bands, hi-lo bars, and Open-Meteo parsing.
//
//   node tests/run.js

const assert = require("assert")
const Model = require("../Model.js")

let passed = 0
const failures = []

function test(name, fn) {
  try {
    fn()
    passed += 1
  } catch (error) {
    failures.push({ name: name, error: error })
  }
}

const eq = assert.deepStrictEqual
const ok = assert.ok

const sampleReport = {
  current: {
    temperature_2m: 24.6,
    apparent_temperature: 27.0,
    relative_humidity_2m: 92,
    wind_speed_10m: 22.3,
    weather_code: 55,
    is_day: 1
  },
  daily: {
    time: ["2026-08-30", "2026-08-31", "2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04", "2026-09-05"],
    weather_code: [81, 3, 95, 95, 95, 53, 96],
    temperature_2m_max: [29.3, 29.6, 32.8, 32.8, 32.2, 26.9, 30.0],
    temperature_2m_min: [24.4, 23.9, 24.8, 25.3, 25.6, 23.4, 24.1],
    relative_humidity_2m_mean: [88, 89, 78, 78, 77, 88, 84],
    sunrise: [
      "2026-08-30T06:58",
      "2026-08-31T06:59",
      "2026-09-01T06:59",
      "2026-09-02T07:00",
      "2026-09-03T07:00",
      "2026-09-04T07:01",
      "2026-09-05T07:01"
    ],
    sunset: [
      "2026-08-30T19:42",
      "2026-08-31T19:41",
      "2026-09-01T19:40",
      "2026-09-02T19:39",
      "2026-09-03T19:38",
      "2026-09-04T19:37",
      "2026-09-05T19:36"
    ]
  },
  hourly: (function() {
    const hourly = { time: [], temperature_2m: [], relative_humidity_2m: [], precipitation: [], weather_code: [] }
    for (let hour = 0; hour < 24; hour++) {
      hourly.time.push("2026-08-30T" + String(hour).padStart(2, "0") + ":00")
      hourly.temperature_2m.push(24 + hour / 4)
      hourly.relative_humidity_2m.push(90 - hour)
      hourly.precipitation.push(hour === 11 || hour === 12 || hour === 13 ? 1.2 : 0)
      hourly.weather_code.push(hour === 11 || hour === 12 || hour === 13 ? 63 : 3)
    }
    for (let hour = 0; hour < 24; hour++) {
      hourly.time.push("2026-08-31T" + String(hour).padStart(2, "0") + ":00")
      hourly.temperature_2m.push(23)
      hourly.relative_humidity_2m.push(80)
      hourly.precipitation.push(0)
      hourly.weather_code.push(0)
    }
    return hourly
  })()
}

test("color bands step every 5 Fahrenheit degrees", () => {
  eq(Model.colorForTempF(95), "#A01820")
  eq(Model.colorForTempF(104), "#A01820")
  eq(Model.colorForTempF(90), "#CE2029")
  eq(Model.colorForTempF(89.9), "#E74C1C")
  eq(Model.colorForTempF(85), "#E74C1C")
  eq(Model.colorForTempF(80), "#FF7A00")
  eq(Model.colorForTempF(79.9), "#E89104")
  eq(Model.colorForTempF(75), "#E89104")
  eq(Model.colorForTempF(70), "#C9A208")
  eq(Model.colorForTempF(69.9), "#7CAB26")
  eq(Model.colorForTempF(65), "#7CAB26")
  eq(Model.colorForTempF(60), "#2F9E44")
  eq(Model.colorForTempF(59.9), "#249A67")
  eq(Model.colorForTempF(55), "#249A67")
  eq(Model.colorForTempF(50), "#1A9B8A")
  eq(Model.colorForTempF(49.9), "#2289A0")
  eq(Model.colorForTempF(45), "#2289A0")
  eq(Model.colorForTempF(40), "#2B6CB0")
  eq(Model.colorForTempF(39.9), "#24509A")
  eq(Model.colorForTempF(35), "#24509A")
  eq(Model.colorForTempF(30), "#1E3A8A")
  eq(Model.colorForTempF(29.9), "#152B68")
  eq(Model.colorForTempF(25), "#152B68")
  eq(Model.colorForTempF(24.9), "#0F2347")
  eq(Model.colorForTempF(0), "#0F2347")
})

test("Celsius display temps still color by Fahrenheit", () => {
  eq(Model.colorForDisplayTemp(33, false), "#CE2029") // 91.4 F
  eq(Model.colorForDisplayTemp(32, false), "#E74C1C") // 89.6 F
  eq(Model.colorForDisplayTemp(90, true), "#CE2029")
  eq(Model.colorForDisplayTemp(21, false), "#7CAB26") // 69.8 F
})

test("location file parses name and coordinates", () => {
  eq(Model.parseLocationFile('{"name":"Cocoa","latitude":28.38,"longitude":-80.74}'), {
    name: "Cocoa",
    latitude: 28.38,
    longitude: -80.74
  })
  eq(Model.parseLocationFile(""), { name: "", latitude: null, longitude: null })
  eq(Model.parseLocationFile("not-json"), { name: "", latitude: null, longitude: null })
})

test("ip geolocation accepts ipwho.is payloads", () => {
  eq(Model.parseIpLocation('{"success":true,"city":"Cocoa","latitude":28.38,"longitude":-80.74}'), {
    name: "Cocoa",
    latitude: 28.38,
    longitude: -80.74
  })
  eq(Model.parseIpLocation('{"success":false}'), null)
})

test("forecast parser keeps seven days and converts units", () => {
  const days = Model.parseForecastDays(sampleReport)
  eq(days.length, 7)
  eq(days[0].date, "2026-08-30")
  eq(days[0].lowC, 24)
  eq(days[0].highC, 29)
  eq(days[0].lowF, 76)
  eq(days[0].highF, 85)
  eq(days[2].highF, 91)
})

test("current condition is normalized from Open-Meteo", () => {
  const current = Model.parseCurrentCondition(sampleReport)
  eq(current.tempC, 25)
  eq(current.tempF, 76)
  eq(current.weatherCode, 55)
})

test("week scale pads the shared axis", () => {
  const days = Model.parseForecastDays(sampleReport)
  const scale = Model.weekScale(days, true)
  ok(scale.min < 74)
  ok(scale.max > 91)
})

test("range bars sit on the shared axis and color by temp", () => {
  const blocks = Model.buildRangeBlocks(70, 85, 60, 90, 30, true)
  eq(blocks.length, 30)
  const filled = blocks.filter((block) => block.filled)
  ok(filled.length >= 10)
  ok(blocks[0].filled === false)
  ok(blocks[blocks.length - 1].filled === false)
  ok(filled.every((block) => block.ch === Model.BLOCK_CHAR))
  ok(filled.some((block) => block.color === "#C9A208"))
  ok(filled.some((block) => block.color === "#FF7A00"))
})

test("a zero-width day still paints one block", () => {
  const blocks = Model.buildRangeBlocks(72, 72, 60, 90, 20, true)
  eq(blocks.filter((block) => block.filled).length, 1)
})

test("forecast view labels today and builds seven rows", () => {
  const view = Model.buildForecastView(sampleReport, {
    today: "2026-08-30",
    useImperial: true,
    blockCount: 24
  })
  eq(view.days.length, 7)
  eq(view.days[0].label, "Today")
  eq(view.days[1].label, "Mon")
  eq(view.days[0].lowText, "76°")
  eq(view.days[0].highText, "85°")
  eq(view.days[0].blocks.length, 24)
  eq(view.days[0].hourBlocks.length, 24)
  ok(view.days[0].hourBlocks.every((block) => block.filled))
  ok(view.days[0].hourBlocks[0].color !== "")
})

test("day hour blocks color by hourly temp", () => {
  const hours = Model.hoursForDate(Model.parseHourlyHours(sampleReport), "2026-08-30")
  const blocks = Model.buildDayHourBlocks(hours, true)
  eq(blocks.length, 24)
  eq(blocks[0].hour, 0)
  eq(blocks[11].filled, true)
  ok(blocks[11].color !== "")
  const axis = Model.forecastHourAxisLabels()
  eq(axis[0].text, "12a")
  eq(axis[1].text, "12p")
  eq(axis[2].text, "11p")
})

test("temp legend lists every band with unit labels", () => {
  const imperial = Model.tempLegendEntries(true)
  eq(imperial.length, Model.TEMP_BANDS.length)
  eq(imperial[0].label, "95°")
  eq(imperial[0].color, "#A01820")
  eq(imperial[imperial.length - 1].label, "<25°")
  const metric = Model.tempLegendEntries(false)
  eq(metric[0].label, Model.roundedTemp(Model.toCelsius(95)) + "°")
  eq(metric[metric.length - 1].label, "<" + Model.roundedTemp(Model.toCelsius(25)) + "°")
})

test("unit override and locale", () => {
  eq(Model.shouldUseImperial("imperial", "en_GB"), true)
  eq(Model.shouldUseImperial("metric", "en_US"), false)
  eq(Model.shouldUseImperial("auto", "en_US.UTF-8"), true)
  eq(Model.shouldUseImperial("", "en_GB"), false)
})

test("bar label can hide the temperature", () => {
  const current = Model.parseCurrentCondition(sampleReport)
  ok(Model.barLabel(current, true, true).indexOf("76°") !== -1)
  eq(Model.barLabel(current, true, false), Model.currentIcon(current, ""))
})

test("block count is clamped", () => {
  eq(Model.clampedBlockCount(4), 12)
  eq(Model.clampedBlockCount(99), 40)
  eq(Model.clampedBlockCount("nope"), 28)
})

test("rain is liquid precip or a rain weather code", () => {
  eq(Model.isRaining(3, 0), false)
  eq(Model.isRaining(3, 0.4), true)
  eq(Model.isRaining(63, 0), true)
  eq(Model.isRaining(71, 0), false)
  eq(Model.hourLabel(0), "12a")
  eq(Model.hourLabel(12), "12p")
  eq(Model.hourLabel(13), "1p")
  eq(Model.hourLabel(18), "6p")
})

test("hourly timeline is one block per hour", () => {
  const timeline = Model.buildHourlyTimeline(sampleReport, "2026-08-30", {
    today: "2026-08-30",
    useImperial: true,
    currentHour: 11
  })
  eq(timeline.title, "Today")
  eq(timeline.hours.length, 24)
  eq(timeline.hours[0].hourLabel, "12a")
  eq(timeline.hours[13].hourLabel, "1p")
  eq(timeline.hours[0].showHourLabel, true)
  eq(timeline.hours[1].showHourLabel, false)
  eq(timeline.hours[2].showHourLabel, true)
  eq(timeline.hours[11].raining, true)
  eq(timeline.hours[11].isNow, true)
  eq(timeline.hours[10].raining, false)
  ok(timeline.hours[11].color !== "")
  eq(timeline.hours[0].humidityText, "90%")
  eq(timeline.readings.length, 24)
  eq(timeline.hours[11].weatherIcon, "")
  eq(timeline.sunEvents.length, 2)
  eq(timeline.sunEvents[0].kind, "sunrise")
  eq(timeline.sunEvents[0].timeLabel, "6:58a")
  eq(timeline.sunEvents[0].fraction, 6 + 58 / 60)
  eq(timeline.sunEvents[1].kind, "sunset")
  eq(timeline.sunEvents[1].timeLabel, "7:42p")
  eq(timeline.sunEvents[1].fraction, 19 + 42 / 60)
})

test("sun event helpers parse ISO clocks", () => {
  eq(Model.parseIsoClock("2026-08-30T06:58"), { hour: 6, minute: 58, fraction: 6 + 58 / 60 })
  eq(Model.parseIsoClock("2026-08-30T19:42:00"), { hour: 19, minute: 42, fraction: 19 + 42 / 60 })
  eq(Model.parseIsoClock("bad"), null)
  eq(Model.clockLabel(6, 58), "6:58a")
  eq(Model.clockLabel(19, 42), "7:42p")
  eq(Model.clockLabel(0, 5), "12:05a")
  eq(Model.clockLabel(12, 0), "12:00p")
  const events = Model.sunEventsForDate(sampleReport, "2026-08-31")
  eq(events.length, 2)
  eq(events[0].timeLabel, "6:59a")
  eq(events[1].timeLabel, "7:41p")
})

test("timeline shows thunder instead of rain for storms", () => {
  eq(Model.isThunderWeatherCode(95), true)
  eq(Model.isThunderWeatherCode(63), false)
  eq(Model.timelineWeatherIcon(true, false), "")
  eq(Model.timelineWeatherIcon(true, true), "")
  eq(Model.timelineWeatherIcon(false, false), "")
})

test("selecting another day changes the timeline title", () => {
  const monday = Model.buildHourlyTimeline(sampleReport, "2026-08-31", {
    today: "2026-08-30",
    useImperial: true,
    currentHour: 11,
    currentMinute: 10
  })
  eq(monday.title, "Monday")
  eq(monday.hours[11].raining, false)
  eq(monday.hours[11].isNow, false)
  eq(Model.resolveSelectedDate("2026-08-31", "2026-08-30", ["2026-08-30", "2026-08-31"]), "2026-08-31")
  eq(Model.resolveSelectedDate("1999-01-01", "2026-08-30", ["2026-08-30", "2026-08-31"]), "2026-08-30")
})

test("daily rows include humidity", () => {
  const view = Model.buildForecastView(sampleReport, {
    today: "2026-08-30",
    useImperial: true,
    blockCount: 24
  })
  eq(view.days[0].humidityText, "88%")
})

test("NWS local alerts keep severe watches and warnings", () => {
  const raw = JSON.stringify({
    features: [
      {
        id: "a1",
        properties: {
          id: "a1",
          event: "Tornado Warning",
          severity: "Extreme",
          urgency: "Immediate",
          certainty: "Observed",
          headline: "Tornado Warning for Brevard",
          areaDesc: "Brevard, FL",
          ends: "2026-08-30T20:00:00+00:00",
          status: "Actual"
        }
      },
      {
        id: "a2",
        properties: {
          id: "a2",
          event: "Dense Fog Advisory",
          severity: "Minor",
          headline: "Dense Fog Advisory",
          areaDesc: "Brevard, FL",
          status: "Actual"
        }
      },
      {
        id: "a3",
        properties: {
          id: "a3",
          event: "Severe Thunderstorm Watch",
          severity: "Severe",
          headline: "Severe Thunderstorm Watch 123",
          areaDesc: "Central Florida",
          status: "Actual"
        }
      }
    ]
  })
  const alerts = Model.parseNwsAlerts(raw)
  eq(alerts.length, 2)
  eq(alerts[0].event, "Tornado Warning")
  eq(alerts[1].event, "Severe Thunderstorm Watch")
  ok(Model.isLocalSevereAlertEvent("Hurricane Watch"))
  ok(!Model.isLocalSevereAlertEvent("Air Quality Alert"))
})

test("NHC storms and outlook parse from feeds", () => {
  const storms = Model.parseNhcStorms(JSON.stringify({
    activeStorms: [
      {
        id: "ep112026",
        name: "Karina",
        classification: "HU",
        intensity: "70",
        pressure: "980",
        latitude: "17.3N",
        longitude: "122.1W",
        movementDir: 285,
        movementSpeed: 9,
        binNumber: "EP1",
        forecastGraphics: { url: "https://www.nhc.noaa.gov/graphics_ep1.shtml" },
        publicAdvisory: { url: "https://www.nhc.noaa.gov/text/MIATCPEP1.shtml" }
      },
      {
        id: "al972026",
        name: "Invest",
        classification: "TD",
        intensity: "30",
        latitude: "28.0N",
        longitude: "90.0W",
        movementDir: 270,
        movementSpeed: 5
      }
    ]
  }))
  eq(storms.length, 2)
  eq(storms[0].id, "al972026")
  eq(storms[1].name, "Karina")
  eq(storms[1].classification, "Hurricane")
  eq(storms[1].ocean, "East Pacific")
  eq(storms[1].chance, "100%")
  eq(storms[1].iconKind, "hurricane")
  eq(storms[1].url, "https://www.nhc.noaa.gov/graphics_ep1.shtml")
  eq(Model.nhcIconKind({ kind: "storm", classificationCode: "TS" }), "storm")
  eq(Model.nhcIconKind({ kind: "storm", classificationCode: "TD" }), "depression")
  eq(Model.nhcIconKind({ kind: "outlook", chance: "50%" }), "formationMedium")
  eq(Model.nhcIconKind({ kind: "outlook", chance: "20%" }), "formationLow")
  eq(Model.nhcIconKind({ kind: "outlook", chance: "0%" }), "formationNone")
  eq(Model.nhcIconKind({ kind: "outlook", title: "Remnants of Dolly", chance: "0%" }), "remnants")
  eq(Model.nhcClassificationLabel("TS"), "Tropical Storm")
  eq(Model.compassFromDegrees(0), "N")
  eq(Model.compassFromDegrees(90), "E")
  eq(Model.nhcOceanLabel("AL97"), "Atlantic")

  const outlook = Model.parseNhcOutlook(`<?xml version="1.0"?>
<rss><channel><item>
<title>Atlantic Tropical Weather Outlook</title>
<description><![CDATA[
Northern Gulf of America (AL97):<br />
A low pressure area is located over the northern Gulf.<br />
* Formation chance through 48 hours...medium...50 percent.<br />
* Formation chance through 7 days...low...50 percent.
]]></description>
</item></channel></rss>`)
  eq(outlook.length, 1)
  eq(outlook[0].name, "AL97")
  eq(outlook[0].ocean, "Atlantic")
  eq(outlook[0].chance, "50%")
  eq(outlook[0].iconKind, "formationMedium")
  eq(outlook[0].title, "Northern Gulf of America (AL97)")
  eq(outlook[0].chance48, "50%")
  ok(outlook[0].blurb.indexOf("low pressure") >= 0)
})

if (failures.length) {
  for (const failure of failures) {
    console.error("FAIL  " + failure.name)
    console.error(failure.error && failure.error.stack ? failure.error.stack : failure.error)
  }
  process.exit(1)
}

console.log("ok  " + passed + " tests")
