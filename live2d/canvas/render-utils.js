
// ========================================
// 描画共通ユーティリティ
// ========================================

// メッシュ点の表示設定
export function shouldShowMeshPoints(state) {
  const mode = state.meshPointsMode || "auto";

  if (mode === "always") return true;
  if (mode === "never") return false;

  // B-1: meshツールではシアンのメッシュだけ、deformではオレンジだけ。
  // 両方出すと「見えるのに掴めない」点ができる。
  return state.activeTool === "mesh";
}

// ========================================
// 色調補正
// ========================================

export function getColorAdjustmentFilter(part) {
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

export function getAdjustedPartImage(state, part) {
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
// パーツサイズ・座標
// ========================================

export function getPartSize(part) {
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

export function partPointToScreen(state, part, localX, localY) {
  const scale = state.zoom || 1;
  const { width, height } = getPartSize(part);

  // anchor = 拡縮の中心 (口=上唇, 目=下まぶた), pivot = 回転の中心 (頭=首)
  const anchorX = width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const anchorY = height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pivotX = width * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pivotY = height * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));

  let dx = anchorX - pivotX + (localX - anchorX) * (part.scaleX ?? 1);
  let dy = anchorY - pivotY + (localY - anchorY) * (part.scaleY ?? 1);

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
      ((part.x || 0) + (part.physicsOffsetX || 0) + pivotX + rotatedX) *
      scale +
      (state.panX || 0),

    y:
      ((part.y || 0) + (part.physicsOffsetY || 0) + pivotY + rotatedY) *
      scale +
      (state.panY || 0)
  };
}

export function getWarpDeformer(state, partId) {
  return (state.deformers || []).find(
    deformer =>
      deformer.partId === partId &&
      deformer.visible !== false &&
      deformer.warp &&
      Array.isArray(deformer.warp.vertices)
  ) || null;
}
