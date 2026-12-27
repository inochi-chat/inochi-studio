// =========================
// 🪄 タップでパーツ分け（パーツ分け×自動選択）
// イラストをタップすると、自動選択（魔法の杖）で色の近い
// 範囲が広がって、そのままパーツにできる。
// ・タップ追加／引く、許容差スライダー、縁に吸着
// ・位置と色から名前・カテゴリを推測
// ・作るとき下地を自動塗り足し（動かしても穴が開かない）
// ・選択の取り消し、プレビュー表示
// =========================

import { createPart } from "../parts/part-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";
import {
  wandSelect, growShrink, featherSelection, colorDistance
} from "./select-tools-core.js?v=10100";
import { inpaintData } from "./inpaint.js?v=10100";

// ---------- 純粋ロジック（テスト可能） ----------

// 選択の追加／引き算
export function combineSelection(base, added, mode = "add") {
  const out = new Uint8Array(base);
  for (let p = 0; p < out.length; p++) {
    if (mode === "subtract") {
      if (added[p] > 127) out[p] = 0;
    } else if (added[p] > out[p]) {
      out[p] = added[p];
    }
  }
  return out;
}

// 縁に吸着: 選択の外側1〜2pxで、色が選択内の平均に近く
// 透明でないピクセルを取り込む（線画の内側まで届かせる）
export function edgeSnapSelection(selection, data, width, height,
  rounds = 2) {
  let current = new Uint8Array(selection);
  // 選択内の平均色
  let r = 0, g = 0, b = 0, count = 0;
  for (let p = 0; p < width * height; p++) {
    if (current[p] > 127 && data[p * 4 + 3] > 16) {
      r += data[p * 4]; g += data[p * 4 + 1]; b += data[p * 4 + 2];
      count++;
    }
  }
  if (!count) return current;
  r /= count; g /= count; b /= count;
  for (let round = 0; round < rounds; round++) {
    const next = new Uint8Array(current);
    let changed = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (current[p] > 127) continue;
        const near = (x > 0 && current[p - 1] > 127)
          || (x < width - 1 && current[p + 1] > 127)
          || (y > 0 && current[p - width] > 127)
          || (y < height - 1 && current[p + width] > 127);
        if (!near) continue;
        const i = p * 4;
        if (data[i + 3] < 16) continue;
        // 平均色に近い、または暗い線画色なら取り込む
        const dist = colorDistance(data[i], data[i + 1], data[i + 2],
          r, g, b);
        const dark = data[i] + data[i + 1] + data[i + 2] < 240;
        if (dist < 150 || dark) { next[p] = 255; changed++; }
      }
    }
    current = next;
    if (!changed) break;
  }
  return current;
}

export function selectionBounds(selection, width, height) {
  let minX = width, minY = height, maxX = -1, maxY = -1, count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (selection[y * width + x] > 127) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        count++;
      }
    }
  }
  if (!count) return null;
  return { minX, minY, maxX, maxY, count,
    w: maxX - minX + 1, h: maxY - minY + 1 };
}

export function selectionAverageColor(selection, data, width, height) {
  let r = 0, g = 0, b = 0, count = 0;
  for (let p = 0; p < width * height; p++) {
    if (selection[p] > 127 && data[p * 4 + 3] > 16) {
      r += data[p * 4]; g += data[p * 4 + 1]; b += data[p * 4 + 2];
      count++;
    }
  }
  if (!count) return { r: 128, g: 128, b: 128 };
  return { r: r / count, g: g / count, b: b / count };
}

