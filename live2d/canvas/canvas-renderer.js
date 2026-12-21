
// ========================================
// メッシュ点の表示設定
// ========================================

function shouldShowMeshPoints(state) {
  const mode = state.meshPointsMode || "auto";

  if (mode === "always") return true;
  if (mode === "never") return false;

  return (
    state.activeTool === "mesh" ||
    state.activeTool === "deform"
  );
}

// ========================================
// 色調補正
// ========================================

function getColorAdjustmentFilter(part) {
  const brightness = Number(part.brightness ?? 0);
  const contrast = Number(part.contrast ?? 0);
  const saturation = Number(part.saturation ?? 0);
  const hue = Number(part.hue ?? 0);

  return [
    `brightness(${100 + brightness}%)`,
    `contrast(${100 + contrast}%)`,
    `saturate(${100 + saturation}%)`,
    `hue-rotate(${hue}deg)`
  ].join(" ");
}

function getAdjustedPartImage(state, part) {
  const image = part.image;

  if (!image) return image;

  const brightness = Number(part.brightness ?? 0);
  const contrast = Number(part.contrast ?? 0);
  const saturation = Number(part.saturation ?? 0);
  const hue = Number(part.hue ?? 0);

  if (
    brightness === 0 &&
    contrast === 0 &&
    saturation === 0 &&
    hue === 0
  ) {
    return image;
  }

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  if (!width || !height) return image;

  const cacheKey = [
    brightness,
    contrast,
    saturation,
    hue,
    width,
    height
  ].join("_");

  if (!state.colorAdjustmentCache) {
    state.colorAdjustmentCache = new Map();
  }

  const cached = state.colorAdjustmentCache.get(part.id);

  if (cached && cached.key === cacheKey) {
    return cached.canvas;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");

  if (!ctx || !("filter" in ctx)) {
    return image;
  }

  ctx.filter = getColorAdjustmentFilter(part);
  ctx.drawImage(image, 0, 0, width, height);
  ctx.filter = "none";

  state.colorAdjustmentCache.set(part.id, {
    key: cacheKey,
    canvas
  });

  return canvas;
}

// ========================================
// メイン描画
// ========================================

export function renderCanvas(state) {
  const canvas = state.canvas;
  const context = state.context;

  if (!canvas || !context) return;

  const width = state.canvasWidth || canvas.clientWidth;
  const height = state.canvasHeight || canvas.clientHeight;

  context.save();
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.clearRect(0, 0, width, height);

  drawBackground(context, width, height);

  if (state.gridEnabled) {
    drawGrid(state, context, width, height);
  }

  drawParts(state, context);
  drawPaintStrokes(state, context);
  drawMeshes(state, context);
  drawDeformers(state, context);
  drawSelection(state, context);
  drawResizeHandles(state, context);
  drawBrushCursor(state, context);

  context.restore();
}

function drawBackground(context, width, height) {
  context.save();
  context.fillStyle = "#151620";
  context.fillRect(0, 0, width, height);
  context.restore();
}

function drawGrid(state, context, width, height) {
  const gridSize = 24 * (state.zoom || 1);
  if (gridSize < 4) return;

  const offsetX = width / 2 + (state.panX || 0);
  const offsetY = height / 2 + (state.panY || 0);

  context.save();
  context.strokeStyle = "rgba(255,255,255,0.06)";
  context.lineWidth = 1;
  context.beginPath();

  const startX = ((offsetX % gridSize) + gridSize) % gridSize;
  const startY = ((offsetY % gridSize) + gridSize) % gridSize;

  for (let x = startX; x < width; x += gridSize) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }

  for (let y = startY; y < height; y += gridSize) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }

  context.stroke();
  context.restore();
}

// ========================================
// パーツサイズ・座標
// ========================================

function getPartSize(part) {
  return {
    width:
      part.width ||
      part.image?.naturalWidth ||
      part.image?.width ||
      0,

    height:
      part.height ||
      part.image?.naturalHeight ||
      part.image?.height ||
      0
  };
}

