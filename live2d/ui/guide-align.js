// =========================
// ガイド自動位置合わせ (?v=7600)
// 元画像 (1枚絵) の画素を解析して、範囲ガイド (region:*) と
// 表情差分 (expression:*) を実際の顔パーツ位置へ寄せる。
// 肌色の塊 → 顔の範囲、その中の暗い/鮮やかな成分の左右ペア → 目、
// 顔下部の小さく横長の線 → 口、顔の上の暗い塊 → 髪、
// 顔の左右端 → 耳。検出に自信が無いときは何も動かさない。
// 既存パーツの削除・上書きはしない。移動は履歴に記録してUndo可能。
// =========================

import { recordHistory } from "../core/history-manager.js";

function components(mask, w, h) {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let count = 0, minX = w, maxX = 0, minY = h, maxY = 0;
    let sumX = 0, sumY = 0;
    while (stack.length) {
      const idx = stack.pop();
      const px = idx % w, py = (idx / w) | 0;
      count++; sumX += px; sumY += py;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      const nb = [idx - 1, idx + 1, idx - w, idx + w];
      for (const n of nb) {
        if (n < 0 || n >= w * h || seen[n] || !mask[n]) continue;
        if (Math.abs((n % w) - px) > 1) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    out.push({
      count, x: minX, y: minY,
      w: maxX - minX + 1, h: maxY - minY + 1,
      cx: sumX / count, cy: sumY / count
    });
  }
  return out;
}

// 純粋関数: 画素から顔・目・口・髪の位置を推定する (?v=7500)。
// 実画像で読み取れなかったため、多段・寛容判定にした:
//  肌は淡い/ピンク/影の肌も拾い、最大の肌らしい塊を顔にする。
//  肌が拾えなければ背景色との差から前景の上部を顔候補にする。
//  目は暗いまつ毛+鮮やかな虹彩の左右ペア、片目だけなら反転推定、
//  それも無ければ左右半分の投影から重心を取る。
//  口は目の下の小さな線を広く探し、無ければ目の配置から推定する
//  (横向き顔では口が両目中央より少し左に来るため左へ寄せる)。
// 戻り値は画像内座標 {face, eyes:[l,r]|null, mouth, hair, confidence}
export function analyzeFacePixels(data, w, h) {
  if (!data || w < 32 || h < 32) return null;
  const skin = new Uint8Array(w * h);
  const dark = new Uint8Array(w * h);
  const vivid = new Uint8Array(w * h);
  const fg = new Uint8Array(w * h);
  // 背景色は四隅の平均 (前景判定用)
  let bgR = 0, bgG = 0, bgB = 0, bgN = 0;
  for (const [cx, cy] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) {
    const i = (cy * w + cx) * 4;
    if (data[i + 3] < 128) continue;
    bgR += data[i]; bgG += data[i + 1]; bgB += data[i + 2]; bgN++;
  }
  if (bgN) { bgR /= bgN; bgG /= bgN; bgB /= bgN; }
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 128) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    // 肌らしい色: 淡い肌・ピンク頬・影の肌まで広く。
    // 赤みが少しでもあり、白背景 (無彩色に近い) とは違うもの。
    if (lum > 95 && r >= g - 6 && g >= b - 22 && r - b > 5
        && sat > 0.03 && sat < 0.62) {
      skin[i] = 1;
    }
    if (lum < 145) dark[i] = 1;
    if (sat > 0.26 && lum < 228) vivid[i] = 1;
    if (!bgN || Math.hypot(r - bgR, g - bgG, b - bgB) > 36) fg[i] = 1;
  }
  // 顔 = 上寄りにある一番大きな肌らしい塊 (厳密な肌色は要求しない)
  const skinParts = components(skin, w, h)
    .filter(c => c.count > w * h * 0.002 && c.w > w * 0.05
      && c.y < h * 0.75)
    .sort((a, b) => (b.count - Math.max(0, b.y - h * 0.35) * w * 0.7)
      - (a.count - Math.max(0, a.y - h * 0.35) * w * 0.7));
  let faceBox = skinParts[0] || null;
  if (!faceBox) {
    // 肌が拾えない絵: 前景の上部中央を顔候補にする
    const fgParts = components(fg, w, h)
      .filter(c => c.count > w * h * 0.01)
      .sort((a, b) => b.count - a.count);
    const body = fgParts[0];
    if (!body) return null;
    faceBox = {
      x: body.x + body.w * 0.18, y: body.y,
      w: body.w * 0.64, h: Math.min(body.h * 0.42, body.w * 0.8),
      cx: body.cx, cy: body.y + body.h * 0.2, count: body.count
    };
  }
  const fx0 = faceBox.x, fx1 = faceBox.x + faceBox.w;
  const fy0 = Math.max(0, faceBox.y - faceBox.h * 0.45);
  const fy1 = Math.min(h, faceBox.y + faceBox.h * 1.08);
  const faceW = faceBox.w, faceH = Math.max(8, fy1 - fy0);
  const faceCx = fx0 + faceW / 2;

  // 目候補: 顔上半分の暗い/鮮やかな成分 (まつ毛・虹彩・瞳)
  const eyeMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (dark[i] || vivid[i]) eyeMask[i] = 1;
  }
  const inEyeBand = c =>
    c.cx > fx0 - faceW * 0.14 && c.cx < fx1 + faceW * 0.14
    && c.cy > fy0 + faceH * 0.06 && c.cy < fy0 + faceH * 0.68
    && c.w > faceW * 0.02 && c.w < faceW * 0.40
    && c.h > faceH * 0.008 && c.h < faceH * 0.36
    && c.count > c.w * c.h * 0.16;
  const eyeCands = components(eyeMask, w, h).filter(inEyeBand);
  let eyes = null, eyeScore = -1, singleEye = false;
  for (let i = 0; i < eyeCands.length; i++) {
    for (let j = 0; j < eyeCands.length; j++) {
      if (i === j) continue;
      const L = eyeCands[i], R = eyeCands[j];
      if (L.cx >= R.cx) continue;
      const gap = R.cx - L.cx;
      if (gap < faceW * 0.14 || gap > faceW * 0.92) continue;
      if (Math.abs(L.cy - R.cy) > faceH * 0.17) continue;
      const sizeRatio = Math.min(L.count, R.count)
        / Math.max(L.count, R.count);
      if (sizeRatio < 0.16) continue;
      const midOff = Math.abs((L.cx + R.cx) / 2 - faceCx);
      const score = (L.count + R.count) * (0.4 + sizeRatio)
        - midOff * faceH * 0.35
        - Math.abs(L.cy - R.cy) * faceW * 0.7;
      if (score > eyeScore) { eyeScore = score; eyes = [L, R]; }
    }
  }
  if (!eyes && eyeCands.length) {
    // 片目だけ拾えた場合: 顔中心で反転して反対側を推定する
    const c = [...eyeCands].sort((a, b) =>
      (b.count - Math.abs(b.cx - faceCx) * 2)
      - (a.count - Math.abs(a.cx - faceCx) * 2))[0];
    if (Math.abs(c.cx - faceCx) > faceW * 0.07) {
      const mirror = { ...c, cx: faceCx * 2 - c.cx,
        x: faceCx * 2 - c.cx - c.w / 2 };
      eyes = c.cx < faceCx ? [c, mirror] : [mirror, c];
      singleEye = true;
    }
  }
  if (!eyes) {
    // 投影フォールバック: 顔上半分の左右それぞれで
    // 暗い/鮮やかな画素の重心を目とみなす
    const halves = [[fx0, faceCx], [faceCx, fx1]].map(([x0, x1]) => {
      let n = 0, sx = 0, sy = 0;
      for (let y = Math.floor(fy0 + faceH * 0.1);
           y < fy0 + faceH * 0.62; y++) {
        for (let x = Math.floor(x0); x < x1; x++) {
          if (x < 0 || x >= w || y < 0 || y >= h) continue;
          if (!eyeMask[y * w + x] || skin[y * w + x]) continue;
          n++; sx += x; sy += y;
        }
      }
      return n > faceW * faceH * 0.0015
        ? { cx: sx / n, cy: sy / n, w: faceW * 0.16,
            h: faceH * 0.09, count: n }
        : null;
    });
    if (halves[0] && halves[1]
        && halves[1].cx - halves[0].cx > faceW * 0.14) {
      eyes = halves;
      singleEye = true;
    }
  }

  // 口: 目の下〜顔下部の、小さく横長の暗い/赤い線を広く探す
  const mouthMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 128) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    if (lum > 215) continue;
    if (lum < 48 && sat < 0.22) continue; // 黒髪
    if (b > r + 16) continue;
    if (skin[i] && lum > 150 && sat < 0.3) continue; // 肌そのもの
    if (lum < 150 || r > g + 10 || sat > 0.32) mouthMask[i] = 1;
  }
  const eyeY = eyes ? (eyes[0].cy + eyes[1].cy) / 2 : fy0 + faceH * 0.4;
  const eyeBottom = eyes
    ? Math.max(eyes[0].cy + (eyes[0].h || 0) / 2,
               eyes[1].cy + (eyes[1].h || 0) / 2)
    : fy0 + faceH * 0.48;
  const eyeMidX = eyes ? (eyes[0].cx + eyes[1].cx) / 2 : faceCx;
  const eyeGap = eyes ? Math.max(8, eyes[1].cx - eyes[0].cx)
    : faceW * 0.42;
  // 横向き顔では口は両目中央より少し左 (実測でガイドが右下にずれていた)
  const expectedMouthX = eyeMidX - faceW * 0.055;
  const expectedMouthY = eyeY + Math.min(
    Math.max(eyeGap * 0.66, faceH * 0.24),
    Math.max(eyeGap * 1.15, faceH * 0.24));
  const mouthCands = components(mouthMask, w, h).filter(c =>
    c.cx > fx0 + faceW * 0.04 && c.cx < fx1 - faceW * 0.04
    && c.cy > Math.max(eyeBottom + faceH * 0.015, eyeY + faceH * 0.17)
    && c.cy < fy1 + faceH * 0.06
    && c.w > faceW * 0.018 && c.w < faceW * 0.50
    && c.h < Math.max(8, c.w * 0.85)
    && c.w / Math.max(1, c.h) >= 1.1
    && c.count > c.w * 0.22);
  let mouth = null, mouthScore = -1, mouthEstimated = false;
  for (const c of mouthCands) {
    const score = c.w * 1.2
      - Math.abs(c.cx - expectedMouthX) * 0.55
      - Math.abs(c.cy - expectedMouthY) * 0.45;
    if (score > mouthScore) { mouthScore = score; mouth = c; }
  }
  if (!mouth && eyes) {
    // 口線が拾えなければ目の配置から推定 (左寄せ・目間隔比例)
    mouth = {
      cx: expectedMouthX,
      cy: Math.min(expectedMouthY, fy1 - faceH * 0.05),
      w: eyeGap * 0.34, h: Math.max(3, faceH * 0.03),
      count: 0
    };
    mouthEstimated = true;
  }

  // 髪: 顔の上〜左右にある大きな暗い塊
  const hairCands = components(dark, w, h).filter(c =>
    c.count > w * h * 0.004
    && c.y < fy0 + faceH * 0.45
    && c.cx > fx0 - faceW * 0.8 && c.cx < fx1 + faceW * 0.8)
    .sort((a, b) => b.count - a.count);
  const hair = hairCands[0] || null;

  const confidence = 0.15
    + (eyes ? (singleEye ? 0.32 : 0.5) : 0)
    + (mouth ? (mouthEstimated ? 0.14 : 0.35) : 0);
  return {
    face: { x: fx0, y: fy0, w: faceW, h: faceH },
    eyes, mouth, hair, confidence,
    singleEye, mouthEstimated
  };
}


