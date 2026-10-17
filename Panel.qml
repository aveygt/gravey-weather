import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Ui
import "Model.js" as Model

Panel {
  id: root
  moduleName: "gravey-weather"
  ipcTarget: "gravey-weather"
  manageIpc: false

  property var anchorItem: null
  property bool openedFromHotkey: false
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root

  function open() {
    openedFromHotkey = false
    setCenterHoverRevealSuppressed(false)
    root.controller.show()
    locationFile.reload()
    root.syncClock()
    root.refresh()
  }

  function openFromHotkey() {
    openedFromHotkey = true
    root.controller.show()
    locationFile.reload()
    root.syncClock()
    root.refresh()
    Qt.callLater(function() {
      if (root.opened) setCenterHoverRevealSuppressed(true)
    })
  }

  function close() {
    // Hide first so a setter failure cannot leave the exclusive overlay stuck.
    root.controller.hide()
    if (root.editingLocation) root.cancelEditingLocation()
    setCenterHoverRevealSuppressed(false)
  }

  function toggle() {
    if (root.opened) root.close()
    else root.openFromHotkey()
  }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function")
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    return false
  }

  function setCenterHoverRevealSuppressed(value) {
    // Plugin bar API exposes this as a readonly property with a setter
    // method. Assigning the property throws and aborts close() before the
    // KeyboardPanel overlay can hide, which leaves a fullscreen exclusive
    // grab that blocks all mouse clicks.
    if (root.bar && typeof root.bar.setCenterHoverRevealSuppressed === "function")
      root.bar.setCenterHoverRevealSuppressed(value)
    else if (root.bar && "centerHoverRevealSuppressed" in root.bar)
      root.bar.centerHoverRevealSuppressed = value
  }

  property var report: null
  property var localAlerts: []
  property var nhcStorms: []
  property var nhcOutlook: []
  property var configuredLocationState: ({ name: "", latitude: null, longitude: null })
  readonly property string configuredLocation: configuredLocationState.name
  readonly property bool hasConfiguredCoordinates: !isNaN(parseFloat(String(configuredLocationState.latitude))) && !isNaN(parseFloat(String(configuredLocationState.longitude)))
  readonly property bool hasLocalAlerts: localAlerts.length > 0
  readonly property bool hasNhcSystems: nhcStorms.length > 0 || nhcOutlook.length > 0
  readonly property var nhcRows: {
    var rows = []
    var i
    for (i = 0; i < nhcStorms.length; i++) rows.push(nhcStorms[i])
    for (i = 0; i < nhcOutlook.length; i++) rows.push(nhcOutlook[i])
    return rows
  }
  readonly property real alertLat: hasConfiguredCoordinates
    ? parseFloat(String(configuredLocationState.latitude))
    : NaN
  readonly property real alertLon: hasConfiguredCoordinates
    ? parseFloat(String(configuredLocationState.longitude))
    : NaN
  readonly property string curlUserAgent: "gravey-weather/1.0 (Omarchy plugin; +https://www.nhc.noaa.gov/)"

  property FileView locationFile: FileView {
    path: Quickshell.env("HOME") + "/.local/state/omarchy/settings/weather.json"
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: root.configuredLocationState = Model.parseLocationFile(text())
    onLoadFailed: root.configuredLocationState = Model.parseLocationFile("")
  }

  Timer {
    interval: 1500
    running: true
    onTriggered: locationFile.reload()
  }

  property int forecastRetries: 0
  property bool editingLocation: false
  property bool savingLocation: false
  property bool savingLocationQueryStarted: false
  property var locationSuggestions: []
  property int suggestionIndex: 0
  property string geocodePendingQuery: ""
  property string geocodeActiveQuery: ""
  property string detectedLocation: ""
  property string label: ""
  property string selectedDate: ""
  property string forecastMode: "range"
  readonly property bool forecastTimelineMode: forecastMode === "timeline"

  property string todayString: ""
  property int currentHour: 0
  property int currentMinute: 0
  readonly property bool useImperial: Model.shouldUseImperial(setting("unit", "Auto"), Qt.locale().name)
  readonly property int refreshMinutes: Math.max(1, parseInt(setting("refreshMinutes", 15), 10) || 15)
  readonly property bool showTempInBar: setting("showTempInBar", true) !== false
  readonly property int blockCount: Model.clampedBlockCount(setting("blockCount", 28))
  readonly property var current: Model.parseCurrentCondition(report)
  readonly property string iconLabel: current ? Model.currentIcon(current, "") : ""
  readonly property string tempLabel: {
    if (!current || !showTempInBar) return ""
    var temp = useImperial ? current.tempF : current.tempC
    if (temp === "" || temp === undefined || temp === null) return ""
    return temp + "\u00b0"
  }
  readonly property var forecastView: Model.buildForecastView(report, {
    today: todayString,
    useImperial: useImperial,
    blockCount: blockCount,
    dayFormatter: function(date) { return Qt.formatDate(date, "dddd") }
  })
  readonly property var forecastDays: forecastView.days
  readonly property var forecastDates: {
    var dates = []
    for (var i = 0; i < forecastDays.length; i++) dates.push(forecastDays[i].date)
    return dates
  }
  readonly property string selectedDayDate: Model.resolveSelectedDate(selectedDate, todayString, forecastDates)
  readonly property var hourlyTimeline: Model.buildHourlyTimeline(report, selectedDayDate, {
    today: todayString,
    useImperial: useImperial,
    currentHour: currentHour,
    currentMinute: currentMinute,
    dayFormatter: function(date) { return Qt.formatDate(date, "dddd") }
  })

  function selectDay(date) {
    selectedDate = date || todayString
  }
  readonly property string reportLocation: configuredLocation || detectedLocation
  readonly property string tempUnit: "°" + (useImperial ? "F" : "C")
  readonly property string reportTempNum: current ? String(useImperial ? current.tempF : current.tempC) : ""
  readonly property string reportFeels: current ? ((useImperial ? current.feelsF : current.feelsC) + tempUnit) : ""
  readonly property int blockSize: Style.font.body
  readonly property real blockGap: Math.max(1, Math.round(Style.font.body * 0.16))
  readonly property int hourSlotWidth: Math.max(
    Style.font.body,
    Math.ceil(hourTempProbe.implicitWidth),
    Math.ceil(hourHumidProbe.implicitWidth),
    Math.ceil(hourLabelProbe.implicitWidth)
  )
  readonly property real hourGap: Math.max(2, Math.round(Style.font.body * 0.32))
  readonly property int timelineLabelWidth: Math.max(Style.space(48), Math.ceil(timelineLabelProbe.implicitWidth))
  readonly property real timelineLabelGap: Style.space(8)
  readonly property real timelineHoursWidth: Model.TIMELINE_SLOTS * root.hourSlotWidth + Math.max(0, Model.TIMELINE_SLOTS - 1) * root.hourGap
  readonly property int forecastLabelWidth: Style.space(72)
  readonly property int forecastIconWidth: Style.space(22)
  readonly property int forecastTempWidth: Style.space(36)
  readonly property int forecastHumidityWidth: Style.space(40)
  readonly property int forecastRowGap: Style.space(6)
  readonly property real timelineWidth: root.timelineLabelWidth + root.timelineLabelGap + root.timelineHoursWidth
  readonly property real forecastBarWidth: root.blockCount * root.blockSize + Math.max(0, root.blockCount - 1) * root.blockGap
  readonly property real forecastHourBarWidth: Model.TIMELINE_SLOTS * root.blockSize + Math.max(0, Model.TIMELINE_SLOTS - 1) * root.blockGap
  readonly property real forecastRangeRowWidth: root.forecastLabelWidth + root.forecastIconWidth + root.forecastTempWidth + root.forecastBarWidth + root.forecastTempWidth + root.forecastHumidityWidth + root.forecastRowGap * 5
  readonly property real forecastTimelineRowWidth: root.forecastLabelWidth + root.forecastIconWidth + root.forecastHourBarWidth + root.forecastRowGap * 2
  readonly property int forecastLegendGap: Style.space(6)
  readonly property int forecastLegendWidth: root.blockSize + Style.space(4) + Style.space(28)
  readonly property real forecastRowWidth: Math.max(
    root.forecastRangeRowWidth,
    root.forecastTimelineRowWidth + root.forecastLegendGap + root.forecastLegendWidth
  )
  readonly property real forecastSectionWidth: root.forecastRowWidth
  readonly property real forecastLeadingWidth: root.forecastLabelWidth + root.forecastIconWidth + root.forecastRowGap
  readonly property real forecastAxisLeft: root.forecastTimelineMode
    ? root.forecastLeadingWidth
    : root.forecastLeadingWidth + root.forecastRowGap
  readonly property real forecastAxisWidth: root.forecastTimelineMode
    ? root.forecastHourBarWidth
    : root.forecastTempWidth + root.forecastRowGap + root.forecastBarWidth + root.forecastRowGap + root.forecastTempWidth
  readonly property var forecastHourAxis: Model.forecastHourAxisLabels()
  readonly property var forecastTempLegend: Model.tempLegendEntries(useImperial)
  readonly property color emptyBlockColor: Qt.rgba(root.barForeground.r, root.barForeground.g, root.barForeground.b, 0.14)

  Text {
    id: hourTempProbe
    visible: false
    textFormat: Text.PlainText
    text: "99"
    font.family: root.bar.fontFamily
    font.pixelSize: Style.font.body
  }

  Text {
    id: hourHumidProbe
    visible: false
    textFormat: Text.PlainText
    text: "99"
    font.family: root.bar.fontFamily
    font.pixelSize: Style.font.caption
  }

  Text {
    id: hourLabelProbe
    visible: false
    textFormat: Text.PlainText
    text: "12a"
    font.family: root.bar.fontFamily
    font.pixelSize: Style.font.caption
  }

  Text {
    id: timelineLabelProbe
    visible: false
    textFormat: Text.PlainText
    text: "humidity"
    font.family: root.bar.fontFamily
    font.pixelSize: Style.font.caption
  }

  onHasConfiguredCoordinatesChanged: {
    if (savingLocation) savingLocationQueryStarted = true
    selectedDate = todayString
    forecastRetries = 0
    forecastProc.running = false
    Qt.callLater(refresh)
  }

  function syncClock() {
    var now = new Date()
    var nextToday = Qt.formatDate(now, "yyyy-MM-dd")
    var nextHour = parseInt(Qt.formatDateTime(now, "H"), 10)
    var nextMinute = parseInt(Qt.formatDateTime(now, "m"), 10)
    if (isNaN(nextHour)) nextHour = 0
    if (isNaN(nextMinute)) nextMinute = 0
    if (todayString !== nextToday) {
      if (!selectedDate || selectedDate === todayString)
        selectedDate = nextToday
      todayString = nextToday
    }
    currentHour = nextHour
    currentMinute = nextMinute
  }

  function refresh() {
    syncClock()
    forecastRetries = 0
    if (hasConfiguredCoordinates) {
      startForecast(configuredLocationState.latitude, configuredLocationState.longitude)
      startLocalAlerts(configuredLocationState.latitude, configuredLocationState.longitude)
      startNhcFeeds()
      return
    }
    if (!ipLocationProc.running) ipLocationProc.running = true
    startNhcFeeds()
  }

  function startForecast(latitude, longitude) {
    if (forecastProc.running) return
    forecastProc.command = ["curl", "-fsS", "--max-time", "8", Model.openMeteoForecastUrl(latitude, longitude)]
    forecastProc.running = true
  }

  function startLocalAlerts(latitude, longitude) {
    if (localAlertsProc.running) return
    localAlertsProc.command = [
      "curl", "-fsS", "--max-time", "8",
      "-A", root.curlUserAgent,
      "-H", "Accept: application/geo+json",
      Model.nwsActiveAlertsUrl(latitude, longitude)
    ]
    localAlertsProc.running = true
  }

  function openNhcUrl(url) {
    var target = String(url || "").replace(/^\s+|\s+$/g, "")
    if (!target) target = "https://www.nhc.noaa.gov/"
    Qt.openUrlExternally(target)
  }

  function startNhcFeeds() {
    if (!nhcStormsProc.running) {
      nhcStormsProc.command = [
        "curl", "-fsS", "--max-time", "8",
        "-A", root.curlUserAgent,
        Model.nhcCurrentStormsUrl()
      ]
      nhcStormsProc.running = true
    }
    if (!nhcOutlookProc.running) {
      nhcOutlookProc.command = [
        "curl", "-fsS", "--max-time", "8",
        "-A", root.curlUserAgent,
        Model.nhcAtlanticOutlookUrl()
      ]
      nhcOutlookProc.running = true
    }
  }

  function startEditingLocation() {
    editingLocation = true
    savingLocation = false
    savingLocationQueryStarted = false
    locationSuggestions = []
    suggestionIndex = 0
    Qt.callLater(function() {
      locationField.text = root.configuredLocation
      locationField.selectAll()
      locationField.forceActiveFocus()
    })
  }

  function cancelEditingLocation() {
    editingLocation = false
    savingLocation = false
    savingLocationQueryStarted = false
    locationSuggestions = []
    geocodeDebounce.stop()
    Qt.callLater(function() { if (keyCatcher) keyCatcher.forceActiveFocus() })
  }

  function commitLocation() {
    var location = Model.locationCommit(locationField.text, locationSuggestions, suggestionIndex)
    if (location.name === "") {
      clearLocation()
      return
    }
    savingLocation = true
    savingLocationQueryStarted = false
    configuredLocationState = {
      name: location.name,
      latitude: location.latitude,
      longitude: location.longitude
    }
    persistLocation(location.name, location.latitude, location.longitude)
  }

  function clearLocation() {
    persistLocation("", null, null)
    detectedLocation = ""
    cancelEditingLocation()
  }

  function pickSuggestion(suggestion) {
    if (!suggestion) return
    savingLocation = true
    savingLocationQueryStarted = false
    configuredLocationState = {
      name: suggestion.name,
      latitude: suggestion.latitude,
      longitude: suggestion.longitude
    }
    persistLocation(suggestion.name, suggestion.latitude, suggestion.longitude)
  }

  function finishSavingLocation() {
    if (savingLocation && savingLocationQueryStarted) cancelEditingLocation()
  }

  function persistLocation(name, latitude, longitude) {
    if (name && latitude !== null && longitude !== null)
      locationSaveProc.command = ["omarchy-weather-location", "--set", name, latitude + "," + longitude]
    else if (name)
      locationSaveProc.command = ["omarchy-weather-location", "--set", name]
    else
      locationSaveProc.command = ["omarchy-weather-location", "--clear"]
    locationSaveProc.running = true
  }

  function requestGeocode() {
    var query = locationField.text.trim()
    if (query.length < 2) {
      locationSuggestions = []
      return
    }
    geocodePendingQuery = query
    if (!geocodeProc.running) startGeocode()
  }

  function startGeocode() {
    geocodeActiveQuery = geocodePendingQuery
    geocodeProc.command = ["curl", "-fsS", "--max-time", "5",
      "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(geocodeActiveQuery) + "&count=5&language=en&format=json"]
    geocodeProc.running = true
  }

  function scheduleForecastRetry() {
    if (forecastRetries >= 3) return
    forecastRetries++
    forecastRetryTimer.restart()
  }

  function applyReport(parsed) {
    report = parsed
    label = Model.barLabel(Model.parseCurrentCondition(parsed), useImperial, showTempInBar)
    forecastRetries = 0
    finishSavingLocation()
  }

  Process {
    id: forecastProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var raw = String(text || "").trim()
        if (!raw) {
          root.scheduleForecastRetry()
          return
        }
        try {
          root.applyReport(JSON.parse(raw))
        } catch (e) {
          root.scheduleForecastRetry()
        }
      }
    }
  }

  Process {
    id: localAlertsProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        root.localAlerts = Model.parseNwsAlerts(text)
      }
    }
  }

  Process {
    id: nhcStormsProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        root.nhcStorms = Model.parseNhcStorms(text)
      }
    }
  }

  Process {
    id: nhcOutlookProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        root.nhcOutlook = Model.parseNhcOutlook(text)
      }
    }
  }

  Timer {
    id: forecastRetryTimer
    interval: 2500
    onTriggered: root.refresh()
  }

  Process {
    id: ipLocationProc
    command: ["curl", "-fsS", "--max-time", "5", "https://ipwho.is/"]
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var location = Model.parseIpLocation(text)
        if (!location) {
          root.scheduleForecastRetry()
          return
        }
        root.detectedLocation = location.name
        root.startForecast(location.latitude, location.longitude)
        root.startLocalAlerts(location.latitude, location.longitude)
      }
    }
  }

  Process {
    id: geocodeProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        root.locationSuggestions = root.editingLocation ? Model.parseGeocodingResults(text) : []
        root.suggestionIndex = 0
        if (root.geocodePendingQuery !== root.geocodeActiveQuery) Qt.callLater(root.startGeocode)
      }
    }
  }

  Timer {
    id: geocodeDebounce
    interval: 300
    onTriggered: root.requestGeocode()
  }

  Process {
    id: locationSaveProc
    onExited: function(exitCode) {
      if (exitCode !== 0 || !root.savingLocation) return
      locationFile.reload()
      if (!root.savingLocationQueryStarted) {
        root.savingLocationQueryStarted = true
        root.forecastRetries = 0
        forecastProc.running = false
        Qt.callLater(root.refresh)
      }
    }
  }

  Timer {
    id: clockTimer
    interval: 30 * 1000
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: root.syncClock()
  }

  Timer {
    id: refreshTimer
    interval: root.refreshMinutes * 60 * 1000
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: root.refresh()
  }

  IpcHandler {
    target: root.ipcTarget

    function open(): void { root.openFromHotkey() }
    function close(): void { root.close() }
    function show(): void { root.openFromHotkey() }
    function hide(): void { root.close() }
    function toggle(): void { root.toggle() }
    function edit(): void { root.openFromHotkey(); root.startEditingLocation() }
    function select(date: string): void { root.selectDay(date) }
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    centerOnBar: true
    focusTarget: keyCatcher
    contentWidth: panel.fittedContentWidth(Math.max(
      Style.space(680),
      root.timelineWidth + Style.space(48),
      root.forecastRowWidth + Style.space(64)
    ))
    contentHeight: panel.fittedContentHeight(weatherColumn.implicitHeight)

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      blocked: root.editingLocation
      onReturnRequested: root.startEditingLocation()
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }

      Flickable {
        id: weatherScroll
        anchors.fill: parent
        contentWidth: width
        contentHeight: weatherColumn.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentHeight > height

        Column {
          id: weatherColumn
          width: weatherScroll.width - Style.space(24)
          x: Style.space(12)
          spacing: Style.space(14)

          Item {
            width: parent.width
            height: Math.max(titleLabel.height, currentTempRow.height, locationBlock.height)

            Row {
              id: currentTempRow
              visible: root.reportTempNum !== ""
              spacing: Style.space(2)
              anchors.left: parent.left
              anchors.leftMargin: Style.space(4)
              anchors.verticalCenter: parent.verticalCenter

              Text {
                id: currentTempNum
                textFormat: Text.PlainText
                text: root.reportTempNum
                color: root.barForeground
                font.family: root.bar.fontFamily
                font.pixelSize: Style.font.display
                font.bold: true
              }
              Text {
                textFormat: Text.PlainText
                text: root.tempUnit
                color: root.barForeground
                font.family: root.bar.fontFamily
                font.pixelSize: Style.font.body
                anchors.top: currentTempNum.top
                anchors.topMargin: Style.space(4)
              }
            }

            Text {
              id: titleLabel
              anchors.horizontalCenter: parent.horizontalCenter
              anchors.verticalCenter: parent.verticalCenter
              textFormat: Text.PlainText
              text: (root.hourlyTimeline.title || "Today").toUpperCase()
              color: root.barForeground
              font.family: root.bar.fontFamily
              font.pixelSize: Style.font.title
              font.bold: true
              font.letterSpacing: 1.4
            }

            Column {
              id: locationBlock
              anchors.right: parent.right
              anchors.rightMargin: Style.space(4)
              anchors.verticalCenter: parent.verticalCenter
              spacing: Style.space(4)

              Row {
                visible: !root.editingLocation && root.reportLocation !== ""
                spacing: Style.space(6)
                anchors.right: parent.right

                TapHandler {
                  onTapped: root.startEditingLocation()
                }
                HoverHandler {
                  cursorShape: Qt.PointingHandCursor
                }

                Text {
                  text: ""
                  color: Qt.darker(root.barForeground, 1.4)
                  font.family: root.bar.fontFamily
                  font.pixelSize: Style.font.body
                  anchors.verticalCenter: parent.verticalCenter
                }
                Text {
                  textFormat: Text.PlainText
                  text: (root.reportLocation || "").toUpperCase()
                  color: Qt.darker(root.barForeground, 1.4)
                  font.family: root.bar.fontFamily
                  font.pixelSize: Style.font.body
                  font.letterSpacing: 1
                  anchors.verticalCenter: parent.verticalCenter
                }
              }

              Row {
                visible: root.editingLocation
                spacing: Style.space(6)
                anchors.right: parent.right

                TextField {
                  id: locationField
                  width: Style.space(190)
                  enabled: !root.savingLocation
                  placeholderText: "Search city"
                  foreground: root.barForeground
                  font.family: root.bar.fontFamily

                  onTextChanged: if (root.editingLocation && !root.savingLocation) geocodeDebounce.restart()

                  Keys.onPressed: function(event) {
                    if (event.key === Qt.Key_Escape) {
                      root.cancelEditingLocation()
                      event.accepted = true
                    } else if (event.key === Qt.Key_Down) {
                      if (root.suggestionIndex < root.locationSuggestions.length - 1) root.suggestionIndex++
                      event.accepted = true
                    } else if (event.key === Qt.Key_Up) {
                      if (root.suggestionIndex > 0) root.suggestionIndex--
                      event.accepted = true
                    } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
                      root.commitLocation()
                      event.accepted = true
                    }
                  }
                }

                Rectangle {
                  width: Style.space(18)
                  height: Style.space(18)
                  anchors.verticalCenter: parent.verticalCenter
                  radius: Math.min(4, Style.cornerRadius)
                  color: !root.savingLocation && clearLocationArea.containsMouse ? Style.hoverFillFor(root.barForeground, Color.accent) : "transparent"

                  Text {
                    textFormat: Text.PlainText
                    anchors.centerIn: parent
                    text: root.savingLocation ? "󰦖" : "✕"
                    font.family: root.bar.fontFamily
                    color: Qt.darker(root.barForeground, 1.4)
                    font.pixelSize: Style.font.bodySmall

                    RotationAnimator on rotation {
                      running: root.savingLocation
                      from: 0; to: 360
                      duration: 800
                      loops: Animation.Infinite
                    }
                  }

                  MouseArea {
                    id: clearLocationArea
                    anchors.fill: parent
                    enabled: !root.savingLocation
                    hoverEnabled: true
                    cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: root.clearLocation()
                  }
                }
              }
            }
          }

          Column {
            visible: root.hasLocalAlerts
            width: parent.width
            spacing: Style.space(6)

            Text {
              textFormat: Text.PlainText
              text: "LOCAL ALERTS"
              color: Qt.darker(root.barForeground, 1.35)
              font.family: root.bar.fontFamily
              font.pixelSize: Style.font.caption
              font.letterSpacing: 1.2
              font.bold: true
            }

            Repeater {
              model: root.localAlerts

              Rectangle {
                required property var modelData
                width: parent.width
                radius: Style.cornerRadius
                color: Style.hoverFillFor(root.barForeground, Color.accent)
                height: alertCol.height + Style.space(12)

                Rectangle {
                  width: Style.space(3)
                  anchors.left: parent.left
                  anchors.top: parent.top
                  anchors.bottom: parent.bottom
                  anchors.margins: Style.space(4)
                  radius: width / 2
                  color: modelData.accent || "#E74C1C"
                }

                Column {
                  id: alertCol
                  anchors.left: parent.left
                  anchors.right: parent.right
                  anchors.leftMargin: Style.space(14)
                  anchors.rightMargin: Style.space(10)
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Style.space(2)

                  Text {
                    width: parent.width
                    textFormat: Text.PlainText
                    text: modelData.event
                    color: modelData.accent || root.barForeground
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.body
                    font.bold: true
                    wrapMode: Text.WordWrap
                  }

                  Text {
                    width: parent.width
                    visible: modelData.headline !== "" && modelData.headline !== modelData.event
                    textFormat: Text.PlainText
                    text: modelData.headline
                    color: root.barForeground
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.bodySmall
                    wrapMode: Text.WordWrap
                  }

                  Text {
                    width: parent.width
                    visible: modelData.area !== ""
                    textFormat: Text.PlainText
                    text: modelData.area
                    color: Qt.darker(root.barForeground, 1.4)
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.caption
                    wrapMode: Text.WordWrap
                    elide: Text.ElideRight
                    maximumLineCount: 2
                  }
                }
              }
            }
          }

          Column {
            id: timelineSection
            visible: root.hourlyTimeline.hours.length > 0
            width: parent.width
            spacing: Style.space(2)

            readonly property int slotCount: Model.TIMELINE_SLOTS
            readonly property real hourGap: root.hourGap
            readonly property real hourStep: root.hourSlotWidth + hourGap
            readonly property int labelWidth: root.timelineLabelWidth
            readonly property real labelGap: root.timelineLabelGap
            readonly property real hoursWidth: root.timelineHoursWidth
            readonly property real innerWidth: labelWidth + labelGap + hoursWidth
            readonly property real hoursX: labelWidth + labelGap

            Item {
              id: timelineBody
              width: parent.width
              height: timelineInner.height

              Item {
                id: timelineInner
                width: timelineSection.innerWidth
                height: timelinePad * 2 + sunRow.height + hourRow.height + rainRow.height + tempRow.height + blockRow.height + humidRow.height + Style.space(8)
                anchors.horizontalCenter: parent.horizontalCenter
                clip: false

                readonly property real timelinePad: Style.space(10)

                function sunMarkerX(fraction) {
                  var f = Math.max(0, Math.min(Model.TIMELINE_SLOTS, Number(fraction) || 0))
                  return timelineSection.hoursX + f * timelineSection.hourStep + root.hourSlotWidth / 2
                }

                Repeater {
                  model: root.hourlyTimeline.hours

                  Rectangle {
                    required property var modelData
                    required property int index
                    visible: modelData.isNow
                    x: timelineSection.hoursX + index * timelineSection.hourStep
                    width: root.hourSlotWidth
                    height: timelineInner.height
                    radius: Math.min(4, Style.cornerRadius)
                    z: 0
                    color: Qt.rgba(
                      Math.min(1, root.barForeground.r * 0.25 + 0.75),
                      Math.min(1, root.barForeground.g * 0.25 + 0.75),
                      Math.min(1, root.barForeground.b * 0.25 + 0.75),
                      0.38
                    )
                  }
                }

                Column {
                  width: parent.width
                  y: timelineInner.timelinePad
                  spacing: Style.space(2)
                  z: 1

                  Item {
                    id: sunRow
                    width: parent.width
                    height: root.hourlyTimeline.sunEvents && root.hourlyTimeline.sunEvents.length
                      ? Style.font.title + Style.space(2)
                      : 0
                    visible: height > 0

                    Repeater {
                      model: root.hourlyTimeline.sunEvents || []

                      Item {
                        required property var modelData
                        required property int index
                        height: sunRow.height
                        width: sunMarkerRow.width
                        x: {
                          var lineX = timelineInner.sunMarkerX(modelData.fraction)
                          var iconW = Math.max(1, sunIcon.implicitWidth)
                          var w = sunMarkerRow.width
                          var preferred = lineX - iconW / 2
                          var minX = timelineSection.hoursX
                          var maxX = timelineSection.hoursX + timelineSection.hoursWidth - w
                          return Math.max(minX, Math.min(maxX, preferred))
                        }

                        Row {
                          id: sunMarkerRow
                          spacing: Style.space(4)
                          anchors.verticalCenter: parent.verticalCenter

                          Text {
                            id: sunIcon
                            textFormat: Text.PlainText
                            text: modelData.icon
                            color: root.barForeground
                            font.family: root.bar.fontFamily
                            font.pixelSize: Style.font.title
                            anchors.verticalCenter: parent.verticalCenter
                          }

                          Text {
                            textFormat: Text.PlainText
                            text: modelData.timeLabel
                            color: Qt.darker(root.barForeground, 1.25)
                            font.family: root.bar.fontFamily
                            font.pixelSize: Style.font.caption
                            anchors.verticalCenter: parent.verticalCenter
                          }
                        }

                        Rectangle {
                          width: 1
                          color: root.barForeground
                          opacity: 0.28
                          z: -1
                          x: sunIcon.x + sunIcon.width / 2 - width / 2
                          y: sunIcon.y + Math.round(sunIcon.height * 0.55)
                          height: {
                            var top = sunRow.mapToItem(timelineInner, x + width / 2, y).y
                            return Math.max(0, timelineInner.height - top - timelineInner.timelinePad)
                          }
                        }
                      }
                    }
                  }

                  Row {
                    id: hourRow
                    width: parent.width
                    height: Style.font.caption + 2
                    spacing: 0

                    Item {
                      width: timelineSection.hoursX
                      height: parent.height
                    }

                    Row {
                      spacing: timelineSection.hourGap

                      Repeater {
                        model: root.hourlyTimeline.hours

                        Text {
                          required property var modelData
                          width: root.hourSlotWidth
                          textFormat: Text.PlainText
                          text: modelData.showHourLabel ? modelData.hourLabel : ""
                          color: Qt.darker(root.barForeground, 1.35)
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.caption
                          horizontalAlignment: Text.AlignHCenter
                        }
                      }
                    }
                  }

                  Row {
                    id: rainRow
                    width: parent.width
                    height: Style.font.title + Style.space(4)
                    spacing: 0

                    Item {
                      width: timelineSection.hoursX
                      height: parent.height
                    }

                    Row {
                      spacing: timelineSection.hourGap

                      Repeater {
                        model: root.hourlyTimeline.readings

                        Item {
                          required property var modelData
                          width: root.hourSlotWidth
                          height: rainRow.height

                          OpticalGlyph {
                            anchors.centerIn: parent
                            anchors.horizontalCenterOffset: -1
                            width: parent.width
                            height: parent.height
                            visible: {
                              var icon = modelData.icon || modelData.weatherIcon || Model.timelineWeatherIcon(
                                !!(modelData.raining || Model.isRainWeatherCode(modelData.weatherCode)),
                                !!Model.isThunderWeatherCode(modelData.weatherCode)
                              )
                              return icon !== ""
                            }
                            text: modelData.icon || modelData.weatherIcon || Model.timelineWeatherIcon(
                              !!(modelData.raining || Model.isRainWeatherCode(modelData.weatherCode)),
                              !!Model.isThunderWeatherCode(modelData.weatherCode)
                            )
                            fontFamily: root.bar.fontFamily
                            fontSize: Style.font.title
                            color: root.barForeground
                          }
                        }
                      }
                    }
                  }

                  Row {
                    id: tempRow
                    width: parent.width
                    spacing: 0

                    Item {
                      width: timelineSection.labelWidth
                      height: parent.height

                      Text {
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        textFormat: Text.PlainText
                        text: "temp"
                        color: Qt.darker(root.barForeground, 1.35)
                        font.family: root.bar.fontFamily
                        font.pixelSize: Style.font.caption
                      }
                    }

                    Item {
                      width: timelineSection.labelGap
                      height: 1
                    }

                    Row {
                      spacing: timelineSection.hourGap

                      Repeater {
                        model: root.hourlyTimeline.readings

                        Text {
                          required property var modelData
                          width: root.hourSlotWidth
                          textFormat: Text.PlainText
                          text: modelData.temp === "" || modelData.temp === undefined || modelData.temp === null
                            ? ""
                            : String(modelData.temp)
                          color: modelData.color || root.barForeground
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.body
                          horizontalAlignment: Text.AlignHCenter
                        }
                      }
                    }
                  }

                  Row {
                    id: blockRow
                    width: parent.width
                    spacing: 0

                    Item {
                      width: timelineSection.hoursX
                      height: parent.height
                    }

                    Row {
                      spacing: timelineSection.hourGap

                      Repeater {
                        model: root.hourlyTimeline.hours

                        Rectangle {
                          required property var modelData
                          width: root.hourSlotWidth
                          height: Math.max(root.blockSize, Style.space(16))
                          radius: Math.min(3, Style.cornerRadius)
                          color: modelData.color !== "" ? modelData.color : root.emptyBlockColor
                        }
                      }
                    }
                  }

                  Row {
                    id: humidRow
                    width: parent.width
                    spacing: 0

                    Item {
                      width: timelineSection.labelWidth
                      height: parent.height

                      Text {
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        textFormat: Text.PlainText
                        text: "humidity"
                        color: Qt.darker(root.barForeground, 1.35)
                        font.family: root.bar.fontFamily
                        font.pixelSize: Style.font.caption
                      }
                    }

                    Item {
                      width: timelineSection.labelGap
                      height: 1
                    }

                    Row {
                      spacing: timelineSection.hourGap

                      Repeater {
                        model: root.hourlyTimeline.readings

                        Text {
                          required property var modelData
                          width: root.hourSlotWidth
                          textFormat: Text.PlainText
                          text: modelData.humidity === "" || modelData.humidity === undefined || modelData.humidity === null
                            ? ""
                            : String(modelData.humidity)
                          color: Qt.darker(root.barForeground, 1.45)
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.caption
                          horizontalAlignment: Text.AlignHCenter
                        }
                      }
                    }
                  }
                }
              }
            }
          }

          Column {
            visible: root.editingLocation && !root.savingLocation && root.locationSuggestions.length > 0
            width: parent.width
            spacing: 0

            Repeater {
              model: root.locationSuggestions

              Rectangle {
                required property var modelData
                required property int index
                width: parent.width
                height: suggestionRow.implicitHeight + Style.space(12)
                radius: Style.cornerRadius
                color: index === root.suggestionIndex ? Style.hoverFillFor(root.barForeground, Color.accent) : "transparent"

                Row {
                  id: suggestionRow
                  anchors.left: parent.left
                  anchors.leftMargin: Style.space(8)
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Style.space(8)

                  Text {
                    textFormat: Text.PlainText
                    text: modelData.name
                    color: index === root.suggestionIndex ? Style.hoverStateColor(root.barForeground, Color.accent) : root.barForeground
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.body
                  }
                  Text {
                    textFormat: Text.PlainText
                    visible: text !== ""
                    text: modelData.description
                    color: Qt.darker(root.barForeground, 1.5)
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.bodySmall
                    anchors.verticalCenter: parent.verticalCenter
                  }
                }

                MouseArea {
                  anchors.fill: parent
                  hoverEnabled: true
                  cursorShape: Qt.PointingHandCursor
                  onPositionChanged: root.suggestionIndex = index
                  onClicked: root.pickSuggestion(modelData)
                }
              }
            }
          }

          Text {
            visible: !root.current
            text: "Fetching forecast…"
            color: Qt.darker(root.barForeground, 1.5)
            font.family: root.bar.fontFamily
            font.pixelSize: Style.font.bodySmall
            font.italic: true
          }

          Rectangle {
            visible: root.forecastDays.length > 0
            width: parent.width
            height: Style.spacing.hairline
            color: root.barForeground
            opacity: 0.12
          }

          Item {
            visible: root.forecastDays.length > 0
            width: parent.width
            height: forecastSection.height

              Column {
              id: forecastSection
              width: root.forecastSectionWidth
              anchors.horizontalCenter: parent.horizontalCenter
              spacing: Style.space(8)

              Item {
                width: parent.width
                height: Math.max(forecastModeGroup.height, forecastSectionTitle.height)

                Row {
                  id: forecastModeGroup
                  anchors.left: parent.left
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Style.space(2)

                  Button {
                    text: "high-low"
                    selected: !root.forecastTimelineMode
                    bordered: true
                    focusable: false
                    foreground: root.barForeground
                    accent: Color.accent
                    fontFamily: root.bar.fontFamily
                    fontSize: Style.font.caption
                    horizontalPadding: Style.space(6)
                    verticalPadding: Style.space(1)
                    onClicked: root.forecastMode = "range"
                  }

                  Button {
                    text: "timeline"
                    selected: root.forecastTimelineMode
                    bordered: true
                    focusable: false
                    foreground: root.barForeground
                    accent: Color.accent
                    fontFamily: root.bar.fontFamily
                    fontSize: Style.font.caption
                    horizontalPadding: Style.space(6)
                    verticalPadding: Style.space(1)
                    onClicked: root.forecastMode = "timeline"
                  }
                }

                Text {
                  id: forecastSectionTitle
                  anchors.horizontalCenter: parent.horizontalCenter
                  anchors.verticalCenter: parent.verticalCenter
                  textFormat: Text.PlainText
                  text: "7 DAY FORECAST"
                  color: Qt.darker(root.barForeground, 1.35)
                  font.family: root.bar.fontFamily
                  font.pixelSize: Style.font.caption
                  font.letterSpacing: 1.2
                  font.bold: true
                }
              }

              Item {
                width: root.forecastRowWidth
                height: forecastAxisHeader.height
                visible: root.forecastDays.length > 0

                Item {
                  id: forecastAxisHeader
                  anchors.left: parent.left
                  anchors.leftMargin: root.forecastAxisLeft
                  width: root.forecastAxisWidth
                  height: Style.font.caption + Style.space(2)

                  Text {
                    visible: !root.forecastTimelineMode
                    width: root.forecastTempWidth
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    textFormat: Text.PlainText
                    text: "low"
                    color: Qt.darker(root.barForeground, 1.45)
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.caption
                    font.letterSpacing: 0.5
                    horizontalAlignment: Text.AlignRight
                  }

                  Text {
                    visible: !root.forecastTimelineMode
                    width: root.forecastTempWidth
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    textFormat: Text.PlainText
                    text: "high"
                    color: Qt.darker(root.barForeground, 1.45)
                    font.family: root.bar.fontFamily
                    font.pixelSize: Style.font.caption
                    font.letterSpacing: 0.5
                  }

                  Item {
                    visible: root.forecastTimelineMode
                    anchors.fill: parent

                    Repeater {
                      model: root.forecastHourAxis

                      Text {
                        required property var modelData
                        required property int index
                        x: {
                          var slot = Math.max(0, Model.TIMELINE_SLOTS - 1)
                          var t = slot > 0 ? modelData.hour / slot : 0
                          var w = implicitWidth
                          if (index === 0) return 0
                          if (index === root.forecastHourAxis.length - 1)
                            return Math.max(0, parent.width - w)
                          return Math.max(0, parent.width * t - w / 2)
                        }
                        anchors.verticalCenter: parent.verticalCenter
                        textFormat: Text.PlainText
                        text: modelData.text
                        color: Qt.darker(root.barForeground, 1.45)
                        font.family: root.bar.fontFamily
                        font.pixelSize: Style.font.caption
                        font.letterSpacing: 0.5
                      }
                    }
                  }
                }
              }

              Item {
                id: daysAndLegend
                width: root.forecastRowWidth
                height: forecastDaysColumn.height

                Column {
                  id: forecastDaysColumn
                  width: root.forecastTimelineMode
                    ? root.forecastTimelineRowWidth
                    : root.forecastRowWidth
                  spacing: 0

                  Repeater {
                    model: root.forecastDays

                    Rectangle {
                      required property var modelData
                      width: forecastDaysColumn.width
                      height: Math.max(Style.space(24), rowBody.height + Style.space(6))
                      radius: Style.cornerRadius
                      color: {
                        if (modelData.date === root.selectedDayDate)
                          return Style.hoverFillFor(root.barForeground, Color.accent)
                        if (dayHover.containsMouse)
                          return Style.hoverFillFor(root.barForeground, Color.accent)
                        return "transparent"
                      }

                      Row {
                        id: rowBody
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.left: parent.left
                        spacing: root.forecastRowGap

                        Text {
                          width: root.forecastLabelWidth
                          textFormat: Text.PlainText
                          text: modelData.label.toUpperCase()
                          color: modelData.date === root.selectedDayDate ? root.barForeground : Qt.darker(root.barForeground, 1.25)
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.bodySmall
                          font.letterSpacing: 0.8
                          font.bold: modelData.date === root.selectedDayDate
                          elide: Text.ElideRight
                          anchors.verticalCenter: parent.verticalCenter
                        }

                        Text {
                          width: root.forecastIconWidth
                          textFormat: Text.PlainText
                          text: modelData.icon
                          color: root.barForeground
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.title
                          horizontalAlignment: Text.AlignHCenter
                          anchors.verticalCenter: parent.verticalCenter
                        }

                        Text {
                          visible: !root.forecastTimelineMode
                          width: root.forecastTempWidth
                          textFormat: Text.PlainText
                          text: modelData.lowText
                          color: Qt.darker(root.barForeground, 1.45)
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.body
                          horizontalAlignment: Text.AlignRight
                          anchors.verticalCenter: parent.verticalCenter
                        }

                        Row {
                          spacing: root.blockGap
                          anchors.verticalCenter: parent.verticalCenter

                          Repeater {
                            model: root.forecastTimelineMode ? modelData.hourBlocks : modelData.blocks

                            Text {
                              required property var modelData
                              width: root.blockSize
                              height: root.blockSize
                              textFormat: Text.PlainText
                              text: modelData.ch
                              color: modelData.filled ? modelData.color : root.emptyBlockColor
                              font.family: root.bar.fontFamily
                              font.pixelSize: root.blockSize
                              horizontalAlignment: Text.AlignHCenter
                              verticalAlignment: Text.AlignVCenter
                            }
                          }
                        }

                        Text {
                          visible: !root.forecastTimelineMode
                          width: root.forecastTempWidth
                          textFormat: Text.PlainText
                          text: modelData.highText
                          color: root.barForeground
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.body
                          font.bold: true
                          anchors.verticalCenter: parent.verticalCenter
                        }

                        Text {
                          visible: !root.forecastTimelineMode
                          width: root.forecastHumidityWidth
                          textFormat: Text.PlainText
                          text: modelData.humidityText
                          color: Qt.darker(root.barForeground, 1.4)
                          font.family: root.bar.fontFamily
                          font.pixelSize: Style.font.bodySmall
                          horizontalAlignment: Text.AlignRight
                          anchors.verticalCenter: parent.verticalCenter
                        }
                      }

                      MouseArea {
                        id: dayHover
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.selectDay(modelData.date)
                      }
                    }
                  }
                }

                Item {
                  id: tempLegendColumn
                  visible: root.forecastTimelineMode
                  anchors.right: parent.right
                  anchors.top: forecastDaysColumn.top
                  anchors.bottom: forecastDaysColumn.bottom
                  width: root.forecastLegendWidth
                  clip: true

                  readonly property int bandCount: Math.max(1, root.forecastTempLegend.length)

                  Repeater {
                    model: root.forecastTempLegend

                    Item {
                      required property var modelData
                      required property int index
                      width: tempLegendColumn.width
                      height: tempLegendColumn.height / tempLegendColumn.bandCount
                      y: index * height

                      readonly property real swatchSize: Math.max(3, Math.min(root.blockSize, Math.floor(height * 0.75)))
                      readonly property int labelSize: Math.max(7, Math.min(Style.font.caption - 1, Math.floor(height * 0.7)))

                      Row {
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.left: parent.left
                        spacing: Style.space(4)

                        Rectangle {
                          width: parent.parent.swatchSize
                          height: parent.parent.swatchSize
                          radius: Math.max(1, Math.round(width * 0.2))
                          color: String(modelData.color)
                          anchors.verticalCenter: parent.verticalCenter
                        }

                        Text {
                          textFormat: Text.PlainText
                          text: String(modelData.label)
                          color: Qt.darker(root.barForeground, 1.35)
                          font.family: root.bar.fontFamily
                          font.pixelSize: parent.parent.labelSize
                          font.letterSpacing: 0.2
                          anchors.verticalCenter: parent.verticalCenter
                        }
                      }
                    }
                  }
                }
              }
              }
          }

          Column {
            visible: root.hasNhcSystems
            width: parent.width
            spacing: Style.space(8)

            Rectangle {
              width: parent.width
              height: Style.spacing.hairline
              color: root.barForeground
              opacity: 0.12
            }

            Text {
              textFormat: Text.PlainText
              text: "NHC TROPICAL SYSTEMS"
              color: Qt.darker(root.barForeground, 1.35)
              font.family: root.bar.fontFamily
              font.pixelSize: Style.font.caption
              font.letterSpacing: 1.2
              font.bold: true
            }

            Repeater {
              model: root.nhcRows

              Rectangle {
                required property var modelData
                width: parent.width
                height: nhcCol.height + Style.space(8)
                radius: Style.cornerRadius
                color: nhcHover.containsMouse
                  ? Style.hoverFillFor(root.barForeground, Color.accent)
                  : "transparent"

                Column {
                  id: nhcCol
                  width: parent.width
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Style.space(2)

                  Row {
                    width: parent.width
                    spacing: Style.space(8)

                    Text {
                      width: Math.max(Style.space(64), parent.width * 0.28)
                      textFormat: Text.PlainText
                      text: String(modelData.name || "").toUpperCase()
                      color: root.barForeground
                      font.family: root.bar.fontFamily
                      font.pixelSize: Style.font.bodySmall
                      font.bold: true
                      elide: Text.ElideRight
                      anchors.verticalCenter: parent.verticalCenter
                    }

                    Text {
                      width: Math.max(Style.space(80), parent.width * 0.34)
                      textFormat: Text.PlainText
                      text: modelData.ocean || ""
                      color: Qt.darker(root.barForeground, 1.3)
                      font.family: root.bar.fontFamily
                      font.pixelSize: Style.font.bodySmall
                      elide: Text.ElideRight
                      anchors.verticalCenter: parent.verticalCenter
                    }

                    Item {
                      width: Style.space(18)
                      height: Style.space(16)
                      anchors.verticalCenter: parent.verticalCenter

                      NhcIcon {
                        anchors.centerIn: parent
                        kind: modelData.iconKind || "depression"
                        width: Style.space(16)
                        height: Style.space(16)
                      }
                    }

                    Text {
                      width: Math.max(Style.space(36), parent.width * 0.16)
                      textFormat: Text.PlainText
                      text: modelData.chance || "—"
                      color: "#FF7A00"
                      font.family: root.bar.fontFamily
                      font.pixelSize: Style.font.bodySmall
                      font.bold: true
                      horizontalAlignment: Text.AlignRight
                      anchors.verticalCenter: parent.verticalCenter
                    }
                  }
                }

                MouseArea {
                  id: nhcHover
                  anchors.fill: parent
                  hoverEnabled: true
                  cursorShape: Qt.PointingHandCursor
                  onClicked: root.openNhcUrl(modelData.url)
                }
              }
            }

            Text {
              textFormat: Text.PlainText
              text: "Source: nhc.noaa.gov"
              color: Qt.darker(root.barForeground, 1.55)
              font.family: root.bar.fontFamily
              font.pixelSize: Style.font.caption
            }
          }
        }
      }
    }
  }
}