function partPointToScreen(state, part, localX, localY) {
  const scale = state.zoom || 1;
  const { width, height } = getPartSize(part);

  const centerX = width / 2;
  const centerY = height / 2;

  let dx = localX - centerX;
  let dy = localY - centerY;

  dx *= part.scaleX ?? 1;
  dy *= part.scaleY ?? 1;

  const angle =
    ((part.rotation || 0) + (part.physicsRotation || 0)) *
    Math.PI / 180;

  const rotatedX =
    dx * Math.cos(angle) -
    dy * Math.sin(angle);

  const rotatedY =
    dx * Math.sin(angle) +
    dy * Math.cos(angle);

  return {
    x:
      ((part.x || 0) + centerX + rotatedX) *
      scale +
      (state.panX || 0),

    y:
      ((part.y || 0) + centerY + rotatedY) *
      scale +
      (state.panY || 0)
  };
}

function getWarpDeformer(state, partId) {
  return (state.deformers || []).find(
    deformer =>
      deformer.partId === partId &&
      deformer.visible !== false &&
      deformer.warp &&
      Array.isArray(deformer.warp.vertices)
  ) || null;
}

// ========================================
// パーツ描画
// ========================================

function drawParts(state, context) {
  const scale = state.zoom || 1;

  for (const part of state.parts || []) {
    if (!part.visible || !part.image) continue;

    const { width, height } = getPartSize(part);
    if (!width || !height) continue;

    const strokes = part.maskStrokes || [];

    if (!strokes.length) {
      drawSinglePart(state, context, part, width, height, scale);
      continue;
    }

    const layer = getMaskCanvas(
      state,
      part.id,
      context.canvas.width,
      context.canvas.height
    );

    const layerContext = layer.getContext("2d");
    layerContext.clearRect(0, 0, layer.width, layer.height);

    drawSinglePart(
      state,
      layerContext,
      part,
      width,
      height,
      scale
    );

    applyMaskStrokes(state, layer, part, strokes);

    context.drawImage(layer, 0, 0);
  }

  // 削除されたパーツの色調補正キャッシュを整理
  if (state.colorAdjustmentCache) {
    const activeIds = new Set(
      (state.parts || []).map(part => part.id)
    );

    for (const partId of state.colorAdjustmentCache.keys()) {
      if (!activeIds.has(partId)) {
        state.colorAdjustmentCache.delete(partId);
      }
    }
  }
}

function drawSinglePart(state, context, part, width, height, scale) {
  context.save();

  context.globalAlpha = Math.max(
    0,
    Math.min(1, part.opacity ?? 1)
  );

  const sourceImage = getAdjustedPartImage(state, part);
  const deformer = getWarpDeformer(state, part.id);

  if (deformer) {
    drawWarpedImage(
      state,
      context,
      part,
      deformer,
      sourceImage
    );

    context.restore();
    return;
  }

  const x =
    (part.x || 0) * scale +
    (state.panX || 0);

  const y =
    (part.y || 0) * scale +
    (state.panY || 0);

  const mesh = state.meshes?.find(
    item => item.partId === part.id
  );

  if (!mesh || !mesh.vertices?.length || !mesh.triangles?.length) {
    drawNormalPart(
      state,
      context,
      part,
      x,
      y,
      width,
      height,
      sourceImage
    );

    context.restore();
    return;
  }

  const isUndeformed = mesh.vertices.every(vertex =>
    Math.abs(vertex.x - vertex.originalX) < 0.001 &&
    Math.abs(vertex.y - vertex.originalY) < 0.001
  );

  if (isUndeformed) {
    drawNormalPart(
      state,
      context,
      part,
      x,
      y,
      width,
      height,
      sourceImage
    );
  } else {
    drawMeshImage(
      state,
      context,
      part,
      mesh,
      sourceImage
    );
  }

  context.restore();
}

// ========================================
// マスク
// ========================================

function getMaskCanvas(state, partId, width, height) {
  if (!state.maskCanvasCache) {
    state.maskCanvasCache = new Map();
  }

  let canvas = state.maskCanvasCache.get(partId);

  if (!canvas) {
    canvas = document.createElement("canvas");
    state.maskCanvasCache.set(partId, canvas);
  }

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  return canvas;
}

