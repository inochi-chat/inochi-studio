// =========================
// パーツシート切り出し
// ChatGPTなどが作った「パーツが並んだシート画像」を
// 白背景除去＋連結成分で切り分け、名前を付けて
// スタジオのパーツとして追加する。全部端末内で処理。
// main.js に2行足すだけ:
//   import { initializeSheetSlicer } from "./ui/sheet-slicer.js?v=1400";
//   initializeSheetSlicer(state);
// =========================

import { createPart } from "../parts/part-manager.js";

const NAME_OPTIONS = [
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
  ["expression:smile", "顔"], ["expression:closed", "顔"],
  ["expression:troubled", "顔"], ["expression:surprise", "顔"]
];
const CATEGORY_OF = Object.fromEntries(NAME_OPTIONS);

function toast(message) {
  let el = document.getElementById("sheetSlicerToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "sheetSlicerToast";
    el.className = "sheet-slicer-toast";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 3000);
}

// ---------- 検出（白背景除去＋連結成分） ----------
// 白っぽい画素を縁から flood-fill して背景にし、
// 残りを細らせて（くっついた橋を切る）→近接マージ分だけ
// 膨らませてラベル付けし、全画素を最寄りラベルへ割り当てる。
export function detectSheetParts(imageData, options = {}) {
  const { width: w, height: h, data } = imageData;
  let white = options.white ?? 232;        // 白の強さ（小さいほど強く消す）
  const merge = options.merge ?? 2;        // くっつき許容
  const minArea = options.minArea ?? 150;  // 最小サイズ
  const bridge = options.bridge ?? 2;      // 橋を切る強さ（細らせる回数）
  if (options.adaptive) {
    // 縁の色から背景の明るさを推定してしきい値を自動調整
    const mins = [];
    const sample = i => mins.push(Math.min(
      data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
    for (let x = 0; x < w; x += 7) { sample(x); sample((h - 1) * w + x); }
    for (let y = 0; y < h; y += 7) { sample(y * w); sample(y * w + w - 1); }
    mins.sort((a, b) => a - b);
    const border = mins[Math.floor(mins.length / 2)] || 255;
    white = Math.max(200, Math.min(white, border - 6));
  }
  const n = w * h;
  const whiteish = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
    if (mn >= white && mx - mn <= 22) whiteish[i] = 1;
  }
  // 縁からつながる白だけ背景（内部の白い服・白目は残る）
  const bg = new Uint8Array(n);
  const stack = [];
  const seed = i => { if (whiteish[i] && !bg[i]) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (y > 0) seed(i - w);
    if (y < h - 1) seed(i + w);
  }
  let fg = new Uint8Array(n);
  for (let i = 0; i < n; i++) fg[i] = bg[i] ? 0 : 1;

  const morph = (src, dilate) => {
    const out = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (dilate) {
        out[i] = (src[i] || (x > 0 && src[i - 1]) || (x < w - 1 && src[i + 1])
          || (y > 0 && src[i - w]) || (y < h - 1 && src[i + w])) ? 1 : 0;
      } else {
        out[i] = (src[i] && x > 0 && src[i - 1] && x < w - 1 && src[i + 1]
          && y > 0 && src[i - w] && y < h - 1 && src[i + w]) ? 1 : 0;
      }
    }
    return out;
  };
  let core = fg;
  for (let k = 0; k < bridge; k++) core = morph(core, false);
  for (let k = 0; k < merge; k++) core = morph(core, true);

  // ラベル付け（8近傍）
  const label = new Int32Array(n);
  let count = 0;
  for (let s = 0; s < n; s++) {
    if (!core[s] || label[s]) continue;
    count++;
    const st = [s]; label[s] = count;
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (core[j] && !label[j]) { label[j] = count; st.push(j); }
      }
    }
  }
  // 全前景画素を最寄りラベルへ（多始点BFS）
  const full = new Int32Array(n);
  const queue = [];
  for (let i = 0; i < n; i++) if (label[i]) { full[i] = label[i]; queue.push(i); }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % w, y = (i / w) | 0;
    const visit = j => {
      if (fg[j] && !full[j]) { full[j] = full[i]; queue.push(j); }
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
      p = { id, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
      parts.set(id, p);
    }
    const x = i % w, y = (i / w) | 0;
    p.area++;
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    p.sumR = (p.sumR || 0) + r; p.sumG = (p.sumG || 0) + g;
    p.sumB = (p.sumB || 0) + b;
    if (r > 200 && g > 150 && g < 215 && b > 130 && b < 200) p.skin = (p.skin || 0) + 1;
    if (r < 70 && g < 70 && b < 80) p.dark = (p.dark || 0) + 1;
    if (r > 150 && g > 90 && g < 170 && b < 90) p.gold = (p.gold || 0) + 1;
    if (r > 180 && g > 90 && g < 160 && b > 110 && b < 190) p.pink = (p.pink || 0) + 1;
    if (x < p.x0) p.x0 = x;
    if (x > p.x1) p.x1 = x;
    if (y < p.y0) p.y0 = y;
    if (y > p.y1) p.y1 = y;
  }
  return {
    label: full, bg,
    parts: [...parts.values()]
      .filter(p => p.area >= minArea)
      .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
  };
}

