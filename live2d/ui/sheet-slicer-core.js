// =========================
// パーツシート切り出し：検出・自動命名（純粋ロジック）
// sheet-slicer.js から分割。DOMには触れない。
// =========================

export const NAME_OPTIONS = [
  ["その他", "未分類"],
  ["front hair", "前髪"], ["back hair", "後ろ髪"],
  ["face", "顔"],
  ["eyewhite-l", "白目"], ["eyewhite-r", "白目"],
  ["irides-l", "虹彩"], ["irides-r", "虹彩"],
  ["eyelash-l", "まつ毛"], ["eyelash-r", "まつ毛"],
  ["eyebrow-l", "眉"], ["eyebrow-r", "眉"],
  ["mouth", "口"], ["mouth open", "口"],
  ["ears-l", "耳"], ["ears-r", "耳"],
  ["neck", "首"], ["body", "体"], ["tail", "しっぽ"],
  ["headwear", "帽子"], ["headwear-l", "帽子"], ["headwear-r", "帽子"],
  ["ornament", "帽子"], ["ornament-l", "帽子"], ["ornament-r", "帽子"],
  ["sleeve-l", "上半身の服"], ["sleeve-r", "上半身の服"],
  ["clothes", "上半身の服"], ["skirt", "下半身の服"],
  ["hand-l", "その他"], ["hand-r", "その他"],
  ["leg-l", "脚"], ["leg-r", "脚"],
  ["shoe-l", "靴"], ["shoe-r", "靴"],
  ["ribbon", "帽子"], ["side hair", "横髪"],
  ["cat", "その他"], ["figure", "体"],
  ["expression:smile", "顔"],
  ["expression:closed", "顔"],
  ["expression:troubled", "顔"],
  ["expression:surprise", "顔"]
];

export const CATEGORY_OF = Object.fromEntries(NAME_OPTIONS);