function applyMaskStrokes(state, targetCanvas, part, strokes) {
  const maskCanvas = getMaskCanvas(
    state,
    `mask_${part.id}`,
    targetCanvas.width,
    targetCanvas.height
  );

  const maskContext = maskCanvas.getContext("2d");
  if (!maskContext) return;

  maskContext.clearRect(
    0,
    0,
    maskCanvas.width,
    maskCanvas.height
  );

  maskContext.fillStyle = "#ffffff";
  maskContext.fillRect(
    0,
    0,
    maskCanvas.width,
    maskCanvas.height
  );

  const zoom = state.zoom || 1;
  const partScale = Math.sqrt(
    Math.abs((part.scaleX ?? 1) * (part.scaleY ?? 1))
  );

  for (const stroke of strokes) {
    const points = stroke.points || [];
    if (!points.length) continue;

    maskContext.save();

    maskContext.globalCompositeOperation =
      stroke.mode === "reveal"
        ? "source-over"
        : "destination-out";

    maskContext.strokeStyle = "#ffffff";
    maskContext.fillStyle = "#ffffff";
    maskContext.lineWidth =
      Math.max(1, (stroke.size || 1) * zoom * partScale);

    maskContext.lineCap = "round";
    maskContext.lineJoin = "round";

    const first = partPointToScreen(
      state,
      part,
      points[0].x,
      points[0].y
    );

    if (points.length === 1) {
      maskContext.beginPath();
      maskContext.arc(
        first.x,
        first.y,
        maskContext.lineWidth / 2,
        0,
        Math.PI * 2
      );
      maskContext.fill();
    } else {
      maskContext.beginPath();
      maskContext.moveTo(first.x, first.y);

      for (let i = 1; i < points.length; i++) {
        const point = partPointToScreen(
          state,
          part,
          points[i].x,
          points[i].y
        );

        maskContext.lineTo(point.x, point.y);
      }

      maskContext.stroke();
    }

    maskContext.restore();
  }

  const targetContext = targetCanvas.getContext("2d");
  targetContext.save();
  targetContext.globalCompositeOperation = "destination-in";
  targetContext.drawImage(maskCanvas, 0, 0);
  targetContext.restore();
}

// ========================================
// 通常画像
// ========================================

function drawNormalPart(
  state,
  context,
  part,
  x,
  y,
  width,
  height,
  sourceImage = part.image
) {
  const scale = state.zoom || 1;

  const centerX = x + width * scale / 2;
  const centerY = y + height * scale / 2;

  context.translate(centerX, centerY);

  context.rotate(
    ((part.rotation || 0) + (part.physicsRotation || 0)) *
    Math.PI / 180
  );

  context.scale(part.scaleX ?? 1, part.scaleY ?? 1);

  context.drawImage(
    sourceImage,
    -width * scale / 2,
    -height * scale / 2,
    width * scale,
    height * scale
  );
}

// ========================================
// ワープ画像
// ========================================