// 名前の自動推測（大きさ・形から。外れたらドロップダウンで直せる）
function guessName(part, sheetW, sheetH) {
  const w = part.x1 - part.x0 + 1, h = part.y1 - part.y0 + 1;
  const rw = w / sheetW, rh = h / sheetH, aspect = w / h;
  if (rw > 0.22 && rh > 0.5) return "body";            // 立ち絵全体など
  if (w >= 55 && w <= 110 && h >= 55 && h <= 120
      && aspect > 0.75 && aspect < 1.25) return "face"; // 顔の差分
  if (w >= 90 && h >= 90 && aspect > 0.8 && aspect < 1.25
      && rw < 0.2) return "expression:smile";          // 表情ヘッド
  const gold = (part.gold || 0) / part.area;
  const dark = (part.dark || 0) / part.area;
  const skin = (part.skin || 0) / part.area;
  const pink = (part.pink || 0) / part.area;
  if (w >= 14 && w <= 45 && h >= 6 && h <= 24 && aspect >= 1.2
      && pink > 0.15) return "mouth";                  // ピンクの口
  if (w <= 60 && h <= 55 && aspect > 0.7 && aspect < 2.0
      && w >= 18 && h >= 12 && (gold > 0.08 || dark > 0.25))
    return "irides-l";                                 // 目らしい
  if (skin > 0.45 && w >= 45 && h >= 45) return "face"; // 肌色の顔
  if (w >= 14 && w <= 40 && h >= 8 && h <= 22
      && aspect >= 1.1) return "mouth";                // 口らしい
  if (w >= 50 && w <= 110 && h >= 45 && h <= 110
      && aspect > 0.9) return "ears-l";                // 耳らしい
  if (h > w * 1.6 && h >= 90) return "tail";
  if (w >= 70 && h >= 70 && aspect > 0.6 && aspect < 1.6
      && part.y0 < sheetH * 0.45) return "front hair";
  return "その他";
}

