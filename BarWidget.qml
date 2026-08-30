import QtQuick
import qs.Commons
import qs.Ui

BarWidget {
  id: root
  moduleName: "gravey-weather"

  readonly property string iconLabel: panelLoader.item ? panelLoader.item.iconLabel : ""
  readonly property string tempLabel: panelLoader.item ? panelLoader.item.tempLabel : ""

  function injectPanel() {
    var target = panelLoader.item
    if (!target) return
    if ("bar" in target) target.bar = root.bar
    if ("settings" in target) target.settings = root.settings
    if ("anchorItem" in target) target.anchorItem = button
    if ("hostWidget" in target) target.hostWidget = root
  }

  function refresh() {
    if (panelLoader.item && panelLoader.item.refresh) panelLoader.item.refresh()
  }

  function togglePanel() {
    if (panelLoader.item && panelLoader.item.toggle) panelLoader.item.toggle()
  }

  readonly property bool opened: panelLoader.item ? panelLoader.item.opened === true : false

  function open() {
    if (panelLoader.item && panelLoader.item.openFromHotkey) panelLoader.item.openFromHotkey()
  }

  function close() {
    if (panelLoader.item && panelLoader.item.close) panelLoader.item.close()
  }

  readonly property bool popoutSwitchClosing: panelLoader.item ? panelLoader.item.popoutSwitchClosing === true : false

  function closeForPopoutSwitch() {
    if (panelLoader.item) panelLoader.item.closeForPopoutSwitch()
  }

  visible: iconLabel !== "" || tempLabel !== ""
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight
  readonly property real openPanelIndicatorWidth: Math.max(Style.space(10), pill.implicitWidth)

  onBarChanged: injectPanel()
  onSettingsChanged: injectPanel()

  Loader {
    id: panelLoader
    active: true
    source: Qt.resolvedUrl("Panel.qml")
    visible: false
    onLoaded: {
      root.injectPanel()
      Qt.callLater(root.injectPanel)
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: ""
    labelVisible: false
    hasVisualContent: root.iconLabel !== "" || root.tempLabel !== ""
    fixedWidth: root.vertical ? -1 : pill.implicitWidth + Style.space(20)
    fixedHeight: root.vertical ? pill.implicitHeight + Style.space(8) : -1
    tooltipText: ""

    onPressed: function(b) {
      if (!root.bar) return
      if (b === Qt.MiddleButton) root.refresh()
      else root.togglePanel()
    }

    // Weather nerd-font glyphs paint past their advance width. Keep the
    // icon in its own optically-centered slot so that ink cannot spill
    // into the clock; the temperature is ordinary text beside it.
    Grid {
      id: pill
      anchors.centerIn: parent
      columns: root.vertical ? 1 : 2
      rows: root.vertical ? 2 : 1
      columnSpacing: root.tempLabel !== "" ? Style.space(6) : 0
      rowSpacing: root.tempLabel !== "" ? Style.space(2) : 0
      horizontalItemAlignment: Grid.AlignHCenter
      verticalItemAlignment: Grid.AlignVCenter

      Item {
        width: Style.bar.statusSlot
        height: Style.bar.statusSlot
        visible: root.iconLabel !== ""

        OpticalGlyph {
          anchors.centerIn: parent
          width: Style.bar.iconCanvas
          height: Style.bar.iconCanvas
          text: root.iconLabel
          fontFamily: button.fontFamily
          fontSize: Style.bar.iconFont
          color: button.foreground
        }
      }

      Text {
        visible: root.tempLabel !== ""
        textFormat: Text.PlainText
        text: root.tempLabel
        color: button.foreground
        font.family: button.fontFamily
        font.pixelSize: Style.font.body
      }
    }
  }
}