// ---------- パーツ検出 ----------
export function detectSheetParts(imageData, options = {}) {
  const { width: w, height: h, data } = imageData;

  let white = options.white ?? 232;
  const merge = options.merge ?? 2;
  const minArea = options.minArea ?? 150;
  const bridge = options.bridge ?? 2;

  const n = w * h;

  if (!w || !h || n > 8000000) {
    throw new Error("画像サイズが大きすぎます");
  }

  if (options.adaptive) {
    const samples = [];

    const sample = i => {
      samples.push(Math.min(
        data[i * 4],
        data[i * 4 + 1],
        data[i * 4 + 2]
      ));
    };

    for (let x = 0; x < w; x += 7) {
      sample(x);
      sample((h - 1) * w + x);
    }

    for (let y = 0; y < h; y += 7) {
      sample(y * w);
      sample(y * w + w - 1);
    }

    samples.sort((a, b) => a - b);

    const border =
      samples[Math.floor(samples.length / 2)] || 255;

    white = Math.max(200, Math.min(white, border - 6));
  }

  const whiteish = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];

    const mn = Math.min(r, g, b);
    const mx = Math.max(r, g, b);

    if (mn >= white && mx - mn <= 22) {
      whiteish[i] = 1;
    }
  }

  // 外側からつながる白だけを背景にする
  const bg = new Uint8Array(n);
  const stack = [];

  const seed = i => {
    if (whiteish[i] && !bg[i]) {
      bg[i] = 1;
      stack.push(i);
    }
  };

  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }

  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }

  while (stack.length) {
    const i = stack.pop();
    const x = i % w;
    const y = (i / w) | 0;

    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (y > 0) seed(i - w);
    if (y < h - 1) seed(i + w);
  }

  const fg = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    fg[i] = bg[i] ? 0 : 1;
  }

  const morph = (src, dilate) => {
    const out = new Uint8Array(n);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;

        if (dilate) {
          out[i] = (
            src[i] ||
            (x > 0 && src[i - 1]) ||
            (x < w - 1 && src[i + 1]) ||
            (y > 0 && src[i - w]) ||
            (y < h - 1 && src[i + w])
          ) ? 1 : 0;
        } else {
          out[i] = (
            src[i] &&
            x > 0 && src[i - 1] &&
            x < w - 1 && src[i + 1] &&
            y > 0 && src[i - w] &&
            y < h - 1 && src[i + w]
          ) ? 1 : 0;
        }
      }
    }

    return out;
  };

  let core = fg;

  for (let k = 0; k < bridge; k++) {
    core = morph(core, false);
  }

  for (let k = 0; k < merge; k++) {
    core = morph(core, true);
  }

  // 連結成分のラベル付け
  const label = new Int32Array(n);
  let count = 0;

  for (let s = 0; s < n; s++) {
    if (!core[s] || label[s]) continue;

    count++;

    const st = [s];
    label[s] = count;

    while (st.length) {
      const i = st.pop();
      const x = i % w;
      const y = (i / w) | 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;

          if (
            nx < 0 || ny < 0 ||
            nx >= w || ny >= h
          ) continue;

          const j = ny * w + nx;

          if (core[j] && !label[j]) {
            label[j] = count;
            st.push(j);
          }
        }
      }
    }
  }

  // 元の前景画素を最寄りのラベルに割り当てる
  const full = new Int32Array(n);
  const queue = [];

  for (let i = 0; i < n; i++) {
    if (label[i]) {
      full[i] = label[i];
      queue.push(i);
    }
  }

  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % w;
    const y = (i / w) | 0;

    const visit = j => {
      if (fg[j] && !full[j]) {
        full[j] = full[i];
        queue.push(j);
      }
    };

    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (y > 0) visit(i - w);
    if (y < h - 1) visit(i + w);
  }

  const parts = new Map();

  for (let i = 0; i < n; i++) {
    const id = full[i];
    if (!id) continue;

    let p = parts.get(id);

    if (!p) {
      p = {
        id,
        area: 0,
        x0: w,
        y0: h,
        x1: 0,
        y1: 0
      };

      parts.set(id, p);
    }

    const x = i % w;
    const y = (i / w) | 0;

    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];

    p.area++;
    p.sumR = (p.sumR || 0) + r;
    p.sumG = (p.sumG || 0) + g;
    p.sumB = (p.sumB || 0) + b;

    if (r > 200 && g > 150 && g < 215 && b > 130 && b < 200) {
      p.skin = (p.skin || 0) + 1;
    }

    if (r < 70 && g < 70 && b < 80) {
      p.dark = (p.dark || 0) + 1;
    }

    if (r > 150 && g > 90 && g < 170 && b < 90) {
      p.gold = (p.gold || 0) + 1;
    }

    if (r > 180 && g > 90 && g < 160 && b > 110 && b < 190) {
      p.pink = (p.pink || 0) + 1;
    }

    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);

    if (mn > 205 && mx - mn < 30) p.white = (p.white || 0) + 1;
    if (r > 140 && r > g * 1.45 && r > b * 1.35) p.red = (p.red || 0) + 1;
    if (g > 90 && g > r * 1.25 && g > b * 1.15) p.green = (p.green || 0) + 1;
    if (b > 90 && b > r * 1.3 && b > g * 1.15) p.blue = (p.blue || 0) + 1;
    if (r > 70 && r < 175 && g > 40 && g < 120 && b < 90 && r > g && g > b) {
      p.brown = (p.brown || 0) + 1;
    }
    if (mx - mn > 70 && mx > 90) p.colorful = (p.colorful || 0) + 1;
    if (r > 215 && g > 175 && g < 225 && b > 160 && b < 215) {
      p.lightSkin = (p.lightSkin || 0) + 1;
    }

    p.sumX = (p.sumX || 0) + x;
    p.sumY = (p.sumY || 0) + y;

    p.x0 = Math.min(p.x0, x);
    p.x1 = Math.max(p.x1, x);
    p.y0 = Math.min(p.y0, y);
    p.y1 = Math.max(p.y1, y);
  }

  return {
    label: full,
    bg,
    parts: [...parts.values()]
      .filter(p => p.area >= minArea)
      .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
  };
}

// ---------- 自動命名（パーツ認識） ----------
// 色の割合・形・シートに対する相対サイズから候補をスコア付けし、
// 確信度と理由、左右ペア、完成形（立ち絵）判定まで返す。
const clamp01 = v => Math.max(0, Math.min(1, v));
// x が [lo,hi] の中なら1、外れるほど0に近づく
const band = (x, lo, hi, soft = 0.5) => {
  if (x >= lo && x <= hi) return 1;
  const d = x < lo ? (lo - x) / Math.max(lo, 1e-6) : (x - hi) / Math.max(hi, 1e-6);
  return clamp01(1 - d / soft);
};
const over = (x, lo, span = 0.3) => clamp01((x - lo) / span + 0.5);
const under = (x, hi, span = 0.3) => clamp01((hi - x) / span + 0.5);