// 位置（相対0〜1）と大きさ・色から名前を推測
export function guessPartName(bounds, width, height, color) {
  const cx = (bounds.minX + bounds.maxX) / 2 / width;
  const cy = (bounds.minY + bounds.maxY) / 2 / height;
  const relW = bounds.w / width, relH = bounds.h / height;
  const side = cx < 0.5 ? "l" : "r";
  const sideLabel = cx < 0.5 ? "左" : "右";
  const skin = color.r > 200 && color.g > 150 && color.b > 120
    && color.r >= color.g && color.g >= color.b;
  if (cy < 0.14 && relW < 0.4 && (cx < 0.35 || cx > 0.65)) {
    return { label: `${sideLabel}耳`, name: `ears-${side}`,
      category: "耳" };
  }
  if (cy < 0.30 && relW > 0.35) {
    return { label: "前髪", name: "front hair", category: "前髪" };
  }
  if (cy >= 0.10 && cy < 0.38 && relW < 0.25 && relH < 0.18
    && cx > 0.2 && cx < 0.8) {
    return { label: `${sideLabel}目`, name: `irides-${side}`,
      category: "虹彩" };
  }
  if (cy >= 0.22 && cy < 0.52 && cx > 0.35 && cx < 0.65
    && relW < 0.3 && relH < 0.14) {
    return skin
      ? { label: "顔", name: "face", category: "顔" }
      : { label: "口", name: "mouth", category: "口" };
  }
  if (cy < 0.45 && skin && relW >= 0.25) {
    return { label: "顔", name: "face", category: "顔" };
  }
  if (cx > 0.62 && cy > 0.45 && relH > relW * 1.2) {
    return { label: "しっぽ", name: "tail", category: "しっぽ" };
  }
  if (cy > 0.55 && skin) {
    return { label: "脚", name: "legs", category: "体" };
  }
  if (cy > 0.40) {
    return { label: "体・服", name: "body", category: "体" };
  }
  return { label: "パーツ", name: "part", category: "その他" };
}

// 選択範囲を切り取ったRGBAを作る（縁ぼかし込み）
export function extractPartPixels(data, width, height, selection,
  feather = 1) {
  const bounds = selectionBounds(selection, width, height);
  if (!bounds) return null;
  const mask = feather > 0
    ? featherSelection(selection, width, height, feather)
    : selection;
  const out = new Uint8ClampedArray(bounds.w * bounds.h * 4);
  for (let y = 0; y < bounds.h; y++) {
    for (let x = 0; x < bounds.w; x++) {
      const sp = (bounds.minY + y) * width + (bounds.minX + x);
      const dp = y * bounds.w + x;
      out[dp * 4] = data[sp * 4];
      out[dp * 4 + 1] = data[sp * 4 + 1];
      out[dp * 4 + 2] = data[sp * 4 + 2];
      out[dp * 4 + 3] = Math.round(data[sp * 4 + 3] * mask[sp] / 255);
    }
  }
  return { pixels: out, bounds };
}

// ---------- UI ----------
function toast(message) {
  let el = document.getElementById("featureToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "featureToast";
    el.className = "feature-toast";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 2800);
}