function drawWarpedImage(
  state,
  context,
  part,
  deformer,
  sourceImage = part.image
) {
  const warp = deformer.warp;
  const columns = warp.columns;
  const rows = warp.rows;

  if (
    !columns ||
    !rows ||
    !Array.isArray(warp.vertices) ||
    warp.vertices.length !== (columns + 1) * (rows + 1)
  ) {
    drawFallbackPart(state, context, part, sourceImage);
    return;
  }

  const sourceWidth =
    sourceImage.naturalWidth || sourceImage.width;

  const sourceHeight =
    sourceImage.naturalHeight || sourceImage.height;

  if (!sourceWidth || !sourceHeight) return;

  const offsetX =
    (deformer.x || 0) - (part.x || 0);

  const offsetY =
    (deformer.y || 0) - (part.y || 0);

  function getVertex(column, row) {
    return warp.vertices[
      row * (columns + 1) + column
    ];
  }

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const tl = getVertex(column, row);
      const tr = getVertex(column + 1, row);
      const bl = getVertex(column, row + 1);
      const br = getVertex(column + 1, row + 1);

      if (!tl || !tr || !bl || !br) continue;

      const sx1 = column / columns * sourceWidth;
      const sx2 = (column + 1) / columns * sourceWidth;
      const sy1 = row / rows * sourceHeight;
      const sy2 = (row + 1) / rows * sourceHeight;

      const sourceTL = { x: sx1, y: sy1 };
      const sourceTR = { x: sx2, y: sy1 };
      const sourceBL = { x: sx1, y: sy2 };
      const sourceBR = { x: sx2, y: sy2 };

      const destTL = partPointToScreen(
        state, part, offsetX + tl.x, offsetY + tl.y
      );

      const destTR = partPointToScreen(
        state, part, offsetX + tr.x, offsetY + tr.y
      );

      const destBL = partPointToScreen(
        state, part, offsetX + bl.x, offsetY + bl.y
      );

      const destBR = partPointToScreen(
        state, part, offsetX + br.x, offsetY + br.y
      );

      drawImageTriangle(
        context,
        sourceImage,
        [sourceTL, sourceTR, sourceBL],
        [destTL, destTR, destBL]
      );

      drawImageTriangle(
        context,
        sourceImage,
        [sourceTR, sourceBR, sourceBL],
        [destTR, destBR, destBL]
      );
    }
  }
}

function drawFallbackPart(
  state,
  context,
  part,
  sourceImage = part.image
) {
  const { width, height } = getPartSize(part);
  const scale = state.zoom || 1;

  const centerX =
    ((part.x || 0) + width / 2) * scale +
    (state.panX || 0);

  const centerY =
    ((part.y || 0) + height / 2) * scale +
    (state.panY || 0);

  context.save();
  context.translate(centerX, centerY);

  context.rotate(
    ((part.rotation || 0) + (part.physicsRotation || 0)) *
    Math.PI / 180
  );

  context.scale(part.scaleX ?? 1, part.scaleY ?? 1);

  context.drawImage(
    sourceImage,
    -width * scale / 2,
    -height * scale / 2,
    width * scale,
    height * scale
  );

  context.restore();
}

// ========================================
// メッシュ画像
// ========================================

function drawMeshImage(
  state,
  context,
  part,
  mesh,
  sourceImage = part.image
) {
  const sourceWidth =
    sourceImage.naturalWidth || sourceImage.width;

  const sourceHeight =
    sourceImage.naturalHeight || sourceImage.height;

  for (const triangle of mesh.triangles) {
    const indices = triangle.vertices;

    if (!indices || indices.length !== 3) continue;

    const a = mesh.vertices[indices[0]];
    const b = mesh.vertices[indices[1]];
    const c = mesh.vertices[indices[2]];

    if (!a || !b || !c) continue;

    const source = [
      { x: a.u * sourceWidth, y: a.v * sourceHeight },
      { x: b.u * sourceWidth, y: b.v * sourceHeight },
      { x: c.u * sourceWidth, y: c.v * sourceHeight }
    ];

    const destination = [
      partPointToScreen(state, part, a.x, a.y),
      partPointToScreen(state, part, b.x, b.y),
      partPointToScreen(state, part, c.x, c.y)
    ];

    drawImageTriangle(
      context,
      sourceImage,
      source,
      destination
    );
  }
}

// ========================================
// 三角形画像描画
// ========================================