// 名前の自動推測（色・位置・ペア判定込み）
export function assignNames(parts, sheetW, sheetH) {
  const names = new Map();
  const info = parts.map(part => {
    const w = part.x1 - part.x0 + 1, h = part.y1 - part.y0 + 1;
    return { part, w, h, aspect: w / h,
      cx: (part.x0 + part.x1) / 2, cy: (part.y0 + part.y1) / 2,
      skin: (part.skin || 0) / part.area,
      dark: (part.dark || 0) / part.area,
      gold: (part.gold || 0) / part.area,
      pink: (part.pink || 0) / part.area };
  });
  const usedCount = {};
  const setName = (it, base) => {
    usedCount[base] = (usedCount[base] || 0) + 1;
    // 同じ名前が2個目以降は表情差分として扱う
    names.set(it.part.id,
      usedCount[base] > 1 && !base.startsWith("expression:")
        ? "expression:smile" : base);
  };
  // ペア判定: 同じくらいの大きさ・高さで左右に並ぶもの
  const pairUp = (candidates, leftName, rightName) => {
    const sorted = [...candidates].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
    const taken = new Set();
    for (const a of sorted) {
      if (taken.has(a) || names.has(a.part.id)) continue;
      const b = sorted.find(o => o !== a && !taken.has(o)
        && !names.has(o.part.id)
        && Math.abs(o.cy - a.cy) < Math.max(a.h, o.h) * 0.8
        && Math.abs(o.w - a.w) < Math.max(a.w, o.w) * 0.45
        && Math.abs(o.cx - a.cx) > a.w * 0.8);
      if (b) {
        const [l, r] = a.cx < b.cx ? [a, b] : [b, a];
        setName(l, leftName); setName(r, rightName);
        taken.add(a); taken.add(b);
      }
    }
  };
  const eyeLike = info.filter(it => it.w >= 18 && it.w <= 60
    && it.h >= 12 && it.h <= 55 && it.aspect > 0.7 && it.aspect < 2.0
    && (it.gold > 0.08 || it.dark > 0.25));
  pairUp(eyeLike, "irides-l", "irides-r");
  const browLike = info.filter(it => it.w >= 20 && it.w <= 70
    && it.h >= 4 && it.h <= 18 && it.aspect > 2.2 && it.dark > 0.3);
  pairUp(browLike, "eyebrow-l", "eyebrow-r");
  const earLike = info.filter(it => it.w >= 45 && it.w <= 130
    && it.h >= 45 && it.h <= 130 && it.aspect > 0.7 && it.aspect < 1.4
    && it.pink > 0.05);
  pairUp(earLike, "ears-l", "ears-r");
  for (const it of info) {
    if (names.has(it.part.id)) continue;
    names.set(it.part.id, guessName(it.part, sheetW, sheetH));
    const base = names.get(it.part.id);
    usedCount[base] = (usedCount[base] || 0) + 1;
    if (usedCount[base] > 1 && !base.startsWith("expression:")
        && base !== "その他") {
      // 顔・口・目の重複は表情差分、それ以外はその他
      names.set(it.part.id,
        ["face", "mouth", "irides-l", "irides-r"].includes(base)
          ? "expression:smile" : "その他");
    }
  }
  return names;
}

