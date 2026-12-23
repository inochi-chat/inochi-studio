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
  ["headwear", "帽子"], ["cat", "未分類"],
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

// ---------- 自動命名 ----------
function guessName(part, sheetW, sheetH) {
  const w = part.x1 - part.x0 + 1;
  const h = part.y1 - part.y0 + 1;

  const rw = w / sheetW;
  const rh = h / sheetH;
  const aspect = w / h;

  if (rw > 0.22 && rh > 0.5) return "body";

  if (
    w >= 55 && w <= 110 &&
    h >= 55 && h <= 120 &&
    aspect > 0.75 && aspect < 1.25
  ) return "face";

  if (
    w >= 90 && h >= 90 &&
    aspect > 0.8 && aspect < 1.25 &&
    rw < 0.2
  ) return "expression:smile";

  const gold = (part.gold || 0) / part.area;
  const dark = (part.dark || 0) / part.area;
  const skin = (part.skin || 0) / part.area;
  const pink = (part.pink || 0) / part.area;

  if (
    w >= 14 && w <= 45 &&
    h >= 6 && h <= 24 &&
    aspect >= 1.2 && pink > 0.15
  ) return "mouth";

  if (
    w <= 60 && h <= 55 &&
    aspect > 0.7 && aspect < 2 &&
    w >= 18 && h >= 12 &&
    (gold > 0.08 || dark > 0.25)
  ) return "irides-l";

  if (skin > 0.45 && w >= 45 && h >= 45) {
    return "face";
  }

  if (
    w >= 14 && w <= 40 &&
    h >= 8 && h <= 22 &&
    aspect >= 1.1
  ) return "mouth";

  if (
    w >= 50 && w <= 110 &&
    h >= 45 && h <= 110 &&
    aspect > 0.9
  ) return "ears-l";

  if (h > w * 1.6 && h >= 90) return "tail";

  if (
    w >= 70 && h >= 70 &&
    aspect > 0.6 && aspect < 1.6 &&
    part.y0 < sheetH * 0.45
  ) return "front hair";

  return "その他";
}

export function assignNames(parts, sheetW, sheetH) {
  const names = new Map();
  const info = parts.map(part => {
    const w = part.x1 - part.x0 + 1;
    const h = part.y1 - part.y0 + 1;

    return {
      part, w, h,
      aspect: w / h,
      cx: (part.x0 + part.x1) / 2,
      cy: (part.y0 + part.y1) / 2,
      skin: (part.skin || 0) / part.area,
      dark: (part.dark || 0) / part.area,
      gold: (part.gold || 0) / part.area,
      pink: (part.pink || 0) / part.area
    };
  });

  const usedCount = {};

  const setName = (it, base) => {
    usedCount[base] = (usedCount[base] || 0) + 1;

    names.set(
      it.part.id,
      usedCount[base] > 1 && !base.startsWith("expression:")
        ? "expression:smile"
        : base
    );
  };

  const pairUp = (candidates, leftName, rightName) => {
    const sorted = [...candidates].sort(
      (a, b) => a.cy - b.cy || a.cx - b.cx
    );

    const taken = new Set();

    for (const a of sorted) {
      if (taken.has(a) || names.has(a.part.id)) continue;

      const b = sorted.find(o =>
        o !== a &&
        !taken.has(o) &&
        !names.has(o.part.id) &&
        Math.abs(o.cy - a.cy) < Math.max(a.h, o.h) * 0.8 &&
        Math.abs(o.w - a.w) < Math.max(a.w, o.w) * 0.45 &&
        Math.abs(o.cx - a.cx) > a.w * 0.8
      );

      if (b) {
        const [l, r] = a.cx < b.cx ? [a, b] : [b, a];

        setName(l, leftName);
        setName(r, rightName);

        taken.add(a);
        taken.add(b);
      }
    }
  };

  const eyeLike = info.filter(it =>
    it.w >= 18 && it.w <= 60 &&
    it.h >= 12 && it.h <= 55 &&
    it.aspect > 0.7 && it.aspect < 2 &&
    (it.gold > 0.08 || it.dark > 0.25)
  );

  pairUp(eyeLike, "irides-l", "irides-r");

  const browLike = info.filter(it =>
    it.w >= 20 && it.w <= 70 &&
    it.h >= 4 && it.h <= 18 &&
    it.aspect > 2.2 && it.dark > 0.3
  );

  pairUp(browLike, "eyebrow-l", "eyebrow-r");

  const earLike = info.filter(it =>
    it.w >= 45 && it.w <= 130 &&
    it.h >= 45 && it.h <= 130 &&
    it.aspect > 0.7 && it.aspect < 1.4 &&
    it.pink > 0.05
  );

  pairUp(earLike, "ears-l", "ears-r");

  for (const it of info) {
    if (names.has(it.part.id)) continue;

    const base = guessName(it.part, sheetW, sheetH);

    usedCount[base] = (usedCount[base] || 0) + 1;

    names.set(
      it.part.id,
      usedCount[base] > 1 &&
      !base.startsWith("expression:") &&
      base !== "その他"
        ? ["face", "mouth", "irides-l", "irides-r"].includes(base)
          ? "expression:smile"
          : "その他"
        : base
    );
  }

  return names;
}

