// =========================
// 自動選択・スポイト：色計算（純粋ロジック）
// select-tools.js から分割。DOMには触れない。
// =========================

// ---------- 色の距離（redmean近似。人の目に近い） ----------
export function colorDistance(r1, g1, b1, r2, g2, b2) {
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt(
    (2 + rm / 256) * dr * dr + 4 * dg * dg
    + (2 + (255 - rm) / 256) * db * db);
}

// ---------- 自動選択 ----------
// tolerance: 0〜100。contiguous: true=つながった範囲だけ /
// false=全体から同じ色。戻り値 Uint8Array(0 or 255)
export function wandSelect(data, width, height, sx, sy,
  tolerance = 24, contiguous = true) {
  const selection = new Uint8Array(width * height);
  sx = Math.max(0, Math.min(width - 1, Math.round(sx)));
  sy = Math.max(0, Math.min(height - 1, Math.round(sy)));
  const seed = (sy * width + sx) * 4;
  const sr = data[seed], sg = data[seed + 1], sb = data[seed + 2];
  const sa = data[seed + 3];
  const threshold = tolerance * 4.4; // 100で最大距離くらい
  const matches = p => {
    const i = p * 4;
    if (sa < 16) return data[i + 3] < 16; // 透明を選んだら透明だけ
    if (data[i + 3] < 16) return false;
    return colorDistance(data[i], data[i + 1], data[i + 2],
      sr, sg, sb) <= threshold;
  };
  if (!contiguous) {
    for (let p = 0; p < width * height; p++) {
      if (matches(p)) selection[p] = 255;
    }
    return selection;
  }
  const stack = [sy * width + sx];
  selection[sy * width + sx] = 255;
  while (stack.length) {
    const p = stack.pop();
    const x = p % width, y = (p / width) | 0;
    const neighbors = [];
    if (x > 0) neighbors.push(p - 1);
    if (x < width - 1) neighbors.push(p + 1);
    if (y > 0) neighbors.push(p - width);
    if (y < height - 1) neighbors.push(p + width);
    for (const n of neighbors) {
      if (!selection[n] && matches(n)) {
        selection[n] = 255;
        stack.push(n);
      }
    }
  }
  return selection;
}

// ---------- スポイト ----------
export function pickColor(data, width, height, x, y) {
  x = Math.max(0, Math.min(width - 1, Math.round(x)));
  y = Math.max(0, Math.min(height - 1, Math.round(y)));
  const i = (y * width + x) * 4;
  const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
  const hex = "#" + [r, g, b]
    .map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  return { r, g, b, a, hex };
}

// 選択を広げる/狭める（px回だけ膨張・収縮）
export function growShrink(selection, width, height, px) {
  let current = selection;
  const steps = Math.abs(px);
  for (let s = 0; s < steps; s++) {
    const next = new Uint8Array(current);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const near = [
          x > 0 ? current[p - 1] : 0,
          x < width - 1 ? current[p + 1] : 0,
          y > 0 ? current[p - width] : 0,
          y < height - 1 ? current[p + width] : 0
        ];
        if (px > 0 && near.some(v => v > 0)) next[p] = 255;
        if (px < 0 && near.some(v => v === 0)) next[p] = 0;
      }
    }
    current = next;
  }
  return current;
}

// 選択の縁をぼかす（ボックスブラー radius px）
export function featherSelection(selection, width, height, radius) {
  if (radius <= 0) return selection;
  let src = Float32Array.from(selection);
  for (let pass = 0; pass < 2; pass++) {
    const dst = new Float32Array(src.length);
    const horizontal = pass === 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0, count = 0;
        for (let k = -radius; k <= radius; k++) {
          const nx = horizontal ? x + k : x;
          const ny = horizontal ? y : y + k;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          sum += src[ny * width + nx];
          count++;
        }
        dst[y * width + x] = sum / count;
      }
    }
    src = dst;
  }
  const out = new Uint8Array(selection.length);
  for (let p = 0; p < out.length; p++) out[p] = Math.round(src[p]);
  return out;
}

// 指定色に近い所を透明化（背景消しの仕上げ用）。縁は距離でなめらかに
export function transparentizeColor(data, width, height,
  color, tolerance = 24) {
  const threshold = tolerance * 4.4;
  const soft = Math.max(8, threshold * 0.35);
  let changed = 0;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    if (data[i + 3] === 0) continue;
    const dist = colorDistance(data[i], data[i + 1], data[i + 2],
      color.r, color.g, color.b);
    if (dist <= threshold) {
      data[i + 3] = 0;
      changed++;
    } else if (dist <= threshold + soft) {
      const keep = (dist - threshold) / soft;
      data[i + 3] = Math.round(data[i + 3] * keep);
      changed++;
    }
  }
  return changed;
}