// パーツの見た目座標変換 (part-renderer の drawNormalPart と同じ式)。
// part.x/y/width/height は拡縮前座標で、見た目は anchor 中心に
// scaleX/scaleY、pivot 中心に rotation が掛かる。これを無視すると
// 元画像が縮小表示されているモデルで検出位置が大きくずれる。
export function partLocalToVisual(part, lx, ly) {
  const w = part.width || 0, h = part.height || 0;
  const ax = w * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const ay = h * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pvx = w * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pvy = h * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
  const sx = part.scaleX ?? 1, sy = part.scaleY ?? 1;
  const qx = ax - pvx + (lx - ax) * sx;
  const qy = ay - pvy + (ly - ay) * sy;
  const rad = (part.rotation || 0) * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  return {
    x: (part.x || 0) + pvx + qx * cos - qy * sin,
    y: (part.y || 0) + pvy + qx * sin + qy * cos
  };
}
export function partVisualCenter(part) {
  return partLocalToVisual(part, (part.width || 0) / 2,
    (part.height || 0) / 2);
}
export function partVisualSize(part) {
  return {
    w: Math.abs((part.width || 0) * (part.scaleX ?? 1)),
    h: Math.abs((part.height || 0) * (part.scaleY ?? 1))
  };
}

const partName = p => String(p?.name || "").trim();

