
// live2d/canvas/paint-renderer.js

import {
  getPartSize,
  getColorAdjustmentFilter
} from "./render-utils.js?v=10100";

// ========================================
// ペイントレイヤー
// ========================================

const VALID_BLEND_MODES = new Set([
  "source-over",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "lighter"
]);

function getPaintLayer(state, part, layerId, width, height) {
  if (!state.paintLayerCache) {
    state.paintLayerCache = new Map();
  }

  const cacheKey = `${part.id}:${layerId}`;
  let layer = state.paintLayerCache.get(cacheKey);

  if (!layer) {
    layer = document.createElement("canvas");
    state.paintLayerCache.set(cacheKey, layer);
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

// ========================================
// ブラシ描画
// ========================================

function drawTaperedPaintStroke(context, stroke) {
  const points = stroke.points || [];
  if (!points.length) return;

  const size = Math.max(1, stroke.size || 1);
  const taper = Math.max(0, Math.min(1, stroke.taper ?? 0));

  const brushShape =
    stroke.brushShape === "square" ? "square" : "round";

  const pressureSensitivity = Math.max(
    0,
    Math.min(1, stroke.pressureSensitivity ?? 1)
  );

  context.strokeStyle = stroke.color || "#ff6699";
  context.fillStyle = stroke.color || "#ff6699";

  context.lineCap =
    brushShape === "square" ? "square" : "round";

  context.lineJoin =
    brushShape === "square" ? "bevel" : "round";

  function pressureFactor(point) {
    const rawPressure = Math.max(
      0.1,
      Math.min(1, point.pressure ?? 1)
    );

    const pressure =
      1 + (rawPressure - 1) * pressureSensitivity;

    return 0.15 + pressure * 0.85;
  }

  function drawSinglePoint(point) {
    const diameter = Math.max(
      1,
      size * pressureFactor(point)
    );

    if (brushShape === "square") {
      context.fillRect(
        point.x - diameter / 2,
        point.y - diameter / 2,
        diameter,
        diameter
      );
    } else {
      context.beginPath();

      context.arc(
        point.x,
        point.y,
        diameter / 2,
        0,
        Math.PI * 2
      );

      context.fill();
    }
  }

  if (points.length === 1) {
    drawSinglePoint(points[0]);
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
    drawSinglePoint(points[0]);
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

    context.lineWidth = Math.max(
      1,
      size * taperFactor * pressure
    );

    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();

    traveled += distance;
  }
}

// ========================================
// 対称ペイント描画
// ========================================

function drawSymmetricPaintStroke(
  context,
  stroke,
  width,
  height
) {
  const symmetry = stroke.symmetry;

  if (!symmetry) {
    drawTaperedPaintStroke(context, stroke);
    return;
  }

  const horizontal = !!symmetry.horizontal;
  const vertical = !!symmetry.vertical;

  const centerX = symmetry.centerX ?? width / 2;
  const centerY = symmetry.centerY ?? height / 2;

  const variants = [{ x: 1, y: 1 }];

  if (horizontal) {
    variants.push({ x: -1, y: 1 });
  }

  if (vertical) {
    variants.push({ x: 1, y: -1 });
  }

  if (horizontal && vertical) {
    variants.push({ x: -1, y: -1 });
  }

  for (const variant of variants) {
    context.save();

    context.translate(
      variant.x === -1 ? centerX * 2 : 0,
      variant.y === -1 ? centerY * 2 : 0
    );

    context.scale(variant.x, variant.y);

    drawTaperedPaintStroke(context, stroke);

    context.restore();
  }
}

// ========================================
// 塗りつぶし描画
// ========================================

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

  let maskCanvas =
    state.localMaskCanvasCache.get(part.id);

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

  ctx.clearRect(
    0,
    0,
    maskCanvas.width,
    maskCanvas.height
  );

  ctx.fillStyle = "#ffffff";

  ctx.fillRect(
    0,
    0,
    maskCanvas.width,
    maskCanvas.height
  );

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

  targetContext.globalCompositeOperation =
    "destination-in";

  targetContext.drawImage(maskCanvas, 0, 0);

  targetContext.restore();
}

// ========================================
// レイヤーの元描画を作成
// ========================================

function renderRawPaintLayer(
  state,
  part,
  paintLayer,
  width,
  height
) {
  const strokes = part.paintStrokes || [];

  const layer = getPaintLayer(
    state,
    part,
    paintLayer.id,
    width,
    height
  );

  const paintContext = layer.getContext("2d");

  if (!paintContext) return layer;

  paintContext.imageSmoothingEnabled = true;
  paintContext.imageSmoothingQuality = "high";

  paintContext.clearRect(
    0,
    0,
    layer.width,
    layer.height
  );

  const layerStrokes = strokes.filter(stroke =>
    (stroke.layerId || state.paintLayers?.[0]?.id) ===
    paintLayer.id
  );

  for (const stroke of layerStrokes) {
    paintContext.save();

    paintContext.globalAlpha = Math.max(
      0,
      Math.min(1, stroke.opacity ?? 1)
    );

    paintContext.globalCompositeOperation =
      stroke.eraser
        ? "destination-out"
        : "source-over";

    if (stroke.type === "fill") {
      drawFillPaint(paintContext, stroke);
    } else {
      drawSymmetricPaintStroke(
        paintContext,
        stroke,
        width,
        height
      );
    }

    paintContext.restore();
  }

  // 元画像の透明部分には塗らない
  paintContext.save();

  paintContext.globalCompositeOperation =
    "destination-in";

  paintContext.drawImage(
    part.image,
    0,
    0,
    layer.width,
    layer.height
  );

  paintContext.restore();

  // 既存のパーツ単位マスク
  if (part.maskStrokes?.length) {
    applyLocalMaskStrokesToPaintLayer(
      state,
      layer,
      part,
      part.maskStrokes
    );
  }

  return layer;
}

// ========================================
// レイヤー効果用キャンバス
// ========================================

function createEffectCanvas(sourceCanvas) {
  const canvas = document.createElement("canvas");

  canvas.width = sourceCanvas.width;
  canvas.height = sourceCanvas.height;

  const context = canvas.getContext("2d");

  if (context) {
    context.drawImage(sourceCanvas, 0, 0);
  }

  return canvas;
}

// ========================================
// クリッピング・マスク適用
// ========================================

function applyLayerEffects(
  targetCanvas,
  paintLayer,
  layerIndex,
  paintLayers,
  rawLayerCanvases
) {
  const targetContext = targetCanvas.getContext("2d");

  if (!targetContext) return;

  // 下のレイヤーにクリッピング
  if (paintLayer.clipToBelow === true) {
    const belowLayer = paintLayers[layerIndex + 1];

    if (belowLayer) {
      const belowCanvas = rawLayerCanvases.get(
        belowLayer.id
      );

      if (belowCanvas) {
        targetContext.save();

        targetContext.globalCompositeOperation =
          "destination-in";

        targetContext.drawImage(
          belowCanvas,
          0,
          0
        );

        targetContext.restore();
      }
    }
  }

  // 指定レイヤーをマスク元として使用
  if (paintLayer.maskLayerId) {
    const maskCanvas = rawLayerCanvases.get(
      paintLayer.maskLayerId
    );

    if (maskCanvas) {
      targetContext.save();

      targetContext.globalCompositeOperation =
        paintLayer.maskInverted === true
          ? "destination-out"
          : "destination-in";

      targetContext.drawImage(
        maskCanvas,
        0,
        0
      );

      targetContext.restore();
    }
  }
}

// ========================================
// ペイント描画
// ========================================

export function drawPaintStrokes(state, context, onlyPartId = null) {
  const paintLayers =
    Array.isArray(state.paintLayers) &&
    state.paintLayers.length
      ? state.paintLayers
      : [{
          id: "paint_layer_1",
          name: "レイヤー 1",
          visible: true,
          opacity: 1,
          blendMode: "source-over",
          clipToBelow: false,
          maskLayerId: null,
          maskInverted: false
        }];

  for (const part of state.parts || []) {
    if (onlyPartId && part.id !== onlyPartId) continue;
    if (!part.visible || !part.image) continue;
    const grp = part.groupId && (state.partGroups || []).find(g => g.id === part.groupId);
    if (grp && grp.visible === false) continue;

    const strokes = part.paintStrokes || [];

    if (!strokes.length) continue;

    const { width, height } = getPartSize(part);

    if (!width || !height) continue;

    // 全レイヤーの元描画を先に作る
    // 非表示レイヤーもマスク元として利用できる
    const rawLayerCanvases = new Map();

    for (const paintLayer of paintLayers) {
      const rawCanvas = renderRawPaintLayer(
        state,
        part,
        paintLayer,
        width,
        height
      );

      rawLayerCanvases.set(
        paintLayer.id,
        rawCanvas
      );
    }

    // 配列の先頭が最前面
    // 下のレイヤーから順番に合成する
    for (
      let index = paintLayers.length - 1;
      index >= 0;
      index--
    ) {
      const paintLayer = paintLayers[index];

      if (paintLayer.visible === false) continue;

      const rawCanvas = rawLayerCanvases.get(
        paintLayer.id
      );

      if (!rawCanvas) continue;

      // 元描画を壊さないように複製してから効果を適用
      const effectCanvas = createEffectCanvas(rawCanvas);

      applyLayerEffects(
        effectCanvas,
        paintLayer,
        index,
        paintLayers,
        rawLayerCanvases
      );

      const scale = state.zoom || 1;

      const anchorX = width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
      const anchorY = height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
      const pivotX = width * (Number.isFinite(part.pivotX) ? part.pivotX : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
      const pivotY = height * (Number.isFinite(part.pivotY) ? part.pivotY : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
      const centerX =
        ((part.x || 0) + (part.physicsOffsetX || 0) + pivotX) * scale +
        (state.panX || 0);
      const centerY =
        ((part.y || 0) + (part.physicsOffsetY || 0) + pivotY) * scale +
        (state.panY || 0);

      context.save();

      context.globalAlpha =
        Math.max(0, Math.min(1, part.opacity ?? 1)) *
        Math.max(
          0,
          Math.min(1, paintLayer.opacity ?? 1)
        );

      const blendMode = VALID_BLEND_MODES.has(
        paintLayer.blendMode
      )
        ? paintLayer.blendMode
        : "source-over";

      context.globalCompositeOperation = blendMode;

      context.translate(centerX, centerY);

      context.rotate(
        ((part.rotation || 0) +
          (part.physicsRotation || 0)) *
        Math.PI / 180
      );

      context.scale(scale, scale);
      context.translate(anchorX - pivotX, anchorY - pivotY);
      context.scale(part.scaleX ?? 1, part.scaleY ?? 1);
      context.filter = getColorAdjustmentFilter(part);
      context.drawImage(effectCanvas, -anchorX, -anchorY, width, height);

      context.filter = "none";
      context.restore();
    }
  }

  // 削除されたパーツのキャッシュを整理
  if (state.paintLayerCache) {
    const activePrefixes = (state.parts || []).map(
      part => `${part.id}:`
    );

    for (const cacheKey of state.paintLayerCache.keys()) {
      if (
        !activePrefixes.some(prefix =>
          cacheKey.startsWith(prefix)
        )
      ) {
        state.paintLayerCache.delete(cacheKey);
      }
    }
  }
}