function drawImageTriangle(context, image, source, destination) {
  const [s0, s1, s2] = source;
  const [d0, d1, d2] = destination;

  const denominator =
    s0.x * (s1.y - s2.y) +
    s1.x * (s2.y - s0.y) +
    s2.x * (s0.y - s1.y);

  if (Math.abs(denominator) < 0.000001) return;

  const A = (
    d0.x * (s1.y - s2.y) +
    d1.x * (s2.y - s0.y) +
    d2.x * (s0.y - s1.y)
  ) / denominator;

  const C = (
    d0.y * (s1.y - s2.y) +
    d1.y * (s2.y - s0.y) +
    d2.y * (s0.y - s1.y)
  ) / denominator;

  const B = (
    d0.x * (s2.x - s1.x) +
    d1.x * (s0.x - s2.x) +
    d2.x * (s1.x - s0.x)
  ) / denominator;

  const D = (
    d0.y * (s2.x - s1.x) +
    d1.y * (s0.x - s2.x) +
    d2.y * (s1.x - s0.x)
  ) / denominator;

  const E = d0.x - A * s0.x - B * s0.y;
  const F = d0.y - C * s0.x - D * s0.y;

  context.save();
  context.beginPath();
  context.moveTo(d0.x, d0.y);
  context.lineTo(d1.x, d1.y);
  context.lineTo(d2.x, d2.y);
  context.closePath();
  context.clip();

  context.transform(A, C, B, D, E, F);
  context.drawImage(image, 0, 0);
  context.restore();
}

// ========================================
// ペイントレイヤー
// ========================================

function getPaintLayer(state, part, width, height) {
  if (!state.paintLayerCache) {
    state.paintLayerCache = new Map();
  }

  let layer = state.paintLayerCache.get(part.id);

  if (!layer) {
    layer = document.createElement("canvas");
    state.paintLayerCache.set(part.id, layer);
  }

  const targetWidth = Math.max(1, Math.ceil(width));
  const targetHeight = Math.max(1, Math.ceil(height));

  if (
    layer.width !== targetWidth ||
    layer.height !== targetHeight
  ) {
    layer.width = targetWidth;
    layer.height = targetHeight;
  }

  return layer;
}

function drawTaperedPaintStroke(context, stroke) {
  const points = stroke.points || [];
  if (!points.length) return;

  const size = Math.max(1, stroke.size || 1);
  const taper = Math.max(0, Math.min(1, stroke.taper ?? 0));

  context.strokeStyle = stroke.color || "#ff6699";
  context.fillStyle = stroke.color || "#ff6699";
  context.lineCap = "round";
  context.lineJoin = "round";

  function pressureFactor(point) {
    const pressure = Math.max(
      0.1,
      Math.min(1, point.pressure ?? 1)
    );

    return 0.15 + pressure * 0.85;
  }

  if (points.length === 1) {
    const radius = size * pressureFactor(points[0]) / 2;

    context.beginPath();
    context.arc(
      points[0].x,
      points[0].y,
      radius,
      0,
      Math.PI * 2
    );
    context.fill();
    return;
  }

  const lengths = [];
  let totalLength = 0;

  for (let i = 1; i < points.length; i++) {
    const distance = Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    );

    lengths.push(distance);
    totalLength += distance;
  }

  if (totalLength < 0.001) {
    const radius = size * pressureFactor(points[0]) / 2;

    context.beginPath();
    context.arc(
      points[0].x,
      points[0].y,
      radius,
      0,
      Math.PI * 2
    );
    context.fill();
    return;
  }

  const taperLength = totalLength * taper * 0.35;
  let traveled = 0;

  for (let i = 0; i < lengths.length; i++) {
    const start = points[i];
    const end = points[i + 1];
    const distance = lengths[i];

    if (distance < 0.001) continue;

    const middle = traveled + distance / 2;

    const startFactor = taperLength > 0
      ? Math.min(1, middle / taperLength)
      : 1;

    const endFactor = taperLength > 0
      ? Math.min(1, (totalLength - middle) / taperLength)
      : 1;

    const taperFactor = Math.max(
      0.08,
      Math.min(startFactor, endFactor)
    );

    const pressure = (
      pressureFactor(start) +
      pressureFactor(end)
    ) / 2;

    context.lineWidth = size * taperFactor * pressure;

    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();

    traveled += distance;
  }
}

function drawFillPaint(context, stroke) {
  const width = Math.max(1, stroke.width || 1);
  const runs = stroke.runs || [];

  context.fillStyle = stroke.color || "#ff6699";

  for (let i = 0; i < runs.length; i += 2) {
    let index = runs[i];
    let remaining = runs[i + 1];

    while (remaining > 0) {
      const y = Math.floor(index / width);
      const x = index % width;
      const length = Math.min(remaining, width - x);

      context.fillRect(x, y, length, 1);

      index += length;
      remaining -= length;
    }
  }
}