function baseImagePart(state) {
  const fromParts = (state.parts || [])
    .filter(p => p.image
      && !partName(p).startsWith("region:")
      && !partName(p).startsWith("expression:"))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (fromParts) return fromParts;
  // パーツ化されていない元画像 (state.images) しか無い場合も拾う
  const img = (state.images || [])
    .filter(i => i?.image)
    .sort((a, b) => (b.width || 0) * (b.height || 0)
      - (a.width || 0) * (a.height || 0))[0];
  if (!img) return null;
  return {
    image: img.image,
    x: img.x || 0, y: img.y || 0,
    width: img.width || img.image.naturalWidth || img.image.width || 0,
    height: img.height || img.image.naturalHeight || img.image.height || 0
  };
}

// 新規ガイド用の半透明ピンク切り抜き (プリセットと同じ見た目)
function cropGuideImage(base, rect) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(rect.w));
    canvas.height = Math.max(1, Math.round(rect.h));
    const ctx = canvas.getContext("2d");
    const natW = base.image.naturalWidth || base.image.width || base.width;
    const natH = base.image.naturalHeight || base.image.height || base.height;
    const tl = partLocalToVisual(base, 0, 0);
    const br = partLocalToVisual(base, base.width, base.height);
    const visW = Math.max(1, Math.abs(br.x - tl.x));
    const visH = Math.max(1, Math.abs(br.y - tl.y));
    const u0 = (rect.x - Math.min(tl.x, br.x)) / visW;
    const v0 = (rect.y - Math.min(tl.y, br.y)) / visH;
    ctx.drawImage(base.image,
      u0 * natW, v0 * natH,
      rect.w / visW * natW, rect.h / visH * natH,
      0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(255,95,210,.28)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null;
  }
}