// パーツ1個を透明PNGキャンバスに切り出す（縁は白さで半透明に）
function cutPartCanvas(source, detected, part) {
  const w = part.x1 - part.x0 + 1, h = part.y1 - part.y0 + 1;
  const src = source.getContext("2d", { willReadFrequently: true })
    .getImageData(part.x0, part.y0, w, h);
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const ctx = out.getContext("2d");
  const img = ctx.createImageData(w, h);
  const sw = source.width;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = (part.y0 + y) * sw + (part.x0 + x);
    const di = (y * w + x) * 4;
    if (detected.label[si] !== part.id) continue;
    img.data[di] = src.data[di];
    img.data[di + 1] = src.data[di + 1];
    img.data[di + 2] = src.data[di + 2];
    const mn = Math.min(src.data[di], src.data[di + 1], src.data[di + 2]);
    img.data[di + 3] = mn > 245 ? 0 : mn > 228 ? 140 : 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

// ---------- モーダル ----------
function openSlicerModal(state) {
  const modal = document.createElement("div");
  modal.className = "sheet-slicer-modal";
  modal.innerHTML = `
    <div class="sheet-slicer-card">
      <h2>🧩 パーツシートを切り出す</h2>
      <p class="sheet-slicer-note">パーツが並んだシート画像を選ぶと、
      白背景を消して1個ずつ切り分けます。名前を確認して
      「選んだパーツを追加」を押してね。配置はあとでドラッグ調整できます。</p>
      <label class="sheet-slicer-file">📷 シート画像を選ぶ
        <input type="file" accept="image/*" hidden>
      </label>
      <div class="sheet-slicer-sliders" hidden>
        <label>最小サイズ <input type="range" data-opt="minArea"
          min="30" max="1200" step="10" value="150"><span>150</span></label>
        <label>くっつき許容 <input type="range" data-opt="merge"
          min="0" max="8" step="1" value="2"><span>2</span></label>
        <label>白の強さ <input type="range" data-opt="white"
          min="200" max="252" step="1" value="232"><span>232</span></label>
        <label>橋を切る強さ <input type="range" data-opt="bridge"
          min="0" max="4" step="1" value="2"><span>2</span></label>
        <label class="sheet-slicer-check">
          <input type="checkbox" class="sheet-slicer-adaptive" checked>
          背景の白さを自動調整</label>
        <div class="sheet-slicer-bulk">
          <button type="button" data-bulk="all">全部選ぶ</button>
          <button type="button" data-bulk="none">全部外す</button>
          <button type="button" data-bulk="invert">反転</button>
          <button type="button" data-bulk="big">大きいものだけ</button>
          <button type="button" data-bulk="rename">名前の頭に付ける</button>
          <button type="button" data-bulk="delete">選んだものを一覧から消す</button>
        </div>
        <div class="sheet-slicer-bulk">
          <label>並び順
            <select class="sheet-slicer-sort">
              <option value="pos">位置順</option>
              <option value="size">大きい順</option>
              <option value="name">名前順</option>
            </select></label>
          <label>配置
            <select class="sheet-slicer-arrange">
              <option value="sheet">シートの位置のまま</option>
              <option value="grid">格子に並べる</option>
            </select></label>
        </div>
      </div>
      <p class="sheet-slicer-status"></p>
      <div class="sheet-slicer-grid"></div>
      <div class="sheet-slicer-actions">
        <button type="button" class="sheet-slicer-add" disabled>選んだパーツを追加</button>
        <button type="button" class="sheet-slicer-add-all" disabled>全部追加</button>
        <button type="button" class="sheet-slicer-zip" disabled>PNG ZIPで書き出し</button>
        <button type="button" class="sheet-slicer-close">閉じる</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const fileInput = modal.querySelector("input[type=file]");
  const sliders = modal.querySelector(".sheet-slicer-sliders");
  const status = modal.querySelector(".sheet-slicer-status");
  const grid = modal.querySelector(".sheet-slicer-grid");
  const addBtn = modal.querySelector(".sheet-slicer-add");
  const addAllBtn = modal.querySelector(".sheet-slicer-add-all");
  let source = null;      // シート全体のキャンバス
  let detected = null;    // 検出結果
  let entries = [];       // {part, canvas, checkbox, select}

  const options = () => {
    const o = {};
    modal.querySelectorAll("[data-opt]").forEach(input => {
      o[input.dataset.opt] = Number(input.value);
    });
    o.adaptive = modal.querySelector(".sheet-slicer-adaptive")?.checked;
    return o;
  };

  function render() {
    if (!source) return;
    status.textContent = "切り分けています…";
    // 描画を挟んでから重い処理（スマホで固まって見えないように）
    requestAnimationFrame(() => setTimeout(() => {
      const ctx = source.getContext("2d", { willReadFrequently: true });
      const imageData = ctx.getImageData(0, 0, source.width, source.height);
      detected = detectSheetParts(imageData, options());
      const assigned = assignNames(
        detected.parts, source.width, source.height);
      entries = [];
      grid.innerHTML = "";
      for (const part of detected.parts) {
        const canvas = cutPartCanvas(source, detected, part);
        const cell = document.createElement("div");
        cell.className = "sheet-slicer-cell";
        const thumb = document.createElement("div");
        thumb.className = "sheet-slicer-thumb";
        const img = document.createElement("img");
        img.src = canvas.toDataURL("image/png");
        img.alt = "";
        thumb.appendChild(img);
        const row = document.createElement("label");
        row.className = "sheet-slicer-row";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = part.area >= 300;
        const size = document.createElement("span");
        size.textContent =
          `${part.x1 - part.x0 + 1}×${part.y1 - part.y0 + 1}`;
        row.append(checkbox, size);
        const select = document.createElement("select");
        for (const [name] of NAME_OPTIONS) {
          const opt = document.createElement("option");
          opt.value = name;
          opt.textContent = name;
          select.appendChild(opt);
        }
        select.value = assigned.get(part.id) || "その他";
        cell.append(thumb, row, select);
        grid.appendChild(cell);
        entries.push({ part, canvas, checkbox, select, cell });
      }
      status.textContent =
        `${detected.parts.length}個のパーツが見つかりました。`
        + "名前とチェックを確認してね。";
      addBtn.disabled = addAllBtn.disabled = zipBtn.disabled
        = entries.length === 0;
    }, 30));
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      source = document.createElement("canvas");
      source.width = Math.round(image.naturalWidth * scale);
      source.height = Math.round(image.naturalHeight * scale);
      source.getContext("2d").drawImage(image, 0, 0, source.width, source.height);
      sliders.hidden = false;
      render();
    };
    image.onerror = () => toast("画像を読み込めませんでした");
    image.src = url;
  });

  let debounce = null;
  sliders.addEventListener("input", event => {
    const input = event.target.closest("[data-opt]");
    if (!input) return;
    input.nextElementSibling.textContent = input.value;
    clearTimeout(debounce);
    debounce = setTimeout(render, 350);
  });

  const zipBtn = modal.querySelector(".sheet-slicer-zip");
  const sortSelect = modal.querySelector(".sheet-slicer-sort");
  sortSelect.addEventListener("change", () => {
    const mode = sortSelect.value;
    const sorted = [...entries].sort((a, b) => {
      if (mode === "size") return b.part.area - a.part.area;
      if (mode === "name") return a.select.value
        .localeCompare(b.select.value);
      return a.part.y0 - b.part.y0 || a.part.x0 - b.part.x0;
    });
    for (const e of sorted) grid.appendChild(e.cell);
  });
  modal.querySelector(".sheet-slicer-adaptive")
    .addEventListener("change", render);
  sliders.addEventListener("click", event => {
    const action = event.target.closest("[data-bulk]")?.dataset.bulk;
    if (!action) return;
    if (action === "all") entries.forEach(e => e.checkbox.checked = true);
    if (action === "none") entries.forEach(e => e.checkbox.checked = false);
    if (action === "invert") entries.forEach(
      e => e.checkbox.checked = !e.checkbox.checked);
    if (action === "big") entries.forEach(
      e => e.checkbox.checked = e.part.area >= 1500);
    if (action === "rename") {
      const prefix = prompt("名前の頭に付ける文字（例: hanabi-）", "");
      if (!prefix) return;
      for (const e of entries.filter(x => x.checkbox.checked)) {
        const opt = document.createElement("option");
        opt.value = prefix + e.select.value;
        opt.textContent = opt.value;
        e.select.appendChild(opt);
        e.select.value = opt.value;
      }
      toast("名前を変更しました");
    }
    if (action === "delete") {
      const before = entries.length;
      entries = entries.filter(e => {
        if (e.checkbox.checked) { e.cell.remove(); return false; }
        return true;
      });
      toast(`${before - entries.length}個を一覧から消しました`);
    }
  });

  // ZIP書き出し（無圧縮ZIPを端末内で生成）
  async function exportZip() {
    const list = entries.filter(e => e.checkbox.checked);
    if (!list.length) { toast("書き出すパーツを選んでね"); return; }
    const enc = new TextEncoder();
    const files = [];
    const used = new Map();
    list.forEach((e, i) => {
      let name = e.select.value.replace(/[\\/:*?"<>|]/g, "_");
      const seen = used.get(name) || 0;
      used.set(name, seen + 1);
      if (seen) name = `${name}-${seen + 1}`;
      files.push({ name: `${String(i + 1).padStart(2, "0")}_${name}.png`,
        canvas: e.canvas,
        meta: { name: e.select.value, x: e.part.x0, y: e.part.y0,
          width: e.canvas.width, height: e.canvas.height } });
    });
    const blobs = [];
    for (const f of files) {
      blobs.push({ name: f.name,
        data: new Uint8Array(await new Promise(res =>
          f.canvas.toBlob(async b =>
            res(await b.arrayBuffer()), "image/png"))) });
    }
    blobs.push({ name: "parts.json", data: enc.encode(JSON.stringify({
      format: "inochi-sheet-parts", version: 1,
      parts: files.map(f => ({ file: f.name, ...f.meta }))
    }, null, 2)) });
    const crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    const crc32 = bytes => {
      let c = 0xFFFFFFFF;
      for (const byte of bytes) c = crcTable[(c ^ byte) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    };
    const chunks = [], central = [];
    let offset = 0;
    for (const f of blobs) {
      const nameBytes = enc.encode(f.name);
      const crc = crc32(f.data);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true);
      head.setUint32(14, crc, true);
      head.setUint32(18, f.data.length, true);
      head.setUint32(22, f.data.length, true);
      head.setUint16(26, nameBytes.length, true);
      chunks.push(new Uint8Array(head.buffer), nameBytes, f.data);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, f.data.length, true);
      cen.setUint32(24, f.data.length, true);
      cen.setUint16(28, nameBytes.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);
      offset += 30 + nameBytes.length + f.data.length;
    }
    const centralSize = central.reduce((s, c) => s + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, blobs.length, true);
    end.setUint16(10, blobs.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    const zip = new Blob([...chunks, ...central,
      new Uint8Array(end.buffer)], { type: "application/zip" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zip);
    a.download = "sheet-parts.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`${list.length}個をZIPで書き出しました`);
  }
  zipBtn.addEventListener("click", exportZip);

  function addEntries(list) {
    if (!list.length) { toast("追加するパーツを選んでね"); return; }
    const scale = Math.min(1, 1200 / source.width);
    const arrange = modal.querySelector(".sheet-slicer-arrange")?.value;
    let gx = 20, gy = 20, rowH = 0;
    const used = new Map();
    for (const entry of list) {
      let name = entry.select.value;
      if (name === "その他") name = "sheet part";
      const seen = (used.get(name) || 0)
        + (state.parts || []).filter(p => p.name.startsWith(name)).length;
      used.set(name, (used.get(name) || 0) + 1);
      if (seen > 0 && !name.startsWith("expression:")) {
        name = `${name} ${seen + 1}`;
      }
      let px = entry.part.x0 * scale, py = entry.part.y0 * scale;
      if (arrange === "grid") {
        const pw = entry.canvas.width * scale;
        const ph = entry.canvas.height * scale;
        if (gx + pw > 1180) { gx = 20; gy += rowH + 16; rowH = 0; }
        px = gx; py = gy;
        gx += pw + 16;
        rowH = Math.max(rowH, ph);
      }
      const created = createPart(state, {
        name,
        image: entry.canvas,
        x: px,
        y: py,
        width: entry.canvas.width * scale,
        height: entry.canvas.height * scale
      });
      created.category = CATEGORY_OF[entry.select.value] || "未分類";
    }
    state.refreshPartList?.();
    state.requestRender?.();
    modal.remove();
    toast(`${list.length}個のパーツを追加しました。`
      + "配置を整えたら⚙️自動セットアップ→🚀ワンタップ完成へ");
  }
  addBtn.addEventListener("click", () =>
    addEntries(entries.filter(e => e.checkbox.checked)));
  addAllBtn.addEventListener("click", () => addEntries(entries));
  modal.querySelector(".sheet-slicer-close")
    .addEventListener("click", () => modal.remove());
}

export function initializeSheetSlicer(state) {
  if (document.getElementById("sheetSlicerButton")) return;
  const panel = document.getElementById("featuresAllPanel")
    || document.getElementById("featurePack");
  const button = document.createElement("button");
  button.type = "button";
  button.id = "sheetSlicerButton";
  button.textContent = "🧩 パーツシートを切り出す";
  button.addEventListener("click", () => openSlicerModal(state));
  if (panel) panel.appendChild(button);
  else document.body.appendChild(button);
}