function featuresOf(part, sheetW, sheetH) {
  const w = part.x1 - part.x0 + 1;
  const h = part.y1 - part.y0 + 1;
  const a = Math.max(1, part.area);
  const f = name => (part[name] || 0) / a;
  return {
    part, w, h,
    rw: w / sheetW, rh: h / sheetH,
    aspect: w / h,
    fill: a / (w * h),
    areaRatio: a / (sheetW * sheetH),
    cx: (part.x0 + part.x1) / 2 / sheetW,
    cy: (part.y0 + part.y1) / 2 / sheetH,
    skin: f("skin") + f("lightSkin") * 0.8,
    dark: f("dark"), gold: f("gold"), pink: f("pink"),
    white: f("white"), red: f("red"), green: f("green"),
    blue: f("blue"), brown: f("brown"), colorful: f("colorful"),
    meanR: (part.sumR || 0) / a, meanG: (part.sumG || 0) / a, meanB: (part.sumB || 0) / a
  };
}

// 各パーツ種のスコア（0..1）と理由
function scoreKinds(t) {
  const S = {};
  const add = (name, score, reason) => {
    if (!S[name] || score > S[name].score) S[name] = { name, score: clamp01(score), reason };
  };
  const small = band(t.rw, 0.012, 0.055) * band(t.rh, 0.012, 0.09);
  const medium = band(t.rw, 0.04, 0.14) * band(t.rh, 0.05, 0.24);
  const large = over(t.rw, 0.07, 0.1) * over(t.rh, 0.1, 0.15);

  // 完成形（立ち絵・全身）
  add("figure",
    over(t.rh, 0.5, 0.25) * band(t.rw, 0.08, 0.34) *
    over(t.skin + t.dark + t.colorful, 0.35, 0.4),
    "縦に大きく全身が入っている");
  // 表情ヘッド（髪＋顔＋飾り）
  add("expression:smile",
    band(t.rw, 0.065, 0.16) * band(t.rh, 0.1, 0.3) *
    over(t.dark, 0.18, 0.3) * over(t.skin, 0.04, 0.15) *
    over(t.colorful, 0.06, 0.2),
    "髪と顔と飾りが一緒の頭");
  // 顔
  add("face",
    over(t.skin + t.white * 0.55, 0.38, 0.35) * band(t.aspect, 0.65, 1.35) *
    band(t.rw, 0.035, 0.11) * band(t.rh, 0.06, 0.2) * over(t.fill, 0.55, 0.3) *
    under(t.dark, 0.22, 0.25),
    "肌色が多く丸い");
  // 虹彩
  add("irides-l",
    small * band(t.aspect, 0.7, 1.9) *
    Math.max(over(t.gold, 0.035, 0.16), over(t.colorful, 0.16, 0.3)) *
    over(t.dark, 0.06, 0.25) * under(t.skin, 0.55, 0.3),
    "小さく瞳の色と黒目がある");
  // 白目
  add("eyewhite-l",
    band(t.rw, 0.012, 0.04) * band(t.rh, 0.01, 0.05) * band(t.aspect, 1.0, 2.6) * over(t.white, 0.35, 0.4) *
    under(t.skin, 0.4, 0.3),
    "小さく白が主体");
  // まつ毛（細い弧）
  add("eyelash-l",
    band(t.rw, 0.02, 0.07) * band(t.rh, 0.008, 0.045) *
    over(t.aspect, 1.7, 1.4) * over(t.dark + t.brown, 0.16, 0.3) *
    under(t.fill, 0.62, 0.3),
    "細く横長で濃い弧");
  // 眉
  add("eyebrow-l",
    band(t.rw, 0.018, 0.065) * band(t.rh, 0.006, 0.035) *
    over(t.aspect, 1.8, 1.6) * over(t.dark + t.brown, 0.14, 0.28) *
    over(t.skin + t.white, 0.18, 0.35),
    "とても細く横長");
  // 口
  add("mouth",
    band(t.rw, 0.014, 0.06) * band(t.rh, 0.008, 0.05) *
    band(t.aspect, 1.1, 3.4) *
    Math.max(over(t.pink, 0.18, 0.35), over(t.red, 0.15, 0.3)) *
    under(t.dark, 0.45, 0.3),
    "小さく横長で唇の色");
  // 耳（猫耳：黒＋ピンク内側）
  add("ears-l",
    band(t.rw, 0.035, 0.12) * band(t.rh, 0.05, 0.18) *
    band(t.aspect, 0.6, 1.6) * over(t.pink, 0.035, 0.14) *
    over(t.dark, 0.18, 0.35),
    "黒とピンクの三角");
  // 前髪／後ろ髪／横髪
  const hairScore = over(t.dark, 0.3, 0.32) * under(t.colorful, 0.1, 0.16) *
    under(t.red, 0.035, 0.08) * under(t.skin, 0.16, 0.2);
  add("front hair", hairScore * band(t.rw, 0.055, 0.17) * band(t.aspect, 0.75, 1.9) * over(t.fill, 0.45, 0.3),
    "黒くて横に広い髪");
  add("back hair", hairScore * band(t.rw, 0.055, 0.17) * band(t.aspect, 0.6, 1.3) * over(t.rh, 0.13, 0.15),
    "黒くて大きく縦にも長い髪");
  add("side hair", hairScore * band(t.rw, 0.018, 0.07) * under(t.aspect, 0.75, 0.4) * over(t.rh, 0.08, 0.12),
    "黒くて細長い髪の束");
  // しっぽ（細長く曲がる黒）
  add("tail",
    over(t.dark, 0.34, 0.32) * under(t.colorful, 0.12, 0.18) *
    Math.max(under(t.aspect, 0.42, 0.3), over(t.aspect, 2.4, 1.8)) *
    over(Math.max(t.rw, t.rh), 0.09, 0.12) * under(t.fill, 0.62, 0.3),
    "黒くて細長く曲がっている");
  // 黒猫
  add("cat",
    over(t.dark, 0.36, 0.32) * under(t.red, 0.06, 0.1) * band(t.rw, 0.035, 0.13) * band(t.rh, 0.06, 0.24) *
    band(t.aspect, 0.55, 1.5) * over(t.fill, 0.52, 0.3) *
    Math.max(over(t.gold, 0.008, 0.05), over(t.pink, 0.01, 0.06), 0.45),
    "黒くて詰まっていて目や耳の色がある");
  // 髪飾り・花
  add("ornament",
    over(t.colorful, 0.26, 0.36) * over(t.gold + t.green + t.red, 0.1, 0.3) * band(t.rw, 0.018, 0.13) * band(t.rh, 0.03, 0.26) *
    under(t.skin, 0.3, 0.3) * under(t.dark, 0.55, 0.3),
    "色鮮やかな花や飾り");
  // 服・袖・スカート
  const cloth = over(t.red + t.colorful, 0.07, 0.2) *
    Math.max(over(t.dark + t.red, 0.3, 0.4), over(t.colorful, 0.16, 0.32)) *
    under(t.skin, 0.32, 0.3);
  add("clothes", cloth * large * band(t.aspect, 0.55, 1.7), "大きく服の色と柄");
  add("sleeve-l", cloth * band(t.rw, 0.04, 0.14) * under(t.aspect, 0.85, 0.4) * over(t.rh, 0.12, 0.15),
    "縦長の服の袖");
  add("skirt", cloth * band(t.rw, 0.045, 0.15) * band(t.aspect, 0.7, 1.6) * band(t.rh, 0.09, 0.3),
    "服の下半分らしい形");
  add("body", over(t.rh, 0.24, 0.18) * over(t.rw, 0.07, 0.1) * band(t.aspect, 0.5, 1.6) * over(t.dark + t.red + t.skin, 0.3, 0.4),
    "大きい体のパーツ");
  // 手・脚・靴
  add("hand-l",
    over(t.skin, 0.45, 0.35) * band(t.rw, 0.016, 0.06) * band(t.rh, 0.03, 0.13) *
    band(t.aspect, 0.45, 1.2),
    "肌色で小さい手の形");
  add("leg-l",
    over(t.skin, 0.4, 0.35) * under(t.aspect, 0.62, 0.35) * over(t.rh, 0.1, 0.14) *
    band(t.rw, 0.02, 0.09),
    "肌色で縦長の脚");
  add("shoe-l",
    band(t.rw, 0.02, 0.07) * band(t.rh, 0.04, 0.16) *
    over(t.red, 0.035, 0.12) * over(t.dark + t.red, 0.24, 0.36) * under(t.aspect, 1.1, 0.5),
    "黒と赤の靴らしい");
  // リボン
  add("ribbon",
    over(t.red, 0.28, 0.4) * band(t.rw, 0.02, 0.09) * band(t.aspect, 0.8, 2.6) *
    under(t.dark, 0.5, 0.3),
    "赤が主体のリボン");
  add("neck",
    over(t.skin, 0.35, 0.35) * band(t.rw, 0.04, 0.1) * band(t.rh, 0.035, 0.09) *
    band(t.aspect, 1.1, 2.6) * 0.72,
    "肌色で横長の首");
  add("その他", 0.18, "はっきりしない");
  return Object.values(S).sort((a, b) => b.score - a.score);
}