// 表情差分パーツ名 → 対応する検出位置 (region: の suffix)。
// 目は左右を明示したものだけ (expression:smile のような顔全体の
// 差分を口や片目へ寄せてしまわないため)。
export function expressionTargetSuffix(name) {
  const n = String(name || "").trim();
  if (!n.startsWith("expression:")) return null;
  const eye = n.match(/eye([01])(?:$|[-_ ])/);
  if (eye) return `eye${eye[1]}`;
  if (/mouth/.test(n)) return "mouth";
  return null;
}

export function guideAlignResultMessage(result) {
  if (result.reason === "aligned" || result.reason === "created") {
    return (result.created
      ? "ガイドを作って、顔の位置に合わせました。\n"
      : "ガイドと表情差分を顔の位置に合わせました。\n")
      + "ずれている所は移動で微調整できます (Undoで戻せます)。";
  }
  if (result.reason === "already-aligned") {
    return "ガイドと表情差分は既に顔の位置に合っています。";
  }
  if (result.reason === "implausible") {
    return "位置の計算が大きく外れたので、安全のため何も動かしませんでした。";
  }
  if (result.reason === "no-base") {
    return "元になるイラストがありません。先に大きなイラストを読み込んでね。";
  }
  return "顔の位置を読み取れなかったので、何も動かしませんでした。";
}

// 🎯ボタンを host の中へ冪等に置く (?v=7600)。
// 同じ id のボタンが既にあれば作り直さずそれを返すので、
// 初期化が何度走っても重複しない。ガイドの表示ON/OFFや
// プリセットの有無に関係なく常に見える (hidden にしない)。
export function ensureGuideAlignButton(state, host, opts = {}) {
  if (!host || typeof document === "undefined") return null;
  const id = opts.id || "guideAlignButton";
  const existing = document.getElementById?.(id)
    || host.querySelector?.(`#${id}`)
    || host.querySelector?.(`[data-guide-align="${id}"]`);
  if (existing) {
    existing.hidden = false;
    if (existing.style) existing.style.display = "";
    return existing;
  }
  const button = document.createElement("button");
  button.id = id;
  button.type = "button";
  button.dataset.guideAlign = id;
  if (opts.className) button.className = opts.className;
  button.textContent = "🎯 ガイドを顔に合わせる";
  button.hidden = false;
  button.addEventListener("click", () => {
    const result = alignGuidesToFace(state);
    opts.onResult?.(result);
    if (opts.alert !== false && typeof alert === "function") {
      alert(guideAlignResultMessage(result));
    }
  });
  if (opts.prepend && host.firstChild) {
    host.insertBefore(button, host.firstChild);
  } else {
    host.appendChild(button);
  }
  return button;
}

