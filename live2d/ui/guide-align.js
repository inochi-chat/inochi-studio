// =========================
// ガイド自動位置合わせ (?v=7800、?v=8000で🔒固定中を尊重、?v=8300でマーカー手動ドラッグ、?v=8400で全幅ドラッグ+表情サイズ正規化、?v=10200でAI顔検出用の逆変換+目・口だけ適用の保証、口修正2で推定口の自動適用禁止+自動実行時の既存口保護+自動縮小クランプ停止)
// 元画像 (1枚絵) の画素を解析して、範囲ガイド (region:*) と
// 表情差分 (expression:*) を実際の顔パーツ位置へ寄せる。
// 肌色の塊 → 顔の範囲、その中の暗い/鮮やかな成分の左右ペア → 目、
// 顔下部の小さく横長の線 → 口、顔の上の暗い塊 → 髪、
// 顔の左右端 → 耳。検出に自信が無いときは何も動かさない。
// 既存パーツの削除・上書きはしない。移動は履歴に記録してUndo可能。
// =========================

import { recordHistory } from "../core/history-manager.js?v=11700";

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

// 純粋関数: 元画像の画素だけから顔・目・口・髪を推定する (?v=7800)。
// 検出材料は元画像1枚の画素のみ。ガイド・表情差分パーツの位置や
// 大きさは一切使わない (ずれた表情に検出が引っ張られないため)。
// 精度対策:
//  肌の塊から顔範囲を取り、行幅プロファイルで首・手を切り落とす。
//  目候補は「顔の肌範囲の内側」にあり「周囲が肌で囲まれている」
//  成分だけ。髪の上の花飾り・前髪・服は周囲が肌でないので落ちる。
//  目らしさは暗いまつ毛+鮮やかな虹彩+近くの白目の同居で採点し、
//  左右ペアは対称性 (高さ・大きさ・顔中心からの距離) で選ぶ。
//  口は肌範囲の下部中央で、周囲が肌の小さな横長成分だけ。
// 戻り値は画像内座標 {face, eyes:[l,r]|null, mouth, hair, confidence}
export function analyzeFacePixels(data, w, h) {
  if (!data || w < 32 || h < 32) return null;
  const skin = new Uint8Array(w * h);
  const dark = new Uint8Array(w * h);
  const vivid = new Uint8Array(w * h);
  const white = new Uint8Array(w * h);
  const fg = new Uint8Array(w * h);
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
    // 肌: 赤みがあり青が一番弱い。淡い肌・影の肌まで、ただし
    // 白背景 (無彩色) と鮮やかな服・花は除く。
    if (lum > 88 && r >= g - 4 && g >= b - 14 && r - b > 9
        && sat > 0.045 && sat < 0.55) skin[i] = 1;
    if (lum < 150) dark[i] = 1;
    if (sat > 0.28 && lum < 232) vivid[i] = 1;
    if (lum > 205 && sat < 0.16) white[i] = 1;
    if (!bgN || Math.hypot(r - bgR, g - bgG, b - bgB) > 36) fg[i] = 1;
  }

  // 顔 = 上寄りで、縦横比が顔らしい最大の肌の塊
  const skinParts = components(skin, w, h)
    .filter(c => c.count > w * h * 0.002 && c.w > w * 0.05
      && c.y < h * 0.72 && c.w / Math.max(1, c.h) > 0.28)
    .sort((a, b) => (b.count - Math.max(0, b.y - h * 0.3) * w * 0.8)
      - (a.count - Math.max(0, a.y - h * 0.3) * w * 0.8));
  let faceBox = skinParts[0] || null;
  let skinFace = !!faceBox;
  if (!faceBox) {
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

  // 首・手を切り落とす: 肌の行幅が最大幅の4割を切る所で顔を終える
  let fy0 = faceBox.y, fy1 = faceBox.y + faceBox.h;
  let fx0 = faceBox.x, fx1 = faceBox.x + faceBox.w;
  if (skinFace) {
    const rowW = new Float64Array(h);
    const rowL = new Float64Array(h).fill(w);
    const rowR = new Float64Array(h).fill(-1);
    for (let y = faceBox.y; y < faceBox.y + faceBox.h; y++) {
      for (let x = faceBox.x; x < faceBox.x + faceBox.w; x++) {
        if (!skin[y * w + x]) continue;
        rowW[y]++;
        if (x < rowL[y]) rowL[y] = x;
        if (x > rowR[y]) rowR[y] = x;
      }
    }
    let peakY = fy0, peakW = 0;
    for (let y = fy0; y < fy1; y++) {
      if (rowW[y] > peakW) { peakW = rowW[y]; peakY = y; }
    }
    if (peakW > 8) {
      let chin = fy1 - 1, thin = 0;
      for (let y = peakY; y < fy1; y++) {
        if (rowW[y] < peakW * 0.38) {
          if (++thin >= Math.max(3, faceBox.h * 0.05)) {
            chin = y - thin; break;
          }
        } else thin = 0;
      }
      // 顎より下が長く残る場合だけ切る (顔そのものを切らない)
      if (chin > peakY + faceBox.h * 0.25) fy1 = chin + 1;
      // 左右端は残した行の肌の広がりの中央値付近で決める
      const lefts = [], rights = [];
      for (let y = fy0; y < fy1; y++) {
        if (rowW[y] > peakW * 0.45) {
          lefts.push(rowL[y]); rights.push(rowR[y]);
        }
      }
      if (lefts.length > 4) {
        lefts.sort((a, b) => a - b); rights.sort((a, b) => a - b);
        fx0 = lefts[Math.floor(lefts.length * 0.12)];
        fx1 = rights[Math.floor(rights.length * 0.88)] + 1;
      }
    }
  }
  const faceW = Math.max(8, fx1 - fx0);
  const faceH = Math.max(8, fy1 - fy0);
  const faceCx = fx0 + faceW / 2;

  // 成分の周囲 (bboxを広げた輪) がどれだけ肌/白目か。
  // 顔の中の目・口は周囲が肌、髪の上の花飾りや服の模様は違う。
  const surround = (c, padRatio = 0.42) => {
    const px = Math.max(2, c.w * padRatio);
    const py = Math.max(2, c.h * padRatio);
    const x0 = Math.max(0, Math.floor(c.x - px));
    const x1 = Math.min(w - 1, Math.ceil(c.x + c.w + px));
    const y0 = Math.max(0, Math.floor(c.y - py));
    const y1 = Math.min(h - 1, Math.ceil(c.y + c.h + py));
    let ring = 0, skinN = 0, whiteN = 0, darkN = 0, vividN = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        const inside = x >= c.x && x < c.x + c.w
          && y >= c.y && y < c.y + c.h;
        if (inside) {
          if (dark[i]) darkN++;
          if (vivid[i]) vividN++;
          if (white[i]) whiteN++;
        } else {
          ring++;
          if (skin[i]) skinN++;
          else if (white[i]) whiteN++;
        }
      }
    }
    return {
      skinRatio: ring ? skinN / ring : 0,
      whiteRatio: ring ? whiteN / ring : 0,
      darkN, vividN
    };
  };

  // 目候補: 顔の肌範囲の内側・上〜中段、周囲が肌の成分だけ
  const eyeMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if ((dark[i] || vivid[i]) && !skin[i]) eyeMask[i] = 1;
  }
  const eyeCands = components(eyeMask, w, h)
    .filter(c =>
      c.cx > fx0 + faceW * 0.03 && c.cx < fx1 - faceW * 0.03
      && c.cy > fy0 + faceH * 0.08 && c.cy < fy0 + faceH * 0.66
      && c.w > faceW * 0.045 && c.w < faceW * 0.34
      && c.h > faceH * 0.012 && c.h < faceH * 0.34
      && c.w / Math.max(1, c.h) > 0.45
      && c.w / Math.max(1, c.h) < 5.5
      && c.count > c.w * c.h * 0.18)
    .map(c => {
      const s = surround(c);
      // まつ毛(暗)+虹彩(鮮やか)+白目の同居ほど目らしい
      const structure = (s.darkN > c.count * 0.12 ? 0.45 : 0)
        + (s.vividN > c.count * 0.10 ? 0.4 : 0)
        + (s.whiteRatio > 0.04 ? 0.15 : 0);
      return { ...c, ...s, structure,
        eyeScore: structure + s.skinRatio * 0.9 };
    })
    .filter(c => !skinFace || c.skinRatio > 0.34);
  let eyes = null, eyeScore = -1, singleEye = false;
  for (const L of eyeCands) {
    for (const R of eyeCands) {
      if (L.cx >= R.cx) continue;
      const gap = R.cx - L.cx;
      if (gap < faceW * 0.20 || gap > faceW * 0.80) continue;
      if (Math.abs(L.cy - R.cy) > faceH * 0.13) continue;
      const sizeRatio = Math.min(L.count, R.count)
        / Math.max(L.count, R.count);
      const widthRatio = Math.min(L.w, R.w) / Math.max(L.w, R.w);
      if (sizeRatio < 0.22 || widthRatio < 0.4) continue;
      const midOff = Math.abs((L.cx + R.cx) / 2 - faceCx) / faceW;
      if (midOff > 0.24) continue;
      const score = L.eyeScore + R.eyeScore
        + sizeRatio * 0.7 + widthRatio * 0.5
        - midOff * 2.2
        - Math.abs(L.cy - R.cy) / faceH * 2.4
        - Math.abs(gap / faceW - 0.46) * 0.9;
      if (score > eyeScore) { eyeScore = score; eyes = [L, R]; }
    }
  }
  if (!eyes && eyeCands.length) {
    const c = [...eyeCands].sort((a, b) =>
      b.eyeScore - a.eyeScore)[0];
    if (c.eyeScore > 0.75
        && Math.abs(c.cx - faceCx) > faceW * 0.08) {
      const mirror = { ...c, cx: faceCx * 2 - c.cx,
        x: faceCx * 2 - c.cx - c.w / 2 };
      eyes = c.cx < faceCx ? [c, mirror] : [mirror, c];
      singleEye = true;
    }
  }

  // 口: 肌範囲の下部中央、周囲が肌の小さな横長成分だけ。
  // 服・髪・花は周囲が肌でないか、顎より下にあるので落ちる。
  const mouthMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 128 || skin[i]) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    if (lum > 218) continue;
    if (lum < 46 && sat < 0.22) continue; // 黒髪
    if (b > r + 14) continue;
    if (lum < 155 || r > g + 9 || sat > 0.30) mouthMask[i] = 1;
  }
  const eyeY = eyes ? (eyes[0].cy + eyes[1].cy) / 2
    : fy0 + faceH * 0.42;
  const eyeMidX = eyes ? (eyes[0].cx + eyes[1].cx) / 2 : faceCx;
  const eyeGap = eyes ? Math.max(8, eyes[1].cx - eyes[0].cx)
    : faceW * 0.44;
  const expectedMouthX = eyeMidX - faceW * 0.03;
  const expectedMouthY = Math.min(
    eyeY + Math.max(eyeGap * 0.72, faceH * 0.30),
    fy0 + faceH * 0.88);
  const mouthCands = components(mouthMask, w, h)
    .filter(c =>
      c.cx > fx0 + faceW * 0.14 && c.cx < fx1 - faceW * 0.14
      && c.cy > Math.max(eyeY + faceH * 0.16, fy0 + faceH * 0.52)
      && c.cy < fy1 - faceH * 0.015
      && c.w > faceW * 0.03 && c.w < faceW * 0.34
      && c.h < Math.max(7, c.w * 0.8)
      && c.w / Math.max(1, c.h) >= 1.25
      && c.count > c.w * 0.25)
    .map(c => ({ ...c, ...surround(c, 0.55) }))
    .filter(c => !skinFace || c.skinRatio > 0.42);
  let mouth = null, mouthScore = -1, mouthEstimated = false;
  for (const c of mouthCands) {
    const score = c.skinRatio * 2.4
      + Math.min(c.w / faceW, 0.22) * 2.0
      - Math.abs(c.cx - expectedMouthX) / faceW * 2.6
      - Math.abs(c.cy - expectedMouthY) / faceH * 2.0;
    if (score > mouthScore) { mouthScore = score; mouth = c; }
  }
  if (!mouth && eyes) {
    mouth = {
      cx: expectedMouthX,
      cy: Math.min(expectedMouthY, fy1 - faceH * 0.06),
      w: eyeGap * 0.32, h: Math.max(3, faceH * 0.03),
      count: 0
    };
    mouthEstimated = true;
  }

  // 髪: 顔の上〜左右にある大きな暗い塊 (顔の肌範囲の外)
  const hairCands = components(dark, w, h).filter(c =>
    c.count > w * h * 0.004
    && c.y < fy0 + faceH * 0.4
    && c.cx > fx0 - faceW * 0.85 && c.cx < fx1 + faceW * 0.85)
    .sort((a, b) => b.count - a.count);
  const hair = hairCands[0] || null;

  const confidence = 0.1
    + (eyes ? (singleEye ? 0.34 : 0.52) : 0)
    + (mouth ? (mouthEstimated ? 0.13 : 0.34) : 0)
    + (skinFace ? 0.04 : 0);
  return {
    face: { x: fx0, y: fy0, w: faceW, h: faceH },
    eyes, mouth, hair, confidence,
    singleEye, mouthEstimated
  };
}



