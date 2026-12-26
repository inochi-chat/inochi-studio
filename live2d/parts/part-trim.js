// パーツ画像の透明余白トリム
// 分けたパーツが元画像サイズのまま（巨大な透明部分付き）になるのを防ぐ。
// 切り取った分だけ x/y をずらすので、見た目の位置は変わらない。

export function alphaBounds(data, width, height, threshold = 8) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = 2;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export function adjustGeometryForTrim(part, frac) {
  const w = part.width || 0, h = part.height || 0;
  const sx = part.scaleX ?? 1, sy = part.scaleY ?? 1;
  const angle = ((part.rotation ?? 0) + (part.physicsRotation ?? 0)) * Math.PI / 180;
  const dx = (frac.x + frac.w / 2 - 0.5) * w * sx;
  const dy = (frac.y + frac.h / 2 - 0.5) * h * sy;
  const rx = dx * Math.cos(angle) - dy * Math.sin(angle);
  const ry = dx * Math.sin(angle) + dy * Math.cos(angle);
  const newW = w * frac.w, newH = h * frac.h;
  const out = {
    x: (part.x || 0) + w / 2 + rx - newW / 2,
    y: (part.y || 0) + h / 2 + ry - newH / 2,
    width: newW, height: newH
  };
  for (const [kx, ky] of [["anchorX","anchorY"],["pivotX","pivotY"]]) {
    if (typeof part[kx] === "number") out[kx] = (part[kx] - frac.x) / frac.w;
    if (typeof part[ky] === "number") out[ky] = (part[ky] - frac.y) / frac.h;
  }
  return out;
}

function imageSize(image) {
  return { w: image?.naturalWidth || image?.width || 0,
           h: image?.naturalHeight || image?.height || 0 };
}

// 画像を余白トリムした canvas にする。余白がほぼ無ければ null。
export function trimImage(image, { maxSide = 0 } = {}) {
  const { w, h } = imageSize(image);
  if (!w || !h || typeof document === "undefined") return null;
  try {
    const src = document.createElement("canvas");
    src.width = w; src.height = h;
    const sctx = src.getContext("2d", { willReadFrequently: true });
    if (!sctx) return null;
    sctx.drawImage(image, 0, 0);
    const bounds = alphaBounds(sctx.getImageData(0, 0, w, h).data, w, h);
    if (!bounds) return null;
    const frac = { x: bounds.x / w, y: bounds.y / h,
                   w: bounds.w / w, h: bounds.h / h };
    const needsTrim = frac.w * frac.h < 0.98;
    const scale = maxSide ? Math.min(1, maxSide / Math.max(bounds.w, bounds.h)) : 1;
    if (!needsTrim && scale >= 1) return null;
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(bounds.w * scale));
    out.height = Math.max(1, Math.round(bounds.h * scale));
    const octx = out.getContext("2d");
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(src, bounds.x, bounds.y, bounds.w, bounds.h,
      0, 0, out.width, out.height);
    return { canvas: out, frac, bounds,
      beforePixels: w * h, afterPixels: out.width * out.height };
  } catch { return null; }
}

function remapLinked(state, part, oldW, oldH, frac, moveX, moveY) {
  for (const mesh of state?.meshes || []) {
    if (mesh.partId !== part.id) continue;
    for (const v of mesh.vertices || []) {
      if (typeof v.x === "number") v.x -= frac.x * oldW;
      if (typeof v.y === "number") v.y -= frac.y * oldH;
      if (typeof v.originalX === "number") v.originalX -= frac.x * oldW;
      if (typeof v.originalY === "number") v.originalY -= frac.y * oldH;
      if (typeof v.u === "number") v.u = (v.u - frac.x) / frac.w;
      if (typeof v.v === "number") v.v = (v.v - frac.y) / frac.h;
    }
  }
  for (const d of state?.deformers || []) {
    if (d.partId !== part.id) continue;
    d.x = (d.x || 0) + moveX; d.y = (d.y || 0) + moveY;
    if (d.width) d.width *= frac.w;
    if (d.height) d.height *= frac.h;
    if (d.warp) {
      if (d.warp.width) d.warp.width *= frac.w;
      if (d.warp.height) d.warp.height *= frac.h;
      for (const v of d.warp.vertices || []) {
        if (typeof v.x === "number") v.x -= frac.x * oldW;
        if (typeof v.y === "number") v.y -= frac.y * oldH;
        if (typeof v.originalX === "number") v.originalX -= frac.x * oldW;
        if (typeof v.originalY === "number") v.originalY -= frac.y * oldH;
      }
    }
  }
  for (const strokes of [part.paintStrokes, part.maskStrokes]) {
    for (const stroke of strokes || []) {
      for (const p of stroke.points || []) {
        if (typeof p.x === "number") p.x -= frac.x * oldW;
        if (typeof p.y === "number") p.y -= frac.y * oldH;
      }
    }
  }
}

// 既存パーツ1つをトリム。位置はそのまま。戻り値 stats or null
export async function trimPart(state, part, { maxSide = 0, webp = false } = {}) {
  if (!part?.image) return null;
  // ?v=8000: 🔒固定中は画像も位置も変えない
  if (part.locked) return null;
  const result = trimImage(part.image, { maxSide });
  if (!result) return null;
  const oldW = part.width || imageSize(part.image).w;
  const oldH = part.height || imageSize(part.image).h;
  const oldX = part.x || 0, oldY = part.y || 0;
  let image = result.canvas;
  if (webp) {
    const url = result.canvas.toDataURL("image/webp", 0.9);
    if (url.startsWith("data:image/webp")) {
      image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      }).catch(() => result.canvas);
    }
  }
  part.image = image;
  Object.assign(part, adjustGeometryForTrim(
    { ...part, width: oldW, height: oldH }, result.frac));
  remapLinked(state, part, oldW, oldH, result.frac,
    (part.x || 0) - oldX, (part.y || 0) - oldY);
  return result;
}

export async function trimAllParts(state, options = {}) {
  let trimmed = 0, before = 0, after = 0, skippedLocked = 0;
  for (const part of state.parts || []) {
    if (!part.image || String(part.name || "").startsWith("region:")) continue;
    // ?v=8000: 🔒固定中は一括トリムの対象から外す
    if (part.locked) { skippedLocked++; continue; }
    const stats = await trimPart(state, part, options);
    if (stats) {
      trimmed++;
      before += stats.beforePixels;
      after += stats.afterPixels;
    }
  }
  return { trimmed, before, after, skippedLocked,
    reduction: before ? Math.round((1 - after / before) * 100) : 0 };
}