// ガイドと表情差分を検出位置へ寄せる。
// opts.auto=true のときは自信が高く、ずれが大きい場合だけ動かす。
// 戻り値 {moved, confidence, reason}
export function alignGuidesToFace(state, opts = {}) {
  if (!Array.isArray(state.parts)) state.parts = [];
  const parts = state.parts;
  // ガイドの表示ON/OFFや visible に関係なく、名前で拾う。
  // ガイドが無ければ検出位置に新規作成する (プリセット不要)。
  const guides = parts.filter(
    p => partName(p).startsWith("region:"));
  const base = baseImagePart(state);
  if (!base || !base.width || !base.height) {
    return { moved: 0, created: 0, confidence: 0, reason: "no-base" };
  }
  const natW = base.image?.naturalWidth || base.image?.width
    || base.width;
  const natH = base.image?.naturalHeight || base.image?.height
    || base.height;
  const scale = Math.min(1, 512 / Math.max(natW, natH));
  const cw = Math.max(32, Math.round(natW * scale));
  const ch = Math.max(32, Math.round(natH * scale));
  let found = null;
  try {
    if (opts.pixels) {
      found = analyzeFacePixels(opts.pixels.data,
        opts.pixels.w, opts.pixels.h);
    } else {
      if (typeof document === "undefined") {
        return { moved: 0, created: 0, confidence: 0,
          reason: "unreadable" };
      }
      const canvas = document.createElement("canvas");
      canvas.width = cw; canvas.height = ch;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return { moved: 0, created: 0, confidence: 0,
        reason: "no-ctx" };
      ctx.drawImage(base.image, 0, 0, cw, ch);
      const img = ctx.getImageData(0, 0, cw, ch);
      found = analyzeFacePixels(img.data, cw, ch);
    }
  } catch {
    return { moved: 0, created: 0, confidence: 0, reason: "unreadable" };
  }
  if (!found || found.confidence < (opts.auto ? 0.78 : 0.35)) {
    return { moved: 0, confidence: found?.confidence || 0,
      reason: "not-found" };
  }
  // 画像内座標 → 見た目座標。検出座標を 0..1 に正規化し、
  // 元画像パーツの x/y/width/height/scale/anchor/rotation を
  // 通して変換する (縮小表示・オフセット配置でもずれない)。
  const aw = opts.pixels ? opts.pixels.w : cw;
  const ah = opts.pixels ? opts.pixels.h : ch;
  const toVisual = (vx, vy) => partLocalToVisual(base,
    vx / aw * base.width, vy / ah * base.height);
  const baseVis = partVisualSize(base);
  const unitX = baseVis.w / aw;   // 検出1px = 見た目何pxか
  const unitY = baseVis.h / ah;
  const px = (vx, vy) => toVisual(vx, vy).x;
  const py = (vx, vy) => toVisual(vx, vy).y;
  const pw = v => v * unitX;
  const ph = v => v * unitY;
  const faceVisW = pw(found.face.w), faceVisH = ph(found.face.h);
  const faceTL = toVisual(found.face.x, found.face.y);
  const faceBox = {
    x: Math.min(faceTL.x, faceTL.x + faceVisW),
    y: Math.min(faceTL.y, faceTL.y + faceVisH),
    w: Math.abs(faceVisW), h: Math.abs(faceVisH)
  };
  const targets = {};
  if (found.eyes) {
    found.eyes.forEach((eye, i) => {
      const padX = eye.w * 0.35, padY = eye.h * 0.55;
      const c = toVisual(eye.cx, eye.cy);
      targets[`region:eye${i}`] = {
        cx: c.x, cy: c.y,
        w: Math.min(pw(eye.w + padX * 2), faceBox.w * 0.55),
        h: Math.min(ph(eye.h + padY * 2), faceBox.h * 0.4)
      };
    });
  }
  if (found.mouth) {
    const c = toVisual(found.mouth.cx, found.mouth.cy);
    targets["region:mouth"] = {
      cx: c.x, cy: c.y,
      w: Math.min(Math.max(pw(found.mouth.w * 1.7),
        pw(found.face.w * 0.10)), faceBox.w * 0.6),
      h: Math.min(Math.max(ph(found.mouth.h * 2.6),
        ph(found.face.h * 0.045)), faceBox.h * 0.3)
    };
  }
  if (found.hair) {
    const c = toVisual(found.hair.cx, found.hair.cy);
    targets["region:hair"] = {
      cx: c.x, cy: c.y,
      w: Math.min(pw(found.hair.w), baseVis.w),
      h: Math.min(ph(found.hair.h), baseVis.h)
    };
  }
  // 耳: 顔の左右端、目の高さ付近 (近似)
  const faceCx = faceBox.x + faceBox.w / 2;
  const earY = found.eyes
    ? py(0, (found.eyes[0].cy + found.eyes[1].cy) / 2)
    : faceBox.y + faceBox.h * 0.42;
  [0, 1].forEach(i => {
    const side = i === 0 ? -1 : 1;
    targets[`region:ear${i}`] = {
      cx: faceCx + side * faceBox.w * 0.52,
      cy: earY - faceBox.h * 0.10,
      w: faceBox.w * 0.30, h: faceBox.h * 0.34
    };
  });

  // 移動計画 (?v=7600):
  //  ガイドは検出中心へ寄せる。表情差分はガイドの移動量を
  //  なぞるのではなく、自分の中心を検出中心へ直接合わせる。
  //  ガイドが既に合っていても、表情だけ下へずれていれば直る。
  //  大きさ (width/height/scale) は変えず、平行移動だけする。
  // 足りないガイドは検出位置に新規作成する (プリセット不要)。
  const plan = [];
  const missing = [];
  for (const [name, t] of Object.entries(targets)) {
    const guide = guides.find(g => partName(g) === name);
    if (!guide) { missing.push({ name, t }); continue; }
    const gc = partVisualCenter(guide);
    const dx = t.cx - gc.x;
    const dy = t.cy - gc.y;
    if (Math.hypot(dx, dy) < 2) continue;
    plan.push({ guide, dx, dy, t });
  }
  const exprPlan = [];
  for (const part of parts) {
    const suffix = expressionTargetSuffix(partName(part));
    if (!suffix) continue;
    const t = targets[`region:${suffix}`];
    if (!t) continue;
    const pc = partVisualCenter(part);
    const dx = t.cx - pc.x;
    const dy = t.cy - pc.y;
    if (Math.hypot(dx, dy) < 2) continue;
    exprPlan.push({ part, dx, dy, t, from: pc });
  }

  // 安全クランプ: 移動量が顔サイズを超える、または移動後の
  // 表情中心が顔範囲を大きく外れる計画は、座標変換や検出の
  // 誤りとみなして何も動かさない (巨大矩形・大ずれ防止)。
  const faceDiag = Math.max(faceBox.w, faceBox.h, 1);
  const inFace = (x, y, m) =>
    x > faceBox.x - faceBox.w * m && x < faceBox.x + faceBox.w * (1 + m)
    && y > faceBox.y - faceBox.h * m
    && y < faceBox.y + faceBox.h * (1 + m);
  let implausible = false;
  for (const { dx, dy, t } of plan) {
    if (Math.hypot(dx, dy) > faceDiag) implausible = true;
    if (!inFace(t.cx, t.cy, 0.75)) implausible = true;
    if (t.w > baseVis.w * 1.05 || t.h > baseVis.h * 1.05) {
      implausible = true;
    }
  }
  for (const { t } of missing) {
    if (!inFace(t.cx, t.cy, 0.75)) implausible = true;
  }
  // 表情差分: 移動先が顔の範囲内であることが主判定。
  // 現在位置が下へ大きくずれていても (今回の不具合) 直せるよう、
  // 移動量そのものは緩めに見る。ただし元画像の外へ大きく
  // はみ出した現在位置・顔より大きい差分・画面を横切るような
  // 移動は座標変換の誤りとみなして何も動かさない。
  const baseTL = partLocalToVisual(base, 0, 0);
  const baseBR = partLocalToVisual(base, base.width, base.height);
  const baseBox = {
    x: Math.min(baseTL.x, baseBR.x), y: Math.min(baseTL.y, baseBR.y),
    w: Math.abs(baseBR.x - baseTL.x), h: Math.abs(baseBR.y - baseTL.y)
  };
  for (const { part, dx, dy, t, from } of exprPlan) {
    if (!inFace(t.cx, t.cy, 0.6)) implausible = true;
    const size = partVisualSize(part);
    if (size.w > faceBox.w * 1.25 || size.h > faceBox.h * 1.25) {
      implausible = true;
    }
    if (Math.hypot(dx, dy)
        > Math.max(faceDiag * 1.6, baseBox.h * 0.45)) {
      implausible = true;
    }
    const mx = baseBox.w * 0.3, my = baseBox.h * 0.3;
    if (from.x < baseBox.x - mx || from.x > baseBox.x + baseBox.w + mx
        || from.y < baseBox.y - my
        || from.y > baseBox.y + baseBox.h + my) {
      implausible = true;
    }
  }
  if (implausible) {
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: "implausible" };
  }
  if (!plan.length && !missing.length && !exprPlan.length) {
    state.showRegionGuides = true;
    state.requestRender?.();
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: "already-aligned" };
  }
  if (opts.auto) {
    // 自動では自信が高く、はっきりずれているときだけ
    const offsets = [...plan, ...exprPlan]
      .map(p => Math.hypot(p.dx, p.dy));
    const maxOff = offsets.length ? Math.max(...offsets) : Infinity;
    if (found.confidence < 0.78
        || maxOff < Math.max(10, baseVis.w * 0.015)) {
      return { moved: 0, created: 0, confidence: found.confidence,
        reason: "auto-skip" };
    }
  }
  if (!opts.skipHistory) recordHistory(state);
  let moved = 0;
  let created = 0;
  let nextId = Math.max(0, ...parts.map(
    p => Number(String(p.id).match(/part_(\d+)/)?.[1] || 0))) + 1;
  for (const { name, t } of missing) {
    const rect = { x: t.cx - t.w / 2, y: t.cy - t.h / 2, w: t.w, h: t.h };
    parts.push({
      id: `part_${nextId++}`,
      name,
      image: cropGuideImage(base, rect),
      x: rect.x, y: rect.y,
      width: rect.w, height: rect.h,
      rotation: 0, scaleX: 1, scaleY: 1,
      visible: true, locked: false, opacity: 0.55,
      parentId: null, meshId: null, deformerIds: [],
      category: "ガイド",
      autoGenerated: "guide-align",
      createdAt: Date.now()
    });
    created++;
  }
  for (const { guide, dx, dy, t } of plan) {
    guide.x += dx; guide.y += dy;
    // 目・口ガイドは大きさも検出に寄せる (中心は維持)。
    // 髪・耳は大きさを変えず中心だけ合わせる。
    if (/region:(eye|mouth)/.test(guide.name) && t.w > 4 && t.h > 4) {
      const before = partVisualCenter(guide);
      guide.width = t.w / Math.max(0.01, Math.abs(guide.scaleX ?? 1));
      guide.height = t.h / Math.max(0.01, Math.abs(guide.scaleY ?? 1));
      const after = partVisualCenter(guide);
      guide.x += before.x - after.x;
      guide.y += before.y - after.y;
    }
    moved++;
  }
  // 表情差分は中心を検出位置へ直接合わせる (大きさは保持)。
  // part.x/y への平行移動なので scale/anchor/rotation が
  // 掛かっていても見た目の中心はそのまま dx/dy だけ動く。
  let expressionsMoved = 0;
  for (const { part, dx, dy } of exprPlan) {
    part.x += dx; part.y += dy;
    if (part.autoMouthPos) {
      part.autoMouthPos.x += dx; part.autoMouthPos.y += dy;
    }
    expressionsMoved++;
    moved++;
  }
  state.showRegionGuides = true;
  state.refreshPartList?.();
  state.requestRender?.();
  return { moved, created, expressionsMoved,
    confidence: found.confidence,
    reason: created ? "created" : "aligned" };
}
