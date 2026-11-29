
export function createSelectionTools() {
  let mode = "freehand";
  let points = [];
  let isDrawing = false;
  let isClosed = false;

  function setMode(nextMode) {
    if (
      nextMode !== "freehand" &&
      nextMode !== "polygon"
    ) {
      return;
    }

    mode = nextMode;
    points = [];
    isDrawing = false;
    isClosed = false;
  }

  function start(x, y) {
    if (isClosed) {
      clear();
    }

    if (mode === "freehand") {
      points = [{ x, y }];
      isDrawing = true;
      return;
    }

    points.push({ x, y });
  }

  function move(x, y) {
    if (!isDrawing || mode !== "freehand") {
      return;
    }

    const last = points[points.length - 1];

    if (!last) return;

    const distance = Math.hypot(
      x - last.x,
      y - last.y
    );

    if (distance < 2) return;

    points.push({ x, y });
  }

  function finish() {
    if (mode === "freehand" && isDrawing) {
      isDrawing = false;

      if (points.length >= 3) {
        isClosed = true;
      }
    }
  }

  function closePolygon() {
    if (mode !== "polygon" || points.length < 3) {
      return false;
    }

    isClosed = true;
    return true;
  }

  function undo() {
    if (points.length === 0) return false;

    points.pop();
    isClosed = false;

    return true;
  }

  function clear() {
    points = [];
    isDrawing = false;
    isClosed = false;
  }

  function draw(context) {
    if (!context || points.length === 0) {
      return;
    }

    context.save();

    context.beginPath();
    context.moveTo(points[0].x, points[0].y);

    for (let i = 1; i < points.length; i++) {
      context.lineTo(
        points[i].x,
        points[i].y
      );
    }

    if (isClosed) {
      context.closePath();
    }

    context.strokeStyle = "#ffffff";
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    context.stroke();

    context.strokeStyle = "#168cff";
    context.lineWidth = 1;
    context.setLineDash([6, 4]);
    context.lineDashOffset = 5;
    context.stroke();

    context.restore();
  }

  function getPoints() {
    return points.map(point => ({
      x: point.x,
      y: point.y
    }));
  }

  function getMode() {
    return mode;
  }

  function isSelectionClosed() {
    return isClosed;
  }

  return {
    setMode,
    start,
    move,
    finish,
    closePolygon,
    undo,
    clear,
    draw,
    getPoints,
    getMode,
    isSelectionClosed
  };
}
