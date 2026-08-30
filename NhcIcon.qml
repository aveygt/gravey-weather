import QtQuick
import qs.Commons

// NHC tropical-cyclone legend icons (depression / storm / hurricane / remnants
// / formation chance bands), drawn to match https://www.nhc.noaa.gov/
Item {
  id: root

  property string kind: "depression"
  property color stormColor: "#CE2029"
  property color formationLow: "#F0D000"
  property color formationMedium: "#FF9A3C"
  property color formationHigh: "#CE2029"
  property color formationNone: "#888888"

  width: Style.space(16)
  height: width

  onKindChanged: canvas.requestPaint()
  onWidthChanged: canvas.requestPaint()
  onHeightChanged: canvas.requestPaint()
  onStormColorChanged: canvas.requestPaint()

  Canvas {
    id: canvas
    anchors.fill: parent
    antialiasing: true

    onPaint: {
      var ctx = getContext("2d")
      var w = width
      var h = height
      var cx = w / 2
      var cy = h / 2
      var r = Math.min(w, h) * 0.34
      ctx.clearRect(0, 0, w, h)

      function strokeCircle(radius, color, lineWidth) {
        ctx.beginPath()
        ctx.arc(cx, cy, radius, 0, Math.PI * 2)
        ctx.strokeStyle = color
        ctx.lineWidth = lineWidth
        ctx.stroke()
      }

      function fillCircle(radius, color) {
        ctx.beginPath()
        ctx.arc(cx, cy, radius, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.fill()
      }

      function drawX(color, size, lineWidth) {
        var s = size
        ctx.beginPath()
        ctx.moveTo(cx - s, cy - s)
        ctx.lineTo(cx + s, cy + s)
        ctx.moveTo(cx + s, cy - s)
        ctx.lineTo(cx - s, cy + s)
        ctx.strokeStyle = color
        ctx.lineWidth = lineWidth
        ctx.lineCap = "round"
        ctx.stroke()
      }

      // Classic NHC cyclone mark: circle + two curved arms.
      function drawCyclone(filled) {
        var color = root.stormColor
        var arm = r * 1.55
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        if (filled) {
          fillCircle(r, color)
        } else {
          strokeCircle(r, color, Math.max(1.4, w * 0.1))
        }

        ctx.beginPath()
        ctx.strokeStyle = color
        ctx.lineWidth = filled ? Math.max(2, w * 0.16) : Math.max(1.5, w * 0.11)
        ctx.moveTo(cx - r * 0.15, cy - r * 0.75)
        ctx.quadraticCurveTo(cx - arm * 0.85, cy - arm * 1.05, cx - arm * 0.2, cy - arm * 1.25)
        ctx.moveTo(cx + r * 0.15, cy + r * 0.75)
        ctx.quadraticCurveTo(cx + arm * 0.85, cy + arm * 1.05, cx + arm * 0.2, cy + arm * 1.25)
        ctx.stroke()
      }

      function drawFormation(color) {
        // Compact stand-in for the hatched formation oval + X.
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(1.35, 0.85)
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2)
        ctx.strokeStyle = color
        ctx.lineWidth = Math.max(1.2, w * 0.09)
        ctx.stroke()
        ctx.restore()
        drawX(color, r * 0.55, Math.max(1.4, w * 0.11))
      }

      switch (String(root.kind || "")) {
        case "hurricane":
          drawCyclone(true)
          break
        case "storm":
          drawCyclone(false)
          break
        case "depression":
          strokeCircle(r * 1.05, root.stormColor, Math.max(1.6, w * 0.12))
          break
        case "remnants":
          fillCircle(r * 1.05, root.stormColor)
          drawX("#111111", r * 0.55, Math.max(1.6, w * 0.14))
          break
        case "formationLow":
          drawFormation(root.formationLow)
          break
        case "formationMedium":
          drawFormation(root.formationMedium)
          break
        case "formationHigh":
          drawFormation(root.formationHigh)
          break
        case "formationNone":
          drawX(root.formationNone, r * 0.75, Math.max(1.6, w * 0.12))
          break
        default:
          strokeCircle(r, root.stormColor, Math.max(1.4, w * 0.1))
          break
      }
    }

    Component.onCompleted: requestPaint()
  }
}
