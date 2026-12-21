
// ========================================
// 描画共通ユーティリティ
// ========================================

// メッシュ点の表示設定
export function shouldShowMeshPoints(state) {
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

export function getWarpDeformer(state, partId) {
  return (state.deformers || []).find(
    deformer =>
      deformer.partId === partId &&
      deformer.visible !== false &&
      deformer.warp &&
      Array.isArray(deformer.warp.vertices)
  ) || null;
}
