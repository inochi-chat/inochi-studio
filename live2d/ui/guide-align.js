// =========================
// ガイド自動位置合わせ (?v=7300)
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

// 純粋関数: 画素から顔・目・口・髪の位置を推定する。
// 戻り値は画像内座標 {face, eyes:[l,r]|null, mouth, hair, confidence}
export function analyzeFacePixels(data, w, h) {
  if (!data || w < 32 || h < 32) return null;
  const skin = new Uint8Array(w * h);
  const dark = new Uint8Array(w * h);
  const vivid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 180) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    // 肌: 明るく、赤みがあり、白背景 (無彩色) とは違う
    if (lum > 150 && r > g && g >= b - 6 && r - b > 14 && sat < 0.5) {
      skin[i] = 1;
    }
    if (lum < 120) dark[i] = 1;
    if (sat > 0.35 && lum < 210) vivid[i] = 1;
  }
  // 顔 = 上半分にある一番大きな肌の塊 (首・手より上を優先)
  const skinParts = components(skin, w, h)
    .filter(c => c.count > w * h * 0.004 && c.w > w * 0.08)
    .sort((a, b) => (b.count - Math.max(0, b.y - h * 0.4) * w)
      - (a.count - Math.max(0, a.y - h * 0.4) * w));
  const face = skinParts[0];
  if (!face) return null;
  // 顔の上部 (額〜目) は髪で覆われることがあるので、
  // 肌の塊の上端より少し上まで探索範囲を広げる
  const fx0 = face.x, fx1 = face.x + face.w;
  const fy0 = Math.max(0, face.y - face.h * 0.35);
  const fy1 = face.y + face.h;
  const faceW = face.w, faceH = fy1 - fy0;

  // 目: 顔上半分にある暗い/鮮やかな成分の左右ペア
  const eyeMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (dark[i] || vivid[i]) eyeMask[i] = 1;
  }
  const eyeCands = components(eyeMask, w, h).filter(c =>
    c.cx > fx0 - faceW * 0.05 && c.cx < fx1 + faceW * 0.05
    && c.cy > fy0 + faceH * 0.12 && c.cy < fy0 + faceH * 0.62
    && c.w > faceW * 0.03 && c.w < faceW * 0.34
    && c.h > faceH * 0.015 && c.h < faceH * 0.30
    && c.count > c.w * c.h * 0.25);
  let eyes = null, eyeScore = -1;
  for (let i = 0; i < eyeCands.length; i++) {
    for (let j = 0; j < eyeCands.length; j++) {
      if (i === j) continue;
      const L = eyeCands[i], R = eyeCands[j];
      if (L.cx >= R.cx) continue;
      const gap = R.cx - L.cx;
      if (gap < faceW * 0.18 || gap > faceW * 0.85) continue;
      if (Math.abs(L.cy - R.cy) > faceH * 0.10) continue;
      const sizeRatio = Math.min(L.count, R.count)
        / Math.max(L.count, R.count);
      if (sizeRatio < 0.3) continue;
      const midOff = Math.abs((L.cx + R.cx) / 2 - (fx0 + faceW / 2));
      const score = (L.count + R.count) * (0.5 + sizeRatio)
        - midOff * faceH * 0.6
        - Math.abs(L.cy - R.cy) * faceW;
      if (score > eyeScore) { eyeScore = score; eyes = [L, R]; }
    }
  }

  // 口: 目の下〜顔下部の、小さく横長の暗い/赤みのある線
  const mouthMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 180) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    if (lum > 195) continue;
    if (lum < 55 && sat < 0.25) continue; // 黒髪
    if (b > r + 12) continue;
    mouthMask[i] = 1;
  }
  const eyeBottom = eyes
    ? Math.max(eyes[0].y + eyes[0].h, eyes[1].y + eyes[1].h)
    : fy0 + faceH * 0.5;
  const mouthCands = components(mouthMask, w, h).filter(c =>
    c.cx > fx0 + faceW * 0.12 && c.cx < fx1 - faceW * 0.12
    && c.cy > eyeBottom + faceH * 0.03 && c.cy < fy1 - faceH * 0.02
    && c.w > faceW * 0.03 && c.w < faceW * 0.42
    && c.h < Math.max(6, c.w * 0.65)
    && c.w / Math.max(1, c.h) >= 1.3
    && c.count > c.w * 0.3);
  let mouth = null, mouthScore = -1;
  for (const c of mouthCands) {
    const score = c.w
      - Math.abs(c.cx - (fx0 + faceW / 2)) * 0.35
      - Math.abs(c.cy - (fy0 + faceH * 0.82)) * 0.25;
    if (score > mouthScore) { mouthScore = score; mouth = c; }
  }

  // 髪: 顔の上〜左右にある大きな暗い塊
  const hairCands = components(dark, w, h).filter(c =>
    c.count > w * h * 0.01
    && c.y < fy0 + faceH * 0.4
    && c.cx > fx0 - faceW * 0.7 && c.cx < fx1 + faceW * 0.7)
    .sort((a, b) => b.count - a.count);
  const hair = hairCands[0] || null;

  const confidence = (eyes ? 0.55 : 0) + (mouth ? 0.35 : 0)
    + (hair ? 0.1 : 0);
  return {
    face: { x: fx0, y: fy0, w: faceW, h: faceH },
    eyes, mouth, hair, confidence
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
    const scaleX = (base.image.naturalWidth || base.width) / base.width;
    const scaleY = (base.image.naturalHeight || base.height) / base.height;
    ctx.drawImage(base.image,
      (rect.x - base.x) * scaleX, (rect.y - base.y) * scaleY,
      rect.w * scaleX, rect.h * scaleY,
      0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(255,95,210,.28)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null;
  }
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
  const scale = Math.min(1, 512 / Math.max(base.width, base.height));
  const cw = Math.max(32, Math.round(base.width * scale));
  const ch = Math.max(32, Math.round(base.height * scale));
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
  if (!found || found.confidence < 0.5) {
    return { moved: 0, confidence: found?.confidence || 0,
      reason: "not-found" };
  }
  // 画像内座標 → パーツ座標
  const px = v => base.x + v / scale;
  const py = v => base.y + v / scale;
  const pw = v => v / scale;
  const targets = {};
  if (found.eyes) {
    found.eyes.forEach((eye, i) => {
      const padX = eye.w * 0.35, padY = eye.h * 0.55;
      targets[`region:eye${i}`] = {
        cx: px(eye.cx), cy: py(eye.cy),
        w: pw(eye.w + padX * 2), h: pw(eye.h + padY * 2)
      };
    });
  }
  if (found.mouth) {
    targets["region:mouth"] = {
      cx: px(found.mouth.cx), cy: py(found.mouth.cy),
      w: Math.max(pw(found.mouth.w * 1.7), pw(found.face.w * 0.10)),
      h: Math.max(pw(found.mouth.h * 2.6), pw(found.face.h * 0.045))
    };
  }
  if (found.hair) {
    targets["region:hair"] = {
      cx: px(found.hair.cx), cy: py(found.hair.cy),
      w: pw(found.hair.w), h: pw(found.hair.h)
    };
  }
  // 耳: 顔の左右端、目の高さ付近 (近似)
  const faceCx = px(found.face.x + found.face.w / 2);
  const earY = found.eyes
    ? py((found.eyes[0].cy + found.eyes[1].cy) / 2)
    : py(found.face.y + found.face.h * 0.42);
  [0, 1].forEach(i => {
    const side = i === 0 ? -1 : 1;
    targets[`region:ear${i}`] = {
      cx: faceCx + side * pw(found.face.w * 0.52),
      cy: earY - pw(found.face.h * 0.10),
      w: pw(found.face.w * 0.30), h: pw(found.face.h * 0.34)
    };
  });

  // 移動計画: ガイドの中心ずれを、対応する表情差分にも同じだけ適用。
  // 足りないガイドは検出位置に新規作成する (プリセット不要)。
  const plan = [];
  const missing = [];
  for (const [name, t] of Object.entries(targets)) {
    const guide = guides.find(g => partName(g) === name);
    if (!guide) { missing.push({ name, t }); continue; }
    const dx = t.cx - (guide.x + guide.width / 2);
    const dy = t.cy - (guide.y + guide.height / 2);
    if (Math.hypot(dx, dy) < 2) continue;
    plan.push({ guide, dx, dy, t });
  }
  if (!plan.length && !missing.length) {
    state.showRegionGuides = true;
    state.requestRender?.();
    return { moved: 0, created: 0, confidence: found.confidence,
      reason: "already-aligned" };
  }
  if (opts.auto) {
    // 自動では自信が高く、はっきりずれているときだけ
    const maxOff = plan.length
      ? Math.max(...plan.map(p => Math.hypot(p.dx, p.dy))) : Infinity;
    if (found.confidence < 0.85
        || maxOff < Math.max(10, base.width * 0.015)) {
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
    // 対応する表情差分があれば中心を検出位置へ合わせる
    const suffix = name.replace("region:", "");
    for (const part of parts) {
      const pname = partName(part);
      if (!pname.startsWith("expression:")) continue;
      const match = suffix === "mouth"
        ? /mouth/.test(pname)
        : pname.endsWith(`-${suffix}`) || pname.includes(suffix);
      if (!match) continue;
      const dx = t.cx - (part.x + part.width / 2);
      const dy = t.cy - (part.y + part.height / 2);
      if (Math.hypot(dx, dy) < 2) continue;
      part.x += dx; part.y += dy;
      if (part.autoMouthPos) {
        part.autoMouthPos.x += dx; part.autoMouthPos.y += dy;
      }
      moved++;
    }
  }
  for (const { guide, dx, dy, t } of plan) {
    guide.x += dx; guide.y += dy;
    // 目・口ガイドは大きさも検出に寄せる (中心は維持)。
    // 髪・耳は大きさを変えず中心だけ合わせる。
    if (/region:(eye|mouth)/.test(guide.name) && t.w > 4 && t.h > 4) {
      guide.x += (guide.width - t.w) / 2;
      guide.y += (guide.height - t.h) / 2;
      guide.width = t.w; guide.height = t.h;
    }
    moved++;
    const suffix = guide.name.replace("region:", "");
    for (const part of parts) {
      const name = String(part.name || "");
      if (!name.startsWith("expression:")) continue;
      const match = suffix === "mouth"
        ? /mouth/.test(name)
        : name.endsWith(`-${suffix}`) || name.includes(suffix);
      if (!match) continue;
      part.x += dx; part.y += dy;
      if (part.autoMouthPos) {
        part.autoMouthPos.x += dx; part.autoMouthPos.y += dy;
      }
      moved++;
    }
  }
  state.showRegionGuides = true;
  state.refreshPartList?.();
  state.requestRender?.();
  return { moved, created, confidence: found.confidence,
    reason: created ? "created" : "aligned" };
}