// ========================================
// ペイント描画
// ========================================

function drawPaintStrokes(state, context) {
  for (const part of state.parts || []) {
    if (!part.visible || !part.image) continue;

    const strokes = part.paintStrokes || [];
    if (!strokes.length) continue;

    const { width, height } = getPartSize(part);
    if (!width || !height) continue;

    const layer = getPaintLayer(state, part, width, height);
    const paintContext = layer.getContext("2d");
    if (!paintContext) continue;

    paintContext.imageSmoothingEnabled = true;
    paintContext.imageSmoothingQuality = "high";
    paintContext.clearRect(0, 0, layer.width, layer.height);

    for (const stroke of strokes) {
      paintContext.save();

      paintContext.globalAlpha = Math.max(
        0,
        Math.min(1, stroke.opacity ?? 1)
      );

      paintContext.globalCompositeOperation =
        stroke.eraser ? "destination-out" : "source-over";

      if (stroke.type === "fill") {
        drawFillPaint(paintContext, stroke);
      } else {
        drawTaperedPaintStroke(paintContext, stroke);
      }

      paintContext.restore();
    }

    // 元画像の透明部分には塗らない
    paintContext.save();
    paintContext.globalCompositeOperation = "destination-in";
    paintContext.drawImage(part.image, 0, 0, layer.width, layer.height);
    paintContext.restore();

    // マスクを塗装レイヤーにも適用
    if (part.maskStrokes?.length) {
      applyLocalMaskStrokesToPaintLayer(
        state,
        layer,
        part,
        part.maskStrokes
      );
    }

    const scale = state.zoom || 1;

    const centerX =
      ((part.x || 0) + width / 2) * scale +
      (state.panX || 0);

    const centerY =
      ((part.y || 0) + height / 2) * scale +
      (state.panY || 0);

    context.save();

    context.globalAlpha = Math.max(
      0,
      Math.min(1, part.opacity ?? 1)
    );

    context.translate(centerX, centerY);

    context.rotate(
      ((part.rotation || 0) + (part.physicsRotation || 0)) *
      Math.PI / 180
    );

    context.scale(part.scaleX ?? 1, part.scaleY ?? 1);

    // ペイントにも同じ色調補正を適用
    context.filter = getColorAdjustmentFilter(part);

    context.drawImage(
      layer,
      -width * scale / 2,
      -height * scale / 2,
      width * scale,
      height * scale
    );

    context.filter = "none";
    context.restore();
  }

  if (state.paintLayerCache) {
    const activeIds = new Set(
      (state.parts || []).map(part => part.id)
    );

    for (const partId of state.paintLayerCache.keys()) {
      if (!activeIds.has(partId)) {
        state.paintLayerCache.delete(partId);
      }
    }
  }
}

// ========================================
// ペイント用ローカルマスク
// ========================================

function applyLocalMaskStrokesToPaintLayer(
  state,
  targetCanvas,
  part,
  strokes
) {
  if (!strokes?.length) return;

  if (!state.localMaskCanvasCache) {
    state.localMaskCanvasCache = new Map();
  }

  let maskCanvas = state.localMaskCanvasCache.get(part.id);

  if (!maskCanvas) {
    maskCanvas = document.createElement("canvas");
    state.localMaskCanvasCache.set(part.id, maskCanvas);
  }

  if (
    maskCanvas.width !== targetCanvas.width ||
    maskCanvas.height !== targetCanvas.height
  ) {
    maskCanvas.width = targetCanvas.width;
    maskCanvas.height = targetCanvas.height;
  }

  const ctx = maskCanvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);

  for (const stroke of strokes) {
    const points = stroke.points || [];
    if (!points.length) continue;

    ctx.save();

    ctx.globalCompositeOperation =
      stroke.mode === "reveal"
        ? "source-over"
        : "destination-out";

    ctx.strokeStyle = "#ffffff";
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = Math.max(1, stroke.size || 1);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(
        points[0].x,
        points[0].y,
        ctx.lineWidth / 2,
        0,
        Math.PI * 2
      );
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);

      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }

      ctx.stroke();
    }

    ctx.restore();
  }

  const targetContext = targetCanvas.getContext("2d");

  targetContext.save();
  targetContext.globalCompositeOperation = "destination-in";
  targetContext.drawImage(maskCanvas, 0, 0);
  targetContext.restore();
}