const PAIR_KINDS = {
  "irides-l": ["irides-l", "irides-r"], "eyewhite-l": ["eyewhite-l", "eyewhite-r"],
  "eyelash-l": ["eyelash-l", "eyelash-r"], "eyebrow-l": ["eyebrow-l", "eyebrow-r"],
  "ears-l": ["ears-l", "ears-r"], "sleeve-l": ["sleeve-l", "sleeve-r"],
  "hand-l": ["hand-l", "hand-r"], "leg-l": ["leg-l", "leg-r"],
  "shoe-l": ["shoe-l", "shoe-r"], "ornament": ["ornament-l", "ornament-r"],
  "headwear": ["headwear-l", "headwear-r"]
};
const EXPRESSION_CYCLE = ["expression:smile", "expression:closed", "expression:troubled", "expression:surprise"];

export function classifyParts(parts, sheetW, sheetH) {
  const infos = parts.map(p => {
    const t = featuresOf(p, sheetW, sheetH);
    const cands = scoreKinds(t);
    return { ...t, cands, best: cands[0] };
  });

  const result = new Map();
  const used = new Map();
  let exprIndex = 0;

  const commit = (info, name, confidence, reason) => {
    result.set(info.part.id, {
      name,
      category: CATEGORY_OF[name] || "未分類",
      confidence: clamp01(confidence),
      reason,
      isFigure: name === "figure",
      candidates: info.cands.slice(0, 4).map(c => ({
        name: c.name, score: Math.round(c.score * 100) / 100
      }))
    });
    used.set(name, (used.get(name) || 0) + 1);
  };

  // 1) 左右ペア：同じ種類で大きさ・色が似て横に並ぶものを組にする
  for (const [kind, [leftName, rightName]] of Object.entries(PAIR_KINDS)) {
    const pool = infos.filter(i =>
      !result.has(i.part.id) &&
      i.cands.slice(0, 3).some(c => c.name === kind && c.score > 0.42));
    pool.sort((a, b) => b.cands.find(c => c.name === kind).score -
      a.cands.find(c => c.name === kind).score);
    const taken = new Set();
    for (const a of pool) {
      if (taken.has(a) || result.has(a.part.id)) continue;
      let bestMate = null, bestSim = 0;
      for (const b of pool) {
        if (b === a || taken.has(b) || result.has(b.part.id)) continue;
        const sizeSim = 1 - Math.abs(a.w - b.w) / Math.max(a.w, b.w) -
          Math.abs(a.h - b.h) / Math.max(a.h, b.h);
        const colorSim = 1 - (Math.abs(a.meanR - b.meanR) +
          Math.abs(a.meanG - b.meanG) + Math.abs(a.meanB - b.meanB)) / 420;
        const rowSim = 1 - Math.abs(a.cy - b.cy) / 0.12;
        const sim = sizeSim * 0.45 + colorSim * 0.35 + clamp01(rowSim) * 0.2;
        if (Math.abs(a.cx - b.cx) > 0.015 && sim > bestSim) { bestSim = sim; bestMate = b; }
      }
      if (bestMate && bestSim > 0.52) {
        const [l, r] = a.cx < bestMate.cx ? [a, bestMate] : [bestMate, a];
        const conf = Math.min(
          l.cands.find(c => c.name === kind).score,
          r.cands.find(c => c.name === kind).score) * (0.75 + bestSim * 0.35);
        commit(l, leftName, conf, "左右ペアで認識");
        commit(r, rightName, conf, "左右ペアで認識");
        taken.add(a); taken.add(bestMate);
      }
    }
  }

  // 2) 残りを確信度の高い順に確定。同名が重なる顔・頭は表情差分へ
  const rest = infos.filter(i => !result.has(i.part.id))
    .sort((a, b) => b.best.score - a.best.score);
  for (const info of rest) {
    let { name, score, reason } = info.best;
    const second = info.cands[1]?.score || 0;
    let confidence = score * (0.72 + 0.28 * clamp01((score - second) * 2.2));
    if (name === "その他") confidence = Math.min(confidence, 0.3);
    if ((used.get(name) || 0) > 0 && !name.startsWith("expression:")) {
      if (name === "face" || name === "figure") {
        name = EXPRESSION_CYCLE[exprIndex++ % EXPRESSION_CYCLE.length];
        reason = "表情差分の顔";
      } else if (name === "body") {
        const alt = info.cands.find(c => c.name !== name && c.score > 0.3);
        if (alt) { name = alt.name; confidence *= 0.85; reason = alt.reason; }
      }
    }
    commit(info, name, confidence, reason);
  }
  return result;
}

export function assignNames(parts, sheetW, sheetH) {
  const classified = classifyParts(parts, sheetW, sheetH);
  return new Map([...classified].map(([id, r]) => [id, r.name]));
}
