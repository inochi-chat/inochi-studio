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
  const white = options.white ?? 232;      // 白の強さ（小さいほど強く消す）
  const merge = options.merge ?? 2;        // くっつき許容
  const minArea = options.minArea ?? 150;  // 最小サイズ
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
  let core = morph(morph(fg, false), false); // 2px細らせて橋を切る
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
  if (w <= 45 && h <= 45 && aspect > 0.7 && aspect < 1.8
      && w >= 24 && h >= 16) return "irides-l";        // 目らしい
  if (w >= 14 && w <= 40 && h >= 8 && h <= 22
      && aspect >= 1.1) return "mouth";                // 口らしい
  if (w >= 50 && w <= 110 && h >= 45 && h <= 110
      && aspect > 0.9) return "ears-l";                // 耳らしい
  if (h > w * 1.6 && h >= 90) return "tail";
  if (w >= 70 && h >= 70 && aspect > 0.6 && aspect < 1.6
      && part.y0 < sheetH * 0.45) return "front hair";
  return "その他";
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
      </div>
      <p class="sheet-slicer-status"></p>
      <div class="sheet-slicer-grid"></div>
      <div class="sheet-slicer-actions">
        <button type="button" class="sheet-slicer-add" disabled>選んだパーツを追加</button>
        <button type="button" class="sheet-slicer-add-all" disabled>全部追加</button>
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
        select.value = guessName(part, source.width, source.height);
        cell.append(thumb, row, select);
        grid.appendChild(cell);
        entries.push({ part, canvas, checkbox, select });
      }
      status.textContent =
        `${detected.parts.length}個のパーツが見つかりました。`
        + "名前とチェックを確認してね。";
      addBtn.disabled = addAllBtn.disabled = entries.length === 0;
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

  function addEntries(list) {
    if (!list.length) { toast("追加するパーツを選んでね"); return; }
    const scale = Math.min(1, 1200 / source.width);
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
      const created = createPart(state, {
        name,
        image: entry.canvas,
        x: entry.part.x0 * scale,
        y: entry.part.y0 * scale,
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