// ========================================
// メッシュ点の表示
// ========================================

function drawMeshes(state, context) {
  if (!state.meshes) return;
  if (!shouldShowMeshPoints(state)) return;

  context.save();

  for (const mesh of state.meshes) {
    if (mesh.visible === false) continue;

    const part = state.parts.find(
      item => item.id === mesh.partId
    );

    if (!part || !part.visible || !part.image) continue;
    if (state.selectedPartId && part.id !== state.selectedPartId) continue;
    if (!state.selectedPartId) continue;
    if (getWarpDeformer(state, part.id)) continue;

    const vertices = mesh.vertices || [];
    const triangles = mesh.triangles || [];

    context.strokeStyle = "rgba(68,229,255,0.35)";
    context.lineWidth = 1;
    context.beginPath();

    for (const triangle of triangles) {
      const indices = triangle.vertices;
      if (!indices || indices.length !== 3) continue;

      const a = vertices[indices[0]];
      const b = vertices[indices[1]];
      const c = vertices[indices[2]];

      if (!a || !b || !c) continue;

      const pa = partPointToScreen(state, part, a.x, a.y);
      const pb = partPointToScreen(state, part, b.x, b.y);
      const pc = partPointToScreen(state, part, c.x, c.y);

      context.moveTo(pa.x, pa.y);
      context.lineTo(pb.x, pb.y);
      context.lineTo(pc.x, pc.y);
      context.closePath();
    }

    context.stroke();

    for (const vertex of vertices) {
      const point = partPointToScreen(
        state,
        part,
        vertex.x,
        vertex.y
      );

      context.beginPath();
      context.arc(point.x, point.y, 2.2, 0, Math.PI * 2);
      context.fillStyle = "rgba(255,255,255,0.85)";
      context.fill();
      context.strokeStyle = "rgba(139,92,246,0.8)";
      context.lineWidth = 1;
      context.stroke();
    }
  }

  context.restore();
}

// ========================================
// 選択表示
// ========================================

function drawSelection(state, context) {
  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) return;

  const { width, height } = getPartSize(part);

  const points = [
    partPointToScreen(state, part, 0, 0),
    partPointToScreen(state, part, width, 0),
    partPointToScreen(state, part, width, height),
    partPointToScreen(state, part, 0, height)
  ];

  context.save();
  context.strokeStyle = "#a78bfa";
  context.lineWidth = 2;
  context.setLineDash([6, 4]);
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);

  for (let i = 1; i < points.length; i++) {
    context.lineTo(points[i].x, points[i].y);
  }

  context.closePath();
  context.stroke();

  const label = part.name || "";

  if (label) {
    context.font = "12px sans-serif";

    const w = context.measureText(label).width + 12;
    const lx = Math.max(2, points[0].x);
    const ly = Math.max(2, points[0].y - 22);

    context.fillStyle = "rgba(88, 60, 180, 0.85)";
    context.beginPath();
    context.roundRect(lx, ly, w, 18, 9);
    context.fill();

    context.fillStyle = "#ffffff";
    context.fillText(label, lx + 6, ly + 13);
  }

  context.restore();
}

// ========================================
// リサイズハンドル
// ========================================