// 検出の妥当性チェック (?v=7800)。目ペアの間隔・口の上下位置が
// 顔の範囲に対して不自然なら、誤検出として適用を中止する。
export function validateFaceDetection(found) {
  if (!found?.face || !found.eyes || !found.mouth) return false;
  const { face, eyes, mouth } = found;
  const [l, r] = eyes;
  const gap = r.cx - l.cx;
  if (gap < face.w * 0.18 || gap > face.w * 0.78) return false;
  if (Math.abs(l.cy - r.cy) > face.h * 0.16) return false;
  for (const e of eyes) {
    if (e.cx < face.x - face.w * 0.12 || e.cx > face.x + face.w * 1.12) return false;
    if (e.cy < face.y + face.h * 0.04 || e.cy > face.y + face.h * 0.72) return false;
  }
  const eyeY = (l.cy + r.cy) / 2;
  if (mouth.cy < eyeY + face.h * 0.13) return false;
  if (mouth.cy > face.y + face.h * 1.02) return false;
  if (mouth.cy - eyeY > face.h * 0.78) return false;
  if (mouth.cx < face.x + face.w * 0.02 || mouth.cx > face.x + face.w * 0.98) return false;
  return true;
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
// partLocalToVisual の逆変換 (?v=10200、AI顔検出の候補G用)。
// 見た目座標 → パーツ内座標。回転・拡縮・anchor/pivot を逆算する。
// 既存の partLocalToVisual は変更しない。
export function partVisualToLocal(part, vx, vy) {
  const w = part.width || 0, h = part.height || 0;
  const ax = w * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const ay = h * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pvx = w * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pvy = h * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
  const sx = (part.scaleX ?? 1) || 1, sy = (part.scaleY ?? 1) || 1;
  const rad = (part.rotation || 0) * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const dx = vx - (part.x || 0) - pvx;
  const dy = vy - (part.y || 0) - pvy;
  const qx = dx * cos + dy * sin;
  const qy = -dx * sin + dy * cos;
  return {
    x: ax + (qx - (ax - pvx)) / sx,
    y: ay + (qy - (ay - pvy)) / sy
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
    // 検出材料は元画像だけ。ガイド・表情差分・自動生成物は
    // 位置がずれていても検出に使わない (?v=7800)。
    .filter(p => p.image && !p.autoGenerated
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
  const lockedNote = (result.skippedLocked
    ? `\n🔒固定中の${result.skippedLocked}件は動かしていません。`
    : "")
    + (result.skippedManual
      ? `\n手動配置を守るため、既存の口${result.skippedManual}件は自動では動かしていません。`
      : "");
  if (result.reason === "aligned" || result.reason === "created") {
    return (result.created
      ? "ガイドを作って、顔の位置に合わせました。\n"
      : "ガイドと表情差分を顔の位置に合わせました。\n")
      + "ずれている所は移動で微調整できます (Undoで戻せます)。"
      + lockedNote;
  }
  if (result.reason === "already-aligned") {
    return "ガイドと表情差分は既に顔の位置に合っています。"
      + lockedNote;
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
    // ?v=7800: いきなり動かさず、検出位置のプレビューを見せて
    // 「適用」を押したときだけ反映する。
    const result = alignGuidesToFace(state, {
      previewConfirm: true,
      onApplied: applied => {
        opts.onResult?.(applied);
        if (opts.alert !== false && typeof alert === "function") {
          alert(guideAlignResultMessage(applied));
        }
      }
    });
    if (result.reason !== "preview") {
      opts.onResult?.(result);
      if (opts.alert !== false && typeof alert === "function") {
        alert(guideAlignResultMessage(result));
      }
    }
  });
  if (opts.prepend && host.firstChild) {
    host.insertBefore(button, host.firstChild);
  } else {
    host.appendChild(button);
  }
  return button;
}


// ?v=8300: マーカーが画面外だとドラッグできない。検出位置が
// キャンバスの見えている範囲の外なら、画面内の顔らしい位置
// (左目・右目・口の三角形) に初期配置し直す。純関数でテスト可能。
// view = {left, top, width, height, zoom, panX, panY} (画面px)。
// 見た目座標 <-> 画面座標 (?v=8400)。描画 (canvas-renderer) と
// event-coordinates の screenToWorld と同じ式:
//   画面 = canvasRect.left/top + 見た目*zoom + pan
// マーカーは画面全体 (fixed) に出るので、ドラッグ範囲は
// キャンバス矩形ではなく画面全幅でクランプする。ドロワーが
// 開いてキャンバスが狭くなっても右端まで動かせる。
export function worldToScreenPoint(pt, view) {
  const zoom = view.zoom || 1;
  return {
    x: view.left + pt.cx * zoom + (view.panX || 0),
    y: view.top + pt.cy * zoom + (view.panY || 0)
  };
}
export function screenToWorldPoint(pt, view) {
  const zoom = view.zoom || 1;
  return {
    cx: (pt.x - view.left - (view.panX || 0)) / zoom,
    cy: (pt.y - view.top - (view.panY || 0)) / zoom
  };
}
export function clampMarkerToScreen(m, view) {
  const screenW = view.screenWidth || view.left + view.width;
  const screenH = view.screenHeight || view.top + view.height;
  const sp = worldToScreenPoint(m, view);
  sp.x = Math.min(screenW - 28, Math.max(28, sp.x));
  sp.y = Math.min(screenH - 118, Math.max(28, sp.y));
  const w = screenToWorldPoint(sp, view);
  m.cx = w.cx; m.cy = w.cy;
  return m;
}

export function placeMarkersInView(markers, view) {
  const zoom = view.zoom || 1;
  const margin = 36;
  const screenW = view.screenWidth || view.left + view.width;
  const screenH = view.screenHeight || view.top + view.height;
  const sx = x => view.left + x * zoom + (view.panX || 0);
  const sy = y => view.top + y * zoom + (view.panY || 0);
  const inView = m =>
    sx(m.cx) >= margin
    && sx(m.cx) <= screenW - margin
    && sy(m.cy) >= margin
    && sy(m.cy) <= screenH - margin - 90;
  if (markers.every(inView)) return { markers, relocated: false };
  // 画面内の初期位置 (下部シートに隠れない高さに置く)
  const defaults = {
    eye0: [0.36, 0.34], eye1: [0.64, 0.34], mouth: [0.5, 0.47]
  };
  const placed = markers.map((m, i) => {
    const key = String(m.key || "");
    const slot = defaults[key]
      || [0.36 + 0.14 * (i % 3), 0.34 + 0.13 * Math.floor(i / 3)];
    return {
      ...m,
      cx: (screenW * slot[0] - view.left - (view.panX || 0)) / zoom,
      cy: (screenH * slot[1] - view.top - (view.panY || 0)) / zoom
    };
  });
  return { markers: placed, relocated: true };
}

// プレビューマーカー (?v=7800、?v=8200でドラッグ可能、?v=8300で画面内配置):
// 検出した目・口の中心と顔範囲をキャンバスの上に重ねる。
// マーカーは指/マウスでドラッグでき (大きなタッチ範囲+ラベル)、
// 適用時はドラッグ後の位置を使う。キャンセルでは何も動かない。
// ダイアログは下部のシートに置き、マーカー操作を邪魔しない。
export function showGuideAlignPreview(state, preview, onApply) {
  if (typeof document === "undefined") return false;
  document.getElementById("guideAlignPreview")?.remove();
  const canvas = state.canvas || document.getElementById("live2dCanvas");
  const rect = canvas?.getBoundingClientRect?.()
    || { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const zoom = state.zoom || 1, panX = state.panX || 0, panY = state.panY || 0;
  const sx = x => rect.left + x * zoom + panX;
  const sy = y => rect.top + y * zoom + panY;
  const root = document.createElement("div");
  root.id = "guideAlignPreview";
  // パネル/ドロワーより必ず上に出す
  root.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none";
  const fb = preview.faceBox;
  if (fb) {
    const box = document.createElement("div");
    box.style.cssText = `position:absolute;border:2px dashed rgba(255,95,210,.9);`
      + `left:${sx(fb.x)}px;top:${sy(fb.y)}px;`
      + `width:${fb.w * zoom}px;height:${fb.h * zoom}px`;
    root.appendChild(box);
  }
  // ドラッグで動かせるマーカー状態 (見た目座標)。
  // 検出位置が画面外なら画面内の初期位置へ寄せる (?v=8300)。
  const view = { left: rect.left, top: rect.top,
    width: rect.width, height: rect.height, zoom, panX, panY,
    screenWidth: innerWidth, screenHeight: innerHeight };
  const { markers, relocated } = placeMarkersInView(
    preview.markers.map(m => ({ ...m })), view);
  // ドラッグ範囲は画面座標で全幅 (?v=8400)。キャンバス矩形で
  // クランプするとドロワー分だけ右へ動かせなくなる。
  const clampMarker = m => clampMarkerToScreen(m, view);
  const note = document.createElement("span");
  const apply = document.createElement("button");
  let dragged = false;
  const refreshNote = () => {
    const deltaText = preview.computeDeltaText
      ? preview.computeDeltaText(markers)
      : (preview.deltaText || "");
    note.textContent = [
      (preview.applyBlocked && !dragged)
        ? "検出が不自然です。マーカーを目・口へドラッグしてね"
        : relocated && !dragged
          ? "検出位置が画面外だったので画面内に出しました。目・口へドラッグしてね"
          : "マーカーを目・口に合わせてね (ドラッグできます)",
      deltaText,
      preview.excluded ? `大きな表情${preview.excluded}件は除外` : ""
    ].filter(Boolean).join(" / ");
    // 手で合わせたら適用できる (検出の不自然さは手動で上書き)。
    // 画面内へ寄せ直した場合は、ドラッグするまで適用させない。
    const blocked = (preview.applyBlocked || relocated) && !dragged;
    apply.disabled = !!blocked;
    apply.style.background = blocked ? "#ccc" : "#ff5fd2";
    apply.style.opacity = blocked ? "0.6" : "1";
  };
  for (const m of markers) {
    const ring = document.createElement("div");
    const rw = Math.max(22, (m.w || 30) * zoom);
    const rh = Math.max(16, (m.h || 20) * zoom);
    ring.style.cssText = "position:absolute;transform:translate(-50%,-50%);"
      + "border:2px solid rgba(255,95,210,.95);border-radius:50%;"
      + `width:${rw}px;height:${rh}px;pointer-events:none`;
    const el = document.createElement("div");
    el.textContent = m.label;
    el.dataset.markerKey = m.key || "";
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", `${m.label}マーカー (ドラッグで移動)`);
    // 大きなタッチ範囲 (56px) + ラベル。touch-action:none で
    // スクロールに取られず指に追随する。
    el.style.cssText = "position:absolute;transform:translate(-50%,-50%);"
      + "background:rgba(255,95,210,.92);color:#fff;font-size:13px;"
      + "font-weight:700;padding:6px 12px;border-radius:999px;white-space:nowrap;"
      + "min-width:56px;min-height:44px;display:flex;align-items:center;"
      + "justify-content:center;pointer-events:auto;touch-action:none;"
      + "cursor:grab;user-select:none;-webkit-user-select:none;"
      + "box-shadow:0 2px 10px rgba(0,0,0,.3)";
    const place = () => {
      el.style.left = `${sx(m.cx)}px`; el.style.top = `${sy(m.cy)}px`;
      ring.style.left = `${sx(m.cx)}px`; ring.style.top = `${sy(m.cy)}px`;
    };
    place();
    el.addEventListener("pointerdown", ev => {
      ev.preventDefault();
      el.setPointerCapture?.(ev.pointerId);
      el.style.cursor = "grabbing";
      const startX = ev.clientX, startY = ev.clientY;
      const origCx = m.cx, origCy = m.cy;
      const move = e2 => {
        // 画面pxの移動量 → 見た目座標 (zoomで割る)
        m.cx = origCx + (e2.clientX - startX) / zoom;
        m.cy = origCy + (e2.clientY - startY) / zoom;
        clampMarker(m);
        if (Math.hypot(m.cx - origCx, m.cy - origCy) > 1) dragged = true;
        place();
        refreshNote();
      };
      const up = () => {
        el.style.cursor = "grab";
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
    root.appendChild(ring);
    root.appendChild(el);
  }
  const bar = document.createElement("div");
  bar.style.cssText = "position:absolute;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));"
    + "transform:translateX(-50%);pointer-events:auto;background:rgba(255,255,255,.97);"
    + "border-radius:16px;padding:12px 14px;box-shadow:0 6px 24px rgba(0,0,0,.25);"
    + "display:flex;gap:8px;align-items:center;max-width:94vw;flex-wrap:wrap;justify-content:center;"
    + "max-height:22vh;overflow:auto";
  note.style.cssText = "font-size:13px;color:#333";
  const cancel = document.createElement("button");
  cancel.type = "button"; cancel.textContent = "キャンセル";
  apply.type = "button"; apply.textContent = "適用";
  for (const b of [cancel, apply]) {
    b.style.cssText = "font-size:15px;padding:10px 18px;min-height:44px;"
      + "border-radius:999px;border:1px solid #e7a8d2;background:#fff;color:#333";
  }
  apply.style.background = "#ff5fd2"; apply.style.color = "#fff";
  cancel.addEventListener("click", () => root.remove());
  apply.addEventListener("click", () => {
    root.remove();
    // ドラッグ後のマーカー位置を適用側へ渡す
    const manual = {};
    for (const m of markers) {
      if (m.key) manual[m.key] = { cx: m.cx, cy: m.cy };
    }
    onApply?.(manual);
  });
  bar.append(note, cancel, apply);
  root.appendChild(bar);
  document.body.appendChild(root);
  refreshNote();
  return true;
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
  if (!found || !found.eyes || !found.mouth) {
    // ?v=8300: 検出が悪くても、現在のガイド位置を初期マーカー
    // として手で合わせられるようにする (手動確認時のみ)。
    if (opts.previewConfirm && !opts.auto && !opts.manualTargets) {
      const guideMarkers = [];
      for (const [key, label] of [["eye0", "左目"], ["eye1", "右目"],
          ["mouth", "口"]]) {
        const g = guides.find(p => partName(p) === `region:${key}`);
        if (!g) continue;
        const c = partVisualCenter(g);
        const size = partVisualSize(g);
        guideMarkers.push({ key, label, cx: c.x, cy: c.y,
          w: size.w, h: size.h });
      }
      if (guideMarkers.length) {
        const xs = guideMarkers.map(m => m.cx);
        const ys = guideMarkers.map(m => m.cy);
        const pad = 60;
        const fb = {
          x: Math.min(...xs) - pad, y: Math.min(...ys) - pad,
          w: Math.max(...xs) - Math.min(...xs) + pad * 2,
          h: Math.max(...ys) - Math.min(...ys) + pad * 2
        };
        const shown = showGuideAlignPreview(state,
          { markers: guideMarkers, faceBox: fb, excluded: 0,
            skippedLocked: 0, deltaText: "検出できなかったので現在のガイド位置です",
            applyBlocked: true },
          manualTargets => {
            const applied = alignGuidesToFace(state,
              { ...opts, previewConfirm: false, userConfirmed: true,
                manualTargets, guideMarkersOnly: true });
            opts.onApplied?.(applied);
          });
        if (shown) {
          return { moved: 0, created: 0, confidence: 0,
            reason: "preview" };
        }
      }
    }
    if (!opts.guideMarkersOnly) {
      return { moved: 0, confidence: found?.confidence || 0,
        reason: "not-found" };
    }
    // ガイド初期マーカーからの手動適用: 検出なしで進めるため
    // found をガイド位置から合成する
    const gm = opts.manualTargets || {};
    const toImg = (cx, cy) => ({ cx, cy, w: 40, h: 24 });
    found = {
      face: { x: 0, y: 0, w: aw0(base), h: ah0(base) },
      eyes: [toImg(0, 0), toImg(0, 0)],
      mouth: toImg(0, 0), hair: null, confidence: 1
    };
    function aw0(b) { return b.width || 100; }
    function ah0(b) { return b.height || 100; }
    // 座標変換を恒等にするため manualTargets をそのまま使う印
    opts = { ...opts, identityTargets: true };
  }
  // ?v=7900: 検出できたら手動時は必ずプレビューを出す。
  // 自信度が低い・検出点が不自然な場合はプレビュー上で
  // 「適用」だけを止め、確認自体はできるようにする。
  // 自動実行 (話す/笑うON時) は従来どおり厳しく止める。
  const detectedImplausible = !validateFaceDetection(found);
  // 口修正2: 口が検出できず推定位置 (mouthEstimated) の場合、
  // 自信度が閾値を超えていても自動実行では一切適用しない。
  // 推定位置へ手動で合わせた口を戻してしまうため。
  // 🎯手動プレビュー (previewConfirm) とプレビュー確認後の適用
  // (userConfirmed / manualTargets) は従来どおり使える。
  if (opts.auto && found.mouthEstimated) {
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: "mouth-estimated" };
  }
  if (opts.auto
      && (found.confidence < 0.78 || detectedImplausible)) {
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: detectedImplausible ? "implausible" : "not-found" };
  }
  if (!opts.previewConfirm && !opts.userConfirmed && !opts.manualTargets
      && (found.confidence < 0.35 || detectedImplausible)) {
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: detectedImplausible ? "implausible" : "not-found" };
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

  if (opts.identityTargets
      || (opts.manualTargets && opts.guideMarkersOnly)) {
    // ?v=10200 (案A): manualTargets＋guideMarkersOnly のときは
    // 画素解析の成否によらず目・口だけを対象にする。髪・耳は
    // 計画に入らないので、移動も新規作成も起きない。
    // 🎯検出成功時の適用 (guideMarkersOnly なし) と
    // slider-anim 自動合わせ (manualTargets なし) は従来どおり。
    delete targets["region:hair"];
    delete targets["region:ear0"];
    delete targets["region:ear1"];
    const pts = Object.values(opts.manualTargets || {});
    if (pts.length) {
      const pad = 80;
      faceBox.x = Math.min(...pts.map(q => q.cx)) - pad;
      faceBox.y = Math.min(...pts.map(q => q.cy)) - pad;
      faceBox.w = Math.max(...pts.map(q => q.cx)) - faceBox.x + pad;
      faceBox.h = Math.max(...pts.map(q => q.cy)) - faceBox.y + pad;
    }
  }
  // ?v=8300: プレビューでドラッグされたマーカー位置を最優先する。
  if (opts.manualTargets) {
    for (const [key, pos] of Object.entries(opts.manualTargets)) {
      const name = `region:${key}`;
      if (targets[name] && Number.isFinite(pos?.cx)
          && Number.isFinite(pos?.cy)) {
        targets[name] = { ...targets[name], cx: pos.cx, cy: pos.cy };
        // 手で合わせた場合は検出サイズを信じず、既存ガイドの
        // 大きさを表情正規化の基準にする (?v=8400)。
        const g = guides.find(p => partName(p) === name);
        if (g) {
          const gs = partVisualSize(g);
          if (gs.w > 4 && gs.h > 4) {
            targets[name].w = gs.w;
            targets[name].h = gs.h;
          }
        } else if (Number.isFinite(pos.w) && Number.isFinite(pos.h)
            && pos.w > 4 && pos.h > 4) {
          // ?v=10200 (A2): ガイド未作成時は manualTargets の
          // w/h (AIランドマークの広がり) を新規ガイドの大きさに
          // 使う。w/h を渡さない既存呼び出しは従来どおり。
          targets[name].w = pos.w;
          targets[name].h = pos.h;
        }
      }
    }
  }

  // 移動計画 (?v=7600):
  //  ガイドは検出中心へ寄せる。表情差分はガイドの移動量を
  //  なぞるのではなく、自分の中心を検出中心へ直接合わせる。
  //  ガイドが既に合っていても、表情だけ下へずれていれば直る。
  //  大きさ (width/height/scale) は変えず、平行移動だけする。
  // 足りないガイドは検出位置に新規作成する (プリセット不要)。
  const plan = [];
  const missing = [];
  // ?v=8000: 🔒固定中のガイド/表情は自動で動かさない。
  // 件数を数えてプレビューと結果に表示する。
  let skippedLocked = 0;
  // 口修正2: 自動実行では既存の口ガイド・口差分を保護する。
  // 口ガイドには手動調整済みかどうかを示す記録が無く、
  // 手で合わせた位置と初期位置を区別できないため、自動実行では
  // 既存の口を一切動かさない (合わせ直しは🎯/AIの手動確認経由)。
  // 口ガイドが無い場合の新規作成は従来どおり行う。
  let skippedManual = 0;
  for (const [name, t] of Object.entries(targets)) {
    const guide = guides.find(g => partName(g) === name);
    if (!guide) { missing.push({ name, t }); continue; }
    if (guide.locked) { skippedLocked++; continue; }
    // ?v=11100: 手で作ったガイドは自動位置合わせでも動かさない
    if (guide.guideManual) { skippedManual++; continue; }
    if (opts.auto && name === "region:mouth") {
      skippedManual++; continue;
    }
    const gc = partVisualCenter(guide);
    const dx = t.cx - gc.x;
    const dy = t.cy - gc.y;
    if (Math.hypot(dx, dy) < 2) continue;
    plan.push({ guide, dx, dy, t });
  }
  const exprPlan = [];
  let excludedExpressions = 0;
  for (const part of parts) {
    const suffix = expressionTargetSuffix(partName(part));
    if (!suffix) continue;
    if (part.locked) { skippedLocked++; continue; }
    // 口修正2: 自動実行では既存の口差分も保護する。
    // autoMouthPos との不一致 (手動移動) の有無によらず動かさない。
    // これにより autoMouthPos の追随更新で手動判定が
    // 無効化される経路も自動実行では起きない。
    if (opts.auto && suffix === "mouth") {
      skippedManual++; continue;
    }
    const t = targets[`region:${suffix}`];
    if (!t) continue;
    const size = partVisualSize(part);
    // ?v=8400: 表情差分の大きさをガイドサイズへ正規化する。
    // 顔全体サイズの差分をそのまま中心合わせすると、大きな
    // 半透明の顔が重なって見える。除外せず、中心を保ったまま
    // ガイドの約1.25倍 (横) / 1.8倍 (縦) に収まるまで縮める。
    // 既に収まっている表情は大きさを変えない。
    // 口修正2: 自動実行では縮小クランプを行わない。ガイドが
    // 小さく書き換わるたび差分だけ段階的に縮み、戻す処理が
    // 無いため。クランプはユーザーがプレビューで確認する
    // 手動経路でのみ従来どおり行う (巨大な半透明オーバーレイ防止)。
    let clampScale = 1;
    if (!opts.auto) {
      if (size.w > t.w * 1.25) clampScale = Math.min(clampScale, t.w * 1.25 / size.w);
      if (size.h > t.h * 1.8) clampScale = Math.min(clampScale, t.h * 1.8 / size.h);
    }
    const pc = partVisualCenter(part);
    const dx = t.cx - pc.x;
    const dy = t.cy - pc.y;
    if (Math.hypot(dx, dy) < 2 && clampScale >= 0.999) continue;
    exprPlan.push({ part, dx, dy, t, from: pc, clampScale });
  }

  // 安全クランプ (?v=7900 で分離):
  //  targetImplausible = 検出点そのものが不自然 (移動先が顔の外、
  //    検出サイズが元画像超え)。これだけが適用を止める。
  //  currentFar = 現在のガイド/表情が検出位置から遠いだけ。
  //    手動プレビューでは止めず、移動量を表示してユーザー確認に
  //    任せる。自動実行と未確認の直接適用では従来どおり止める。
  const faceDiag = Math.max(faceBox.w, faceBox.h, 1);
  const inFace = (x, y, m) =>
    x > faceBox.x - faceBox.w * m && x < faceBox.x + faceBox.w * (1 + m)
    && y > faceBox.y - faceBox.h * m
    && y < faceBox.y + faceBox.h * (1 + m);
  let targetImplausible = detectedImplausible;
  let currentFar = false;
  for (const { dx, dy, t } of plan) {
    if (Math.hypot(dx, dy) > faceDiag) currentFar = true;
    if (!inFace(t.cx, t.cy, 0.75)) targetImplausible = true;
    if (t.w > baseVis.w * 1.05 || t.h > baseVis.h * 1.05) {
      targetImplausible = true;
    }
  }
  for (const { t } of missing) {
    if (!inFace(t.cx, t.cy, 0.75)) targetImplausible = true;
  }
  const baseTL = partLocalToVisual(base, 0, 0);
  const baseBR = partLocalToVisual(base, base.width, base.height);
  const baseBox = {
    x: Math.min(baseTL.x, baseBR.x), y: Math.min(baseTL.y, baseBR.y),
    w: Math.abs(baseBR.x - baseTL.x), h: Math.abs(baseBR.y - baseTL.y)
  };
  for (const { part, dx, dy, t, from } of exprPlan) {
    if (!inFace(t.cx, t.cy, 0.6)) targetImplausible = true;
    if (Math.hypot(dx, dy)
        > Math.max(faceDiag * 1.6, baseBox.h * 0.45)) {
      currentFar = true;
    }
    const mx = baseBox.w * 0.3, my = baseBox.h * 0.3;
    if (from.x < baseBox.x - mx || from.x > baseBox.x + baseBox.w + mx
        || from.y < baseBox.y - my
        || from.y > baseBox.y + baseBox.h + my) {
      currentFar = true;
    }
  }
  // 移動量の表示用サマリ (プレビューダイアログに出す)
  const allDeltas = [...plan, ...exprPlan]
    .map(p => Math.hypot(p.dx, p.dy));
  const maxDelta = allDeltas.length ? Math.max(...allDeltas) : 0;
  const deltaText = ((!plan.length && !missing.length && !exprPlan.length)
    ? "ずれはほぼありません"
    : `最大のずれ約${Math.round(maxDelta)}px`
      + ` (ガイド${plan.length}件・表情${exprPlan.length}件`
      + (missing.length ? `・新規ガイド${missing.length}件` : "") + ")")
    + (skippedLocked
      ? ` / 🔒固定中${skippedLocked}件は動かしません` : "")
    + (skippedManual
      ? ` / 既存の口${skippedManual}件は自動では動かしません` : "");
  if (opts.previewConfirm && !opts.auto) {
    // 検出できたら必ずプレビュー。現在位置が遠いだけでは止めず、
    // 検出点が不自然な場合だけ「適用」を無効にする。
    const markers = [
      ...(targets["region:eye0"] ? [{ ...targets["region:eye0"], key: "eye0", label: "左目" }] : []),
      ...(targets["region:eye1"] ? [{ ...targets["region:eye1"], key: "eye1", label: "右目" }] : []),
      ...(targets["region:mouth"] ? [{ ...targets["region:mouth"], key: "mouth", label: "口" }] : [])
    ];
    // ドラッグ中も移動量表示を更新する (現在のガイド/表情との差)
    const computeDeltaText = draggedMarkers => {
      let max = 0, count = 0;
      for (const m of draggedMarkers) {
        const guide = guides.find(
          g => partName(g) === `region:${m.key}`);
        const anchors = [];
        if (guide && !guide.locked) anchors.push(partVisualCenter(guide));
        for (const part of parts) {
          if (part.locked) continue;
          if (expressionTargetSuffix(partName(part)) === m.key) {
            anchors.push(partVisualCenter(part));
          }
        }
        for (const a of anchors) {
          max = Math.max(max, Math.hypot(m.cx - a.x, m.cy - a.y));
          count++;
        }
      }
      return count
        ? `最大のずれ約${Math.round(max)}px`
          + (skippedLocked
            ? ` / 🔒固定中${skippedLocked}件は動かしません` : "")
        : deltaText;
    };
    const applyBlocked = targetImplausible || found.confidence < 0.35;
    const shown = showGuideAlignPreview(state,
      { markers, faceBox, excluded: excludedExpressions,
        skippedLocked, deltaText, applyBlocked, computeDeltaText },
      manualTargets => {
        const applied = alignGuidesToFace(state,
          { ...opts, previewConfirm: false, userConfirmed: true,
            manualTargets });
        opts.onApplied?.(applied);
      });
    if (shown) {
      return { moved: 0, created: 0, confidence: found.confidence,
        excludedExpressions, skippedLocked, skippedManual, maxDelta, applyBlocked,
        reason: "preview" };
    }
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: "preview-unavailable" };
  }
  // 自動実行・未確認の直接適用では従来どおり厳しく止める。
  // ユーザーがプレビューで確認済みなら、現在位置の遠さでは止めない。
  if ((targetImplausible && !opts.manualTargets)
      || (currentFar && !opts.userConfirmed)) {
    return { moved: 0, created: 0, confidence: found.confidence,
      maxDelta, reason: "implausible" };
  }
  if (!plan.length && !missing.length && !exprPlan.length) {
    state.showRegionGuides = false;
    state.requestRender?.();
    return { moved: 0, created: 0, confidence: found.confidence,
      excludedExpressions, skippedLocked, skippedManual, reason: "already-aligned" };
  }
  if (opts.auto) {
    const offsets = allDeltas;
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
  for (const { part, dx, dy, clampScale } of exprPlan) {
    part.x += dx; part.y += dy;
    if (clampScale && clampScale < 0.999) {
      const before = partVisualCenter(part);
      part.scaleX = (part.scaleX ?? 1) * clampScale;
      part.scaleY = (part.scaleY ?? 1) * clampScale;
      const after = partVisualCenter(part);
      part.x += before.x - after.x;
      part.y += before.y - after.y;
    }
    if (part.autoMouthPos) {
      part.autoMouthPos.x += dx; part.autoMouthPos.y += dy;
    }
    expressionsMoved++;
    moved++;
  }
  // 適用後はガイド矩形を隠す (?v=8400)。保存データの visible は
  // 変えず、画面状態だけOFFにする。
  state.showRegionGuides = false;
  state.refreshPartList?.();
  state.requestRender?.();
  return { moved, created, expressionsMoved, excludedExpressions,
    skippedLocked, skippedManual, confidence: found.confidence,
    reason: created ? "created" : "aligned" };
}


// =========================
// 顔ガイドの手動作成 (?v=11100)
// 種類を選んで四角をドラッグ/拡縮し、「適用」で初めて
// region:* ガイドを作る (既存ガイドは明示適用時だけ位置・
// 大きさを合わせ、削除・複製はしない)。キャンセルでは
// 状態も履歴も一切変わらない。🔒固定中のガイドは編集不可。
// 手動ガイドには guideManual の印を付け、🎯/自動位置合わせ
// でも動かさない (alignGuidesToFace 側で除外)。
// 眉 (region:brow0/1) と顔全体 (region:face) は新しい名前だが
// region: なので保存・書き出し・表示ON/OFFは既存ガイドと
// 同じ扱いで、チャット再生は未知の region を読み飛ばす。
// =========================
export const MANUAL_GUIDE_TYPES = [
  { key: "eye0", label: "左目", cx: 0.38, cy: 0.36, w: 0.17, h: 0.075 },
  { key: "eye1", label: "右目", cx: 0.62, cy: 0.36, w: 0.17, h: 0.075 },
  { key: "brow0", label: "左眉", cx: 0.38, cy: 0.285, w: 0.16, h: 0.04 },
  { key: "brow1", label: "右眉", cx: 0.62, cy: 0.285, w: 0.16, h: 0.04 },
  { key: "mouth", label: "口", cx: 0.5, cy: 0.52, w: 0.15, h: 0.055 },
  { key: "face", label: "顔全体", cx: 0.5, cy: 0.42, w: 0.46, h: 0.46 }
];

export function findManualGuide(state, key) {
  return (state.parts || []).find(
    p => partName(p) === `region:${key}`) || null;
}

// 初期の四角 (見た目座標)。既存ガイドがあればその位置・大きさ、
// 無ければ元画像 (無ければ画面) に対する割合で顔らしい場所へ。
export function manualGuideInitialRect(state, key, viewBox) {
  const type = MANUAL_GUIDE_TYPES.find(t => t.key === key)
    || MANUAL_GUIDE_TYPES[0];
  const existing = findManualGuide(state, type.key);
  if (existing) {
    const c = partVisualCenter(existing);
    const s = partVisualSize(existing);
    if (s.w > 4 && s.h > 4) {
      return { x: c.x - s.w / 2, y: c.y - s.h / 2, w: s.w, h: s.h };
    }
  }
  let box = viewBox;
  const base = baseImagePart(state);
  if (base && base.width && base.height) {
    const tl = partLocalToVisual(base, 0, 0);
    const br = partLocalToVisual(base, base.width, base.height);
    box = {
      x: Math.min(tl.x, br.x), y: Math.min(tl.y, br.y),
      w: Math.abs(br.x - tl.x), h: Math.abs(br.y - tl.y)
    };
  }
  if (!box || !(box.w > 0) || !(box.h > 0)) {
    box = { x: 0, y: 0, w: 400, h: 400 };
  }
  const w = Math.max(24, box.w * type.w);
  const h = Math.max(16, box.h * type.h);
  return {
    x: box.x + box.w * type.cx - w / 2,
    y: box.y + box.h * type.cy - h / 2,
    w, h
  };
}

function manualGuideImage(state, rect) {
  const base = baseImagePart(state);
  if (base?.image) {
    const cropped = cropGuideImage(base, rect);
    if (cropped) return cropped;
  }
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(rect.w));
    canvas.height = Math.max(1, Math.round(rect.h));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "rgba(255,95,210,.35)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null;
  }
}

// 適用本体。履歴は呼び出し側で前後1回ずつ記録する。
// 戻り値 {ok, created, guide} / {ok:false, reason}
export function applyManualGuide(state, key, rect) {
  const type = MANUAL_GUIDE_TYPES.find(t => t.key === key);
  if (!type || !rect
      || ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)
      || rect.w < 8 || rect.h < 8) {
    return { ok: false, reason: "invalid" };
  }
  if (!Array.isArray(state.parts)) state.parts = [];
  const existing = findManualGuide(state, key);
  if (existing?.locked) return { ok: false, reason: "locked" };
  if (existing) {
    // 明示適用のときだけ位置・大きさを合わせる。中心を保って
    // width/height を変え、scale/anchor/rotation は触らない。
    existing.width = rect.w
      / Math.max(0.01, Math.abs(existing.scaleX ?? 1));
    existing.height = rect.h
      / Math.max(0.01, Math.abs(existing.scaleY ?? 1));
    const c = partVisualCenter(existing);
    existing.x += (rect.x + rect.w / 2) - c.x;
    existing.y += (rect.y + rect.h / 2) - c.y;
    const img = manualGuideImage(state, rect);
    if (img) existing.image = img;
    existing.guideManual = true;
    existing.visible = true;
    return { ok: true, created: false, guide: existing };
  }
  const nextId = Math.max(0, ...state.parts.map(
    p => Number(String(p.id).match(/part_(\d+)/)?.[1] || 0))) + 1;
  const guide = {
    id: `part_${nextId}`,
    name: `region:${key}`,
    image: manualGuideImage(state, rect),
    x: rect.x, y: rect.y,
    width: rect.w, height: rect.h,
    rotation: 0, scaleX: 1, scaleY: 1,
    visible: true, locked: false, opacity: 0.55,
    parentId: null, meshId: null, deformerIds: [],
    category: "ガイド",
    autoGenerated: "manual-guide",
    guideManual: true,
    createdAt: Date.now()
  };
  state.parts.push(guide);
  return { ok: true, created: true, guide };
}

// 手動ガイド編集オーバーレイ。プレビューは画面上の四角だけで、
// 適用するまで state は変わらない。
export function showManualGuideEditor(state, opts = {}) {
  if (typeof document === "undefined") return false;
  document.getElementById("manualGuideEditor")?.remove();
  const canvas = state.canvas || document.getElementById("live2dCanvas");
  const view = canvas?.getBoundingClientRect?.()
    || { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const zoom = state.zoom || 1, panX = state.panX || 0, panY = state.panY || 0;
  const sx = x => view.left + x * zoom + panX;
  const sy = y => view.top + y * zoom + panY;
  const visibleBox = {
    x: (0 - view.left - panX) / zoom,
    y: (0 - view.top - panY) / zoom,
    w: innerWidth / zoom, h: innerHeight / zoom
  };
  let currentKey = MANUAL_GUIDE_TYPES.some(t => t.key === opts.key)
    ? opts.key : "eye0";
  let rect = manualGuideInitialRect(state, currentKey, visibleBox);

  const root = document.createElement("div");
  root.id = "manualGuideEditor";
  root.style.cssText = "position:fixed;inset:0;z-index:2147483000;"
    + "pointer-events:none;font-family:sans-serif";

  const chips = document.createElement("div");
  chips.style.cssText = "position:absolute;left:50%;"
    + "top:calc(108px + env(safe-area-inset-top));"
    + "transform:translateX(-50%);pointer-events:auto;display:flex;"
    + "gap:6px;flex-wrap:wrap;justify-content:center;max-width:96vw";
  const chipByKey = {};
  for (const t of MANUAL_GUIDE_TYPES) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.dataset.guideKey = t.key;
    chip.style.cssText = "min-height:44px;padding:8px 14px;"
      + "border-radius:999px;border:1px solid #e7a8d2;background:#fff;"
      + "color:#333;font-size:14px;font-weight:700";
    chip.addEventListener("click", () => {
      currentKey = t.key;
      rect = manualGuideInitialRect(state, currentKey, visibleBox);
      refresh();
    });
    chipByKey[t.key] = chip;
    chips.appendChild(chip);
  }

  const box = document.createElement("div");
  box.setAttribute("role", "button");
  box.setAttribute("aria-label", "ガイドの四角 (ドラッグで移動)");
  box.style.cssText = "position:absolute;border:3px solid rgba(255,95,210,.95);"
    + "background:rgba(255,95,210,.14);border-radius:8px;"
    + "pointer-events:auto;touch-action:none;cursor:grab;"
    + "user-select:none;-webkit-user-select:none;box-sizing:border-box";
  const label = document.createElement("div");
  label.style.cssText = "position:absolute;left:50%;top:-34px;"
    + "transform:translateX(-50%);background:rgba(255,95,210,.95);"
    + "color:#fff;font-size:13px;font-weight:700;padding:5px 12px;"
    + "border-radius:999px;white-space:nowrap;pointer-events:none";
  const handle = document.createElement("div");
  handle.setAttribute("role", "button");
  handle.setAttribute("aria-label", "ガイドの大きさ (ドラッグで拡縮)");
  handle.style.cssText = "position:absolute;right:-22px;bottom:-22px;"
    + "width:44px;height:44px;border-radius:50%;background:#fff;"
    + "border:3px solid rgba(255,95,210,.95);color:#ff5fd2;"
    + "display:flex;align-items:center;justify-content:center;"
    + "font-size:18px;font-weight:700;touch-action:none;cursor:nwse-resize";
  handle.textContent = "↘";
  box.append(label, handle);

  const bar = document.createElement("div");
  bar.style.cssText = "position:absolute;left:50%;"
    + "bottom:calc(12px + env(safe-area-inset-bottom));"
    + "transform:translateX(-50%);pointer-events:auto;"
    + "background:rgba(255,255,255,.97);border-radius:16px;"
    + "padding:12px 14px;box-shadow:0 6px 24px rgba(0,0,0,.25);"
    + "display:flex;gap:8px;align-items:center;max-width:94vw;"
    + "flex-wrap:wrap;justify-content:center";
  const note = document.createElement("span");
  note.style.cssText = "font-size:13px;color:#333;width:100%;text-align:center";
  const mkSlider = (text) => {
    const wrap = document.createElement("label");
    wrap.style.cssText = "display:flex;align-items:center;gap:6px;"
      + "font-size:13px;color:#333;min-height:44px";
    const input = document.createElement("input");
    input.type = "range";
    input.min = "16"; input.max = "800"; input.step = "1";
    input.style.cssText = "width:110px;min-height:44px";
    wrap.append(text, input);
    return { wrap, input };
  };
  const widthSlider = mkSlider("横");
  const heightSlider = mkSlider("縦");
  const cancel = document.createElement("button");
  cancel.type = "button"; cancel.textContent = "キャンセル";
  const apply = document.createElement("button");
  apply.type = "button"; apply.textContent = "適用";
  for (const b of [cancel, apply]) {
    b.style.cssText = "font-size:15px;padding:10px 18px;min-height:44px;"
      + "border-radius:999px;border:1px solid #e7a8d2;background:#fff;color:#333";
  }
  apply.style.background = "#ff5fd2"; apply.style.color = "#fff";
  bar.append(note, widthSlider.wrap, heightSlider.wrap, cancel, apply);

  const clampRect = () => {
    rect.w = Math.min(2000, Math.max(16, rect.w));
    rect.h = Math.min(2000, Math.max(16, rect.h));
    const cx = Math.min(visibleBox.x + visibleBox.w - 8,
      Math.max(visibleBox.x + 8, rect.x + rect.w / 2));
    const cy = Math.min(visibleBox.y + visibleBox.h - 8,
      Math.max(visibleBox.y + 8, rect.y + rect.h / 2));
    rect.x = cx - rect.w / 2;
    rect.y = cy - rect.h / 2;
  };
  const refresh = () => {
    clampRect();
    const type = MANUAL_GUIDE_TYPES.find(t => t.key === currentKey);
    const existing = findManualGuide(state, currentKey);
    const locked = !!existing?.locked;
    for (const t of MANUAL_GUIDE_TYPES) {
      const g = findManualGuide(state, t.key);
      chipByKey[t.key].textContent = t.label
        + (g ? (g.locked ? " 🔒" : " ✓") : "");
      const active = t.key === currentKey;
      chipByKey[t.key].style.background = active ? "#ff5fd2" : "#fff";
      chipByKey[t.key].style.color = active ? "#fff" : "#333";
    }
    box.style.left = `${sx(rect.x)}px`;
    box.style.top = `${sy(rect.y)}px`;
    box.style.width = `${Math.max(24, rect.w * zoom)}px`;
    box.style.height = `${Math.max(24, rect.h * zoom)}px`;
    box.style.borderColor = locked ? "#999" : "rgba(255,95,210,.95)";
    label.textContent = type.label
      + (locked ? " 🔒固定中" : existing ? " (既存を調整)" : " (新規)");
    widthSlider.input.value = String(Math.round(rect.w));
    heightSlider.input.value = String(Math.round(rect.h));
    widthSlider.input.disabled = locked;
    heightSlider.input.disabled = locked;
    apply.disabled = locked;
    apply.style.opacity = locked ? "0.5" : "1";
    note.textContent = locked
      ? "🔒固定中のガイドは動かせません。パーツ一覧で固定を外してね"
      : "四角をドラッグで移動、↘で大きさ変更。適用するまで変わりません";
  };
  const drag = (el, onMove) => {
    el.addEventListener("pointerdown", ev => {
      ev.preventDefault();
      ev.stopPropagation();
      el.setPointerCapture?.(ev.pointerId);
      const startX = ev.clientX, startY = ev.clientY;
      const orig = { ...rect };
      const move = e2 => {
        onMove(orig, (e2.clientX - startX) / zoom,
          (e2.clientY - startY) / zoom);
        refresh();
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  };
  drag(box, (orig, dx, dy) => { rect.x = orig.x + dx; rect.y = orig.y + dy; });
  drag(handle, (orig, dx, dy) => {
    rect.w = orig.w + dx; rect.h = orig.h + dy;
  });
  widthSlider.input.addEventListener("input", () => {
    const cx = rect.x + rect.w / 2;
    rect.w = Number(widthSlider.input.value) || rect.w;
    rect.x = cx - rect.w / 2;
    refresh();
  });
  heightSlider.input.addEventListener("input", () => {
    const cy = rect.y + rect.h / 2;
    rect.h = Number(heightSlider.input.value) || rect.h;
    rect.y = cy - rect.h / 2;
    refresh();
  });
  cancel.addEventListener("click", () => root.remove());
  apply.addEventListener("click", () => {
    const existing = findManualGuide(state, currentKey);
    if (existing?.locked) { refresh(); return; }
    recordHistory(state);
    const result = applyManualGuide(state, currentKey, { ...rect });
    if (!result.ok) {
      note.textContent = result.reason === "locked"
        ? "🔒固定中のガイドは動かせません"
        : "ガイドを作れませんでした";
      return;
    }
    recordHistory(state);
    state.showRegionGuides = true;
    state.selectedPartId = result.guide.id;
    state.refreshPartList?.();
    state.requestRender?.();
    root.remove();
    opts.onApplied?.(result);
  });
  root.append(chips, box, bar);
  document.body.appendChild(root);
  refresh();
  return true;
}

// ✋手動ガイドボタンを host へ冪等に置く。
export function ensureManualGuideButton(state, host, opts = {}) {
  if (!host || typeof document === "undefined") return null;
  const id = opts.id || "manualGuideButton";
  const existing = document.getElementById?.(id)
    || host.querySelector?.(`#${id}`);
  if (existing) {
    existing.hidden = false;
    if (existing.style) existing.style.display = "";
    return existing;
  }
  const button = document.createElement("button");
  button.id = id;
  button.type = "button";
  if (opts.className) button.className = opts.className;
  button.textContent = "✋ 顔ガイドを自分で作る";
  button.style.minHeight = "44px";
  button.addEventListener("click", () => {
    showManualGuideEditor(state, {
      onApplied: result => {
        const type = MANUAL_GUIDE_TYPES.find(
          t => `region:${t.key}` === result.guide.name);
        opts.onResult?.(result);
        if (opts.alert !== false && typeof alert === "function") {
          alert(`${type?.label || ""}ガイドを`
            + (result.created ? "作りました" : "合わせました")
            + "。Undoで戻せます。");
        }
      }
    });
  });
  host.appendChild(button);
  return button;
}