function imageCanvas(image, maxSide = 1400) {
  const w0 = image.naturalWidth || image.width;
  const h0 = image.naturalHeight || image.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w0 * scale));
  canvas.height = Math.max(1, Math.round(h0 * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const NAME_CHOICES = [
  ["前髪", "front hair", "前髪"], ["後ろ髪", "back hair", "後ろ髪"],
  ["顔", "face", "顔"], ["左目", "irides-l", "虹彩"],
  ["右目", "irides-r", "虹彩"], ["口", "mouth", "口"],
  ["左耳", "ears-l", "耳"], ["右耳", "ears-r", "耳"],
  ["体・服", "body", "体"], ["左袖", "sleeve-l", "体"],
  ["右袖", "sleeve-r", "体"], ["手", "hands", "体"],
  ["脚", "legs", "体"], ["しっぽ", "tail", "しっぽ"],
  ["花飾り", "headwear", "その他"], ["猫", "cat", "その他"],
  ["パーツ", "part", "その他"]
];

function openPartWand(state) {
  const parts = (state.parts || []).filter(p => p.image
    && !String(p.name || "").startsWith("region:")
    && !String(p.name || "").startsWith("expression:"));
  if (!parts.length) { toast("先にイラストを読み込んでね"); return; }
  let basePart = parts.find(p => p.id === state.selectedPartId)
    || [...parts].sort((a, b) =>
      b.width * b.height - a.width * a.height)[0];

  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🪄 タップでパーツ分け</h2>
      <p class="feature-note">分けたい所をタップすると、色の近い範囲が
      自動で選ばれます。足りなければ何回かタップ、はみ出したら
      「引く」でタップしてね。</p>
      <label class="feature-note">元パーツ
        <select class="pw-base" style="width:100%;min-height:44px"></select>
      </label>
      <div class="feature-canvas-wrap">
        <canvas class="feature-canvas pw-canvas"
          style="touch-action:none;max-width:100%"></canvas>
      </div>
      <div class="feature-grid">
        <button type="button" class="pw-add">➕ 追加タップ</button>
        <button type="button" class="pw-sub">➖ 引くタップ</button>
        <button type="button" class="pw-undo">↶ 選択を戻す</button>
        <button type="button" class="pw-clear">選択クリア</button>
      </div>
      <label class="feature-note">色の許容差
        <span class="pw-tol-val">28</span>
        <input type="range" class="pw-tol" min="4" max="80" value="28"
          style="width:100%">
      </label>
      <label class="feature-note">
        <input type="checkbox" class="pw-snap" checked>
        縁に吸着（線の内側まで取り込む）
      </label>
      <label class="feature-note">
        <input type="checkbox" class="pw-inpaint" checked>
        下地を塗り足す（動かしても穴が開かない）
      </label>
      <label class="feature-note">パーツ名（自動推測）
        <select class="pw-name" style="width:100%;min-height:44px">
          ${NAME_CHOICES.map(([label, name, category], i) =>
            `<option value="${i}">${label}（${name}）</option>`).join("")}
        </select>
      </label>
      <p class="feature-note pw-status">まだ選ばれてません</p>
      <div class="feature-grid">
        <button type="button" class="pw-create">✨ この範囲でパーツを作る</button>
        <button type="button" class="feature-close">閉じる</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  const $ = sel => modal.querySelector(sel);
  const baseSelect = $(".pw-base");
  for (const part of parts) {
    const option = document.createElement("option");
    option.value = part.id;
    option.textContent = part.name || part.id;
    if (part.id === basePart.id) option.selected = true;
    baseSelect.appendChild(option);
  }

  let source = null, imageData = null;
  let selection = null, historyStack = [], seeds = [];
  let mode = "add";
  const canvas = $(".pw-canvas");
  const ctx = canvas.getContext("2d");

  function loadBase() {
    source = imageCanvas(basePart.image);
    canvas.width = source.width;
    canvas.height = source.height;
    imageData = source.getContext("2d", { willReadFrequently: true })
      .getImageData(0, 0, source.width, source.height);
    selection = new Uint8Array(source.width * source.height);
    historyStack = [];
    seeds = [];
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // 市松（透明チェック）
    const cell = Math.max(8, Math.round(canvas.width / 24));
    for (let y = 0; y < canvas.height / cell; y++) {
      for (let x = 0; x < canvas.width / cell; x++) {
        ctx.fillStyle = (x + y) % 2 ? "#f6dbe4" : "#ffffff";
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    ctx.drawImage(source, 0, 0);
    if (selection) {
      const overlay = document.createElement("canvas");
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      const octx = overlay.getContext("2d");
      const img = octx.createImageData(canvas.width, canvas.height);
      for (let p = 0; p < selection.length; p++) {
        if (selection[p] > 127) {
          img.data[p * 4] = 255;
          img.data[p * 4 + 1] = 90;
          img.data[p * 4 + 2] = 160;
          img.data[p * 4 + 3] = 130;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.drawImage(overlay, 0, 0);
    }
    updateStatus();
  }

  function updateStatus() {
    const bounds = selection
      ? selectionBounds(selection, canvas.width, canvas.height) : null;
    if (!bounds) {
      $(".pw-status").textContent = "まだ選ばれてません";
      return;
    }
    const ratio = Math.round(bounds.count
      / (canvas.width * canvas.height) * 100);
    const color = selectionAverageColor(selection, imageData.data,
      canvas.width, canvas.height);
    const guess = guessPartName(bounds, canvas.width, canvas.height,
      color);
    const idx = NAME_CHOICES.findIndex(c => c[1] === guess.name);
    if (idx >= 0) $(".pw-name").value = String(idx);
    $(".pw-status").textContent =
      `選択中: 全体の約${ratio}% ／ 推測「${guess.label}」`;
  }

  function applySeed(seed) {
    const tol = Number($(".pw-tol").value);
    let region = wandSelect(imageData.data, canvas.width, canvas.height,
      seed.x, seed.y, tol, true);
    if ($(".pw-snap").checked && seed.mode === "add") {
      region = edgeSnapSelection(region, imageData.data,
        canvas.width, canvas.height, 2);
    }
    selection = combineSelection(selection, region, seed.mode);
  }

  function rerunSeeds() {
    selection = new Uint8Array(canvas.width * canvas.height);
    for (const seed of seeds) applySeed(seed);
    draw();
  }

  canvas.addEventListener("pointerdown", event => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * canvas.width;
    const y = (event.clientY - rect.top) / rect.height * canvas.height;
    historyStack.push({ selection: new Uint8Array(selection),
      seeds: [...seeds] });
    if (historyStack.length > 20) historyStack.shift();
    const seed = { x, y, mode };
    seeds.push(seed);
    applySeed(seed);
    draw();
  });

  function setMode(next) {
    mode = next;
    $(".pw-add").style.outline = mode === "add" ? "3px solid #ff7fab" : "";
    $(".pw-sub").style.outline =
      mode === "subtract" ? "3px solid #ff7fab" : "";
  }
  $(".pw-add").addEventListener("click", () => setMode("add"));
  $(".pw-sub").addEventListener("click", () => setMode("subtract"));
  setMode("add");

  $(".pw-tol").addEventListener("input", event => {
    $(".pw-tol-val").textContent = event.target.value;
    if (seeds.length) rerunSeeds();
  });
  $(".pw-snap").addEventListener("change", () => {
    if (seeds.length) rerunSeeds();
  });
  $(".pw-undo").addEventListener("click", () => {
    const prev = historyStack.pop();
    if (!prev) { toast("戻す選択がありません"); return; }
    selection = prev.selection;
    seeds = prev.seeds;
    draw();
  });
  $(".pw-clear").addEventListener("click", () => {
    historyStack.push({ selection: new Uint8Array(selection),
      seeds: [...seeds] });
    selection = new Uint8Array(canvas.width * canvas.height);
    seeds = [];
    draw();
  });
  baseSelect.addEventListener("change", () => {
    basePart = parts.find(p => p.id === baseSelect.value) || basePart;
    loadBase();
  });

  $(".pw-create").addEventListener("click", () => {
    const extracted = extractPartPixels(imageData.data,
      canvas.width, canvas.height, selection, 1);
    if (!extracted) { toast("先にタップして範囲を選んでね"); return; }
    const { pixels, bounds } = extracted;
    const partCanvas = document.createElement("canvas");
    partCanvas.width = bounds.w;
    partCanvas.height = bounds.h;
    partCanvas.getContext("2d").putImageData(
      new ImageData(pixels, bounds.w, bounds.h), 0, 0);
    const [label, name, category] =
      NAME_CHOICES[Number($(".pw-name").value)] || NAME_CHOICES.at(-1);
    // 元パーツ上の位置へ換算
    const sx = basePart.width / canvas.width;
    const sy = basePart.height / canvas.height;

    recordHistory(state);
    if ($(".pw-inpaint").checked) {
      try {
        const under = new ImageData(
          new Uint8ClampedArray(imageData.data),
          canvas.width, canvas.height);
        const mask = growShrink(selection, canvas.width, canvas.height, 2);
        inpaintData(under.data, canvas.width, canvas.height, mask, 1);
        const underCanvas = document.createElement("canvas");
        underCanvas.width = canvas.width;
        underCanvas.height = canvas.height;
        underCanvas.getContext("2d").putImageData(under, 0, 0);
        basePart.image = underCanvas;
      } catch (error) {
        console.warn("下地の塗り足しに失敗", error);
      }
    }
    const created = createPart(state, {
      name,
      image: partCanvas,
      x: basePart.x + bounds.minX * sx,
      y: basePart.y + bounds.minY * sy,
      width: bounds.w * sx,
      height: bounds.h * sy
    });
    created.category = category;
    state.refreshPartList?.();
    state.requestRender?.();
    toast(`「${label}」パーツを作りました（↶で戻せます）`);
    // 続けて次のパーツを分けられるよう選択だけクリア
    selection = new Uint8Array(canvas.width * canvas.height);
    seeds = [];
    historyStack = [];
    // 下地が変わったので元画像を読み直す
    const keepName = $(".pw-name").value;
    loadBase();
    $(".pw-name").value = keepName;
  });

  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());
  loadBase();
}

export function initializePartWand(state) {
  const attach = () => {
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid || grid.querySelector("[data-part-wand]")) return false;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.partWand = "1";
    button.textContent = "🪄 タップでパーツ分け";
    button.title = "自動選択でタップした範囲をパーツにする";
    button.addEventListener("click", () => openPartWand(state));
    const regions = grid.querySelector('[data-feature="regions"]');
    if (regions?.nextSibling) grid.insertBefore(button, regions.nextSibling);
    else grid.appendChild(button);
    return true;
  };
  if (attach()) return;
  const observer = new MutationObserver(() => {
    if (attach()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 15000);
}