function drawResizeHandles(state, context) {
  const part = state.parts.find(
    item => item.id === state.selectedPartId
  );

  if (!part || !part.image) return;

  const { width, height } = getPartSize(part);
  const handleSize = 12;

  const points = [
    partPointToScreen(state, part, 0, 0),
    partPointToScreen(state, part, width, 0),
    partPointToScreen(state, part, 0, height),
    partPointToScreen(state, part, width, height)
  ];

  context.save();
  context.fillStyle = "#ffffff";
  context.strokeStyle = "#8b5cf6";
  context.lineWidth = 2;

  for (const point of points) {
    context.beginPath();
    context.rect(
      point.x - handleSize / 2,
      point.y - handleSize / 2,
      handleSize,
      handleSize
    );

    context.fill();
    context.stroke();
  }

  context.restore();
}

// ========================================
// 変形コントローラー表示
// ========================================

function drawDeformers(state, context) {
  if (!shouldShowMeshPoints(state)) return;

  const deformers = state.deformers || [];
  const selectedId =
    state.deformerManager?.selectedDeformerId;

  for (const deformer of deformers) {
    if (deformer.visible === false || !deformer.warp) continue;
    if (deformer.id !== selectedId) continue;

    const part = state.parts.find(
      item => item.id === deformer.partId
    );

    if (!part || !part.visible) continue;

    const warp = deformer.warp;
    const columns = warp.columns;
    const rows = warp.rows;

    if (!columns || !rows) continue;

    const offsetX =
      (deformer.x || 0) - (part.x || 0);

    const offsetY =
      (deformer.y || 0) - (part.y || 0);

    const toScreen = vertex =>
      partPointToScreen(
        state,
        part,
        offsetX + vertex.x,
        offsetY + vertex.y
      );

    context.save();
    context.strokeStyle = "#ffb347";
    context.lineWidth = 2;

    for (let row = 0; row <= rows; row++) {
      context.beginPath();

      for (let column = 0; column <= columns; column++) {
        const index = row * (columns + 1) + column;
        const vertex = warp.vertices[index];

        if (!vertex) continue;

        const point = toScreen(vertex);

        if (column === 0) {
          context.moveTo(point.x, point.y);
        } else {
          context.lineTo(point.x, point.y);
        }
      }

      context.stroke();
    }

    for (let column = 0; column <= columns; column++) {
      context.beginPath();

      for (let row = 0; row <= rows; row++) {
        const index = row * (columns + 1) + column;
        const vertex = warp.vertices[index];

        if (!vertex) continue;

        const point = toScreen(vertex);

        if (row === 0) {
          context.moveTo(point.x, point.y);
        } else {
          context.lineTo(point.x, point.y);
        }
      }

      context.stroke();
    }

    for (const vertex of warp.vertices) {
      const point = toScreen(vertex);

      context.beginPath();
      context.arc(point.x, point.y, 4, 0, Math.PI * 2);

      context.fillStyle = vertex.locked
        ? "rgba(136,136,136,0.85)"
        : "rgba(255,255,255,0.9)";

      context.fill();
      context.strokeStyle = "#ff8c42";
      context.lineWidth = 2;
      context.stroke();
    }

    context.restore();
  }
}

// ========================================
// ブラシカーソル
// ========================================

function drawBrushCursor(state, context) {
  const cursor = state.brushCursor;

  if (!cursor || !cursor.visible) return;
  if (state.activeTool !== "brush") return;

  const manager = state.paintManager;
  if (!manager) return;

  const zoom = state.zoom || 1;

  const radius = Math.max(
    2,
    (manager.size || 1) * zoom / 2
  );

  const eraser = !!manager.eraser;

  context.save();

  context.beginPath();
  context.arc(
    cursor.x,
    cursor.y,
    radius,
    0,
    Math.PI * 2
  );

  context.fillStyle = eraser
    ? "rgba(255, 180, 60, 0.12)"
    : "rgba(255, 255, 255, 0.10)";

  context.fill();

  context.strokeStyle = eraser
    ? "#ffb347"
    : "#ffffff";

  context.lineWidth = 1.5;
  context.setLineDash(eraser ? [4, 3] : []);
  context.stroke();

  context.beginPath();
  context.arc(cursor.x, cursor.y, 2, 0, Math.PI * 2);

  context.fillStyle = eraser
    ? "#ffb347"
    : "#ff6699";

  context.fill();
  context.restore();
}
