// =========================
// 自動選択（魔法の杖）＋スポイト
// タップした所と似た色をまとめて選択して、消す・切り抜く・塗る。
// スポイトで色を拾って、塗りブラシや背景透明化に使える。
// 全部端末内で処理（無料・外部送信なし）。
// main.js に2行足すだけ:
//   import { initializeSelectTools } from "./ui/select-tools.js?v=10100";
//   initializeSelectTools(state);
// =========================

import { createPart } from "../parts/part-manager.js?v=10100";
import {
  colorDistance, wandSelect, pickColor,
  growShrink, featherSelection, transparentizeColor
} from "./select-tools-core.js?v=10100";

export {
  colorDistance, wandSelect, pickColor,
  growShrink, featherSelection, transparentizeColor
};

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
  el._timer = setTimeout(() => el.classList.remove("show"), 3200);
}

function toCanvas(image, maxSide = 1024) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- モーダル ----------
function openSelectTools(state, initialTool = "wand", handoff = null) {
  const parts = (state.parts || []).filter(part => part.image);
  if (!parts.length) {
    toast("先に画像を読み込んでね");
    return false;
  }
  let part = parts.find(p => p.id === handoff?.partId)
    || parts.find(p => p.id === state.selectedPartId)
    || parts.slice().sort(
      (a, b) => b.width * b.height - a.width * a.height)[0];

  const modal = document.createElement("div");
  modal.className = "feature-modal select-tools-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🪄 自動選択・スポイト</h2>
      <p class="feature-note">🪄でタップした所と似た色をまとめて選択。
      💧スポイトで色を拾って塗ったり、背景色を透明化できます。</p>
      <label class="feature-slider">対象パーツ
        <select class="st-part"></select>
      </label>
      <div class="feature-row st-tools">
        <button type="button" class="st-tool-wand">🪄 自動選択</button>
        <button type="button" class="st-tool-dropper">💧 スポイト</button>
        <button type="button" class="st-tool-brush">🖌 塗りブラシ</button>
      </div>
      <div class="feature-canvas-wrap st-wrap">
        <canvas class="feature-canvas st-canvas"></canvas>
        <canvas class="st-loupe" width="132" height="132"></canvas>
      </div>
      <div class="st-colorbar">
        <span class="st-swatch"></span>
        <span class="st-color-text">色未選択</span>
        <button type="button" class="st-copy">コピー</button>
      </div>
      <div class="st-history"></div>
      <label class="feature-slider">許容値（大きいほど広く選べる）
        <input type="range" class="st-tolerance" min="0" max="100" value="24">
        <span class="st-tolerance-val">24</span>
      </label>
      <label class="feature-slider">縁のぼかし
        <input type="range" class="st-feather" min="0" max="12" value="1">
        <span class="st-feather-val">1</span>
      </label>
      <div class="feature-row">
        <button type="button" class="st-mode-new active">新規</button>
        <button type="button" class="st-mode-add">＋追加</button>
        <button type="button" class="st-mode-sub">－引く</button>
        <button type="button" class="st-contiguous active">つながった範囲</button>
      </div>
      <div class="feature-row">
        <button type="button" class="st-grow">選択を広げる</button>
        <button type="button" class="st-shrink">選択を狭める</button>
        <button type="button" class="st-invert">反転</button>
        <button type="button" class="st-clear">選択クリア</button>
      </div>
      <div class="feature-row">
        <button type="button" class="st-sel-transparent">透明部分を選択</button>
        <button type="button" class="st-sel-opaque">不透明部分を選択</button>
      </div>
      <label class="feature-slider">ブラシの大きさ
        <input type="range" class="st-brush-size" min="4" max="140" value="36">
      </label>
      <label class="feature-slider">ブラシの濃さ
        <input type="range" class="st-brush-opacity" min="10" max="100" value="100">
      </label>
      <div class="feature-row">
        <button type="button" class="st-erase-sel">選択範囲を消す</button>
        <button type="button" class="st-keep-sel">残して他を消す</button>
      </div>
      <div class="feature-row">
        <button type="button" class="st-fill-sel">選択範囲を今の色で塗る</button>
        <button type="button" class="st-cut-part">新しいパーツにする</button>
      </div>
      <div class="feature-row">
        <button type="button" class="st-to-inpaint"
          style="min-height:44px;flex:1">🖌️ この選択を自動塗り足しへ</button>
      </div>
      <div class="feature-row">
        <button type="button" class="st-bg-transparent">💧拾った色を透明化（背景消し）</button>
        <button type="button" class="st-undo">↶ 戻す</button>
      </div>
      <div class="feature-row">
        <button type="button" class="st-apply">このパーツに適用</button>
        <button type="button" class="st-apply-new">新しいパーツにする</button>
      </div>
      <button type="button" class="feature-close">閉じる</button>
    </div>`;
  document.body.appendChild(modal);

  const q = sel => modal.querySelector(sel);
  const select = q(".st-part");
  for (const p of parts) {
    const option = document.createElement("option");
    option.value = p.id;
    option.textContent = p.name || "パーツ";
    select.appendChild(option);
  }
  select.value = part.id;

  const canvas = q(".st-canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const loupe = q(".st-loupe");
  const loupeCtx = loupe.getContext("2d");

  let work = null;
  let selection = null;
  let undoStack = [];
  let tool = initialTool;
  let mode = "new"; // new | add | sub
  let contiguous = true;
  let currentColor = null;
  let colorHistory = [];
  try {
    colorHistory = JSON.parse(
      localStorage.getItem("inochiColorHistory") || "[]");
  } catch { colorHistory = []; }

  const tolerance = () => Number(q(".st-tolerance").value);
  const feather = () => Number(q(".st-feather").value);

  const redraw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(work, 0, 0);
    if (!selection) return;
    // 選択範囲をピンク半透明＋白い縁取り
    const overlay = document.createElement("canvas");
    overlay.width = canvas.width;
    overlay.height = canvas.height;
    const octx = overlay.getContext("2d");
    const img = octx.createImageData(canvas.width, canvas.height);
    const w = canvas.width, h = canvas.height;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const v = selection[p];
        if (!v) continue;
        const edge = (x > 0 && !selection[p - 1])
          || (x < w - 1 && !selection[p + 1])
          || (y > 0 && !selection[p - w])
          || (y < h - 1 && !selection[p + w]);
        const i = p * 4;
        if (edge) {
          img.data[i] = 255; img.data[i + 1] = 255;
          img.data[i + 2] = 255; img.data[i + 3] = 230;
        } else {
          img.data[i] = 255; img.data[i + 1] = 60;
          img.data[i + 2] = 140;
          img.data[i + 3] = Math.round(v * 0.45);
        }
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.drawImage(overlay, 0, 0);
  };

  const loadPart = () => {
    work = toCanvas(part.image, 1024);
    canvas.width = work.width;
    canvas.height = work.height;
    selection = new Uint8Array(work.width * work.height);
    undoStack = [];
    redraw();
  };

  const snapshot = () => {
    const copy = document.createElement("canvas");
    copy.width = work.width;
    copy.height = work.height;
    copy.getContext("2d").drawImage(work, 0, 0);
    undoStack.push({ image: copy, selection: selection.slice() });
    if (undoStack.length > 12) undoStack.shift();
  };

  const workData = () => work.getContext("2d",
    { willReadFrequently: true })
    .getImageData(0, 0, work.width, work.height);
  const putWork = imageData => work.getContext("2d")
    .putImageData(imageData, 0, 0);
  const selectedCount = () =>
    selection.reduce((sum, v) => sum + (v > 0 ? 1 : 0), 0);

  // ---- 色表示・履歴 ----
  const showColor = color => {
    currentColor = color;
    const swatch = q(".st-swatch");
    if (color.a < 16) {
      swatch.style.background =
        "repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/12px 12px";
      q(".st-color-text").textContent = "透明";
    } else {
      swatch.style.background = color.hex;
      q(".st-color-text").textContent =
        `${color.hex}  RGB(${color.r}, ${color.g}, ${color.b})`
        + (color.a < 255 ? `  透明度${Math.round(color.a / 255 * 100)}%` : "");
    }
  };
  const renderHistory = () => {
    const box = q(".st-history");
    box.innerHTML = "";
    for (const color of colorHistory.slice(0, 12)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "st-history-chip";
      button.style.background = color.hex;
      button.title = color.hex;
      button.addEventListener("click", () => {
        showColor(color);
        toast(`${color.hex} を選びました`);
      });
      box.appendChild(button);
    }
  };
  const rememberColor = color => {
    if (color.a < 16) return;
    colorHistory = [color,
      ...colorHistory.filter(c => c.hex !== color.hex)].slice(0, 12);
    try {
      localStorage.setItem("inochiColorHistory",
        JSON.stringify(colorHistory));
    } catch { /* 保存できなくても続行 */ }
    renderHistory();
  };

  // ---- ツール切替 ----
  const toolButtons = {
    wand: q(".st-tool-wand"),
    dropper: q(".st-tool-dropper"),
    brush: q(".st-tool-brush")
  };
  const setTool = name => {
    tool = name;
    for (const [key, button] of Object.entries(toolButtons)) {
      button.classList.toggle("active", key === name);
    }
  };
  toolButtons.wand.addEventListener("click", () => setTool("wand"));
  toolButtons.dropper.addEventListener("click",
    () => setTool("dropper"));
  toolButtons.brush.addEventListener("click", () => setTool("brush"));

  const modeButtons = {
    new: q(".st-mode-new"), add: q(".st-mode-add"), sub: q(".st-mode-sub")
  };
  const setMode = name => {
    mode = name;
    for (const [key, button] of Object.entries(modeButtons)) {
      button.classList.toggle("active", key === name);
    }
  };
  modeButtons.new.addEventListener("click", () => setMode("new"));
  modeButtons.add.addEventListener("click", () => setMode("add"));
  modeButtons.sub.addEventListener("click", () => setMode("sub"));
  q(".st-contiguous").addEventListener("click", event => {
    contiguous = !contiguous;
    event.currentTarget.classList.toggle("active", contiguous);
    event.currentTarget.textContent = contiguous
      ? "つながった範囲" : "全体から同じ色";
  });
  q(".st-tolerance").addEventListener("input", event => {
    q(".st-tolerance-val").textContent = event.target.value;
  });
  q(".st-feather").addEventListener("input", event => {
    q(".st-feather-val").textContent = event.target.value;
  });

  select.addEventListener("change", () => {
    part = parts.find(p => p.id === select.value) || part;
    handoffToken++;
    loadPart();
    toast(`「${part.name || "パーツ"}」を対象にしました`);
  });

  // ---- キャンバス操作 ----
  const posOf = event => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * canvas.width,
      y: (event.clientY - rect.top) / rect.height * canvas.height,
      scale: canvas.width / rect.width,
      clientX: event.clientX, clientY: event.clientY, rect
    };
  };

  const showLoupe = (x, y, clientX, clientY) => {
    const zoom = 9; // 15px四方を拡大
    const half = 7;
    loupeCtx.imageSmoothingEnabled = false;
    loupeCtx.clearRect(0, 0, loupe.width, loupe.height);
    loupeCtx.fillStyle = "#fff";
    loupeCtx.fillRect(0, 0, loupe.width, loupe.height);
    loupeCtx.drawImage(work,
      x - half, y - half, half * 2 + 1, half * 2 + 1,
      0, 0, loupe.width, loupe.height);
    loupeCtx.strokeStyle = "#ff3c8c";
    loupeCtx.lineWidth = 2;
    const cell = loupe.width / (half * 2 + 1);
    loupeCtx.strokeRect(loupe.width / 2 - cell / 2,
      loupe.height / 2 - cell / 2, cell, cell);
    const wrapRect = q(".st-wrap").getBoundingClientRect();
    loupe.style.display = "block";
    loupe.style.left = `${Math.max(0, Math.min(
      wrapRect.width - loupe.width,
      clientX - wrapRect.left - loupe.width / 2))}px`;
    loupe.style.top = `${Math.max(0,
      clientY - wrapRect.top - loupe.height - 56)}px`;
  };
  const hideLoupe = () => { loupe.style.display = "none"; };

  let drawing = false;
  let lastBrush = null;

  const wandAt = (x, y) => {
    snapshot();
    const imageData = workData();
    let found = wandSelect(imageData.data, work.width, work.height,
      x, y, tolerance(), contiguous);
    if (feather() > 0) {
      found = featherSelection(found, work.width, work.height,
        feather());
    }
    if (mode === "new") {
      selection = found;
    } else if (mode === "add") {
      for (let p = 0; p < selection.length; p++) {
        selection[p] = Math.max(selection[p], found[p]);
      }
    } else {
      for (let p = 0; p < selection.length; p++) {
        selection[p] = Math.max(0, selection[p] - found[p]);
      }
    }
    redraw();
    const percent = Math.round(
      selectedCount() / selection.length * 100);
    toast(`選択しました（全体の約${percent}%）`);
  };

  const dropperAt = (x, y, clientX, clientY, remember) => {
    const imageData = workData();
    const color = pickColor(imageData.data,
      work.width, work.height, x, y);
    showColor(color);
    showLoupe(Math.round(x), Math.round(y), clientX, clientY);
    if (remember) rememberColor(color);
  };

  const brushAt = (x, y, scale) => {
    if (!currentColor || currentColor.a < 16) {
      toast("先に💧スポイトで色を拾ってね");
      return;
    }
    const wctx = work.getContext("2d");
    const size = Number(q(".st-brush-size").value) * scale;
    const opacity = Number(q(".st-brush-opacity").value) / 100;
    wctx.save();
    wctx.globalAlpha = opacity;
    wctx.strokeStyle = currentColor.hex;
    wctx.fillStyle = currentColor.hex;
    wctx.lineWidth = size;
    wctx.lineCap = "round";
    wctx.lineJoin = "round";
    wctx.beginPath();
    if (lastBrush) {
      wctx.moveTo(lastBrush.x, lastBrush.y);
      wctx.lineTo(x, y);
      wctx.stroke();
    } else {
      wctx.arc(x, y, size / 2, 0, Math.PI * 2);
      wctx.fill();
    }
    wctx.restore();
    lastBrush = { x, y };
    redraw();
  };

  canvas.addEventListener("pointerdown", event => {
    canvas.setPointerCapture(event.pointerId);
    const { x, y, scale, clientX, clientY } = posOf(event);
    if (tool === "wand") {
      wandAt(x, y);
    } else if (tool === "dropper") {
      drawing = true;
      dropperAt(x, y, clientX, clientY, false);
    } else {
      drawing = true;
      lastBrush = null;
      snapshot();
      brushAt(x, y, scale);
    }
  });
  canvas.addEventListener("pointermove", event => {
    if (!drawing) return;
    const { x, y, scale, clientX, clientY } = posOf(event);
    if (tool === "dropper") dropperAt(x, y, clientX, clientY, false);
    else if (tool === "brush") brushAt(x, y, scale);
  });
  const endPointer = event => {
    if (drawing && tool === "dropper") {
      const { x, y, clientX, clientY } = posOf(event);
      dropperAt(x, y, clientX, clientY, true);
      if (currentColor) {
        toast(currentColor.a < 16
          ? "透明な所です" : `${currentColor.hex} を拾いました`);
      }
    }
    drawing = false;
    lastBrush = null;
    hideLoupe();
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  // ---- 選択の調整 ----
  q(".st-grow").addEventListener("click", () => {
    snapshot();
    selection = growShrink(selection, work.width, work.height, 2);
    redraw();
  });
  q(".st-shrink").addEventListener("click", () => {
    snapshot();
    selection = growShrink(selection, work.width, work.height, -2);
    redraw();
  });
  q(".st-invert").addEventListener("click", () => {
    snapshot();
    for (let p = 0; p < selection.length; p++) {
      selection[p] = 255 - selection[p];
    }
    redraw();
  });
  q(".st-clear").addEventListener("click", () => {
    snapshot();
    selection = new Uint8Array(selection.length);
    redraw();
  });
  const selectByAlpha = transparent => {
    snapshot();
    const imageData = workData();
    for (let p = 0; p < selection.length; p++) {
      const a = imageData.data[p * 4 + 3];
      selection[p] = (transparent ? a < 16 : a >= 16) ? 255 : 0;
    }
    redraw();
    toast(transparent ? "透明部分を選択しました"
      : "不透明部分を選択しました");
  };
  q(".st-sel-transparent").addEventListener("click",
    () => selectByAlpha(true));
  q(".st-sel-opaque").addEventListener("click",
    () => selectByAlpha(false));

  // ---- 選択への操作 ----
  const needSelection = () => {
    if (!selectedCount()) {
      toast("先に🪄で範囲を選択してね");
      return false;
    }
    return true;
  };
  q(".st-erase-sel").addEventListener("click", () => {
    if (!needSelection()) return;
    snapshot();
    const imageData = workData();
    for (let p = 0; p < selection.length; p++) {
      const i = p * 4;
      imageData.data[i + 3] = Math.round(
        imageData.data[i + 3] * (1 - selection[p] / 255));
    }
    putWork(imageData);
    redraw();
    toast("選択範囲を消しました");
  });
  q(".st-keep-sel").addEventListener("click", () => {
    if (!needSelection()) return;
    snapshot();
    const imageData = workData();
    for (let p = 0; p < selection.length; p++) {
      const i = p * 4;
      imageData.data[i + 3] = Math.round(
        imageData.data[i + 3] * (selection[p] / 255));
    }
    putWork(imageData);
    redraw();
    toast("選択範囲だけ残しました");
  });
  q(".st-fill-sel").addEventListener("click", () => {
    if (!needSelection()) return;
    if (!currentColor || currentColor.a < 16) {
      toast("先に💧スポイトで色を拾ってね");
      return;
    }
    snapshot();
    const imageData = workData();
    for (let p = 0; p < selection.length; p++) {
      const v = selection[p] / 255;
      if (!v) continue;
      const i = p * 4;
      imageData.data[i] = Math.round(
        imageData.data[i] * (1 - v) + currentColor.r * v);
      imageData.data[i + 1] = Math.round(
        imageData.data[i + 1] * (1 - v) + currentColor.g * v);
      imageData.data[i + 2] = Math.round(
        imageData.data[i + 2] * (1 - v) + currentColor.b * v);
      imageData.data[i + 3] = Math.max(imageData.data[i + 3],
        Math.round(255 * v));
    }
    putWork(imageData);
    redraw();
    toast(`${currentColor.hex} で塗りました`);
  });
  q(".st-cut-part").addEventListener("click", () => {
    if (!needSelection()) return;
    const name = window.prompt("新しいパーツの名前",
      `${part.name || "パーツ"} 切り抜き`);
    if (name === null) return;
    // 選択範囲の外接矩形で切り抜く
    let minX = work.width, minY = work.height, maxX = 0, maxY = 0;
    for (let y = 0; y < work.height; y++) {
      for (let x = 0; x < work.width; x++) {
        if (selection[y * work.width + x] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const w = maxX - minX + 1, h = maxY - minY + 1;
    const cut = document.createElement("canvas");
    cut.width = w;
    cut.height = h;
    const cctx = cut.getContext("2d", { willReadFrequently: true });
    cctx.drawImage(work, -minX, -minY);
    const imageData = cctx.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const v = selection[(y + minY) * work.width + (x + minX)] / 255;
        imageData.data[p * 4 + 3] = Math.round(
          imageData.data[p * 4 + 3] * v);
      }
    }
    cctx.putImageData(imageData, 0, 0);
    const created = createPart(state, {
      name: name.trim() || "切り抜きパーツ",
      image: cut,
      x: part.x + part.width * minX / work.width,
      y: part.y + part.height * minY / work.height,
      width: part.width * w / work.width,
      height: part.height * h / work.height
    });
    created.category = part.category || "未分類";
    state.refreshPartList?.();
    state.requestRender?.();
    toast(`「${created.name}」を新しいパーツにしました`);
  });
  q(".st-bg-transparent").addEventListener("click", () => {
    if (!currentColor || currentColor.a < 16) {
      toast("先に💧スポイトで背景色を拾ってね");
      return;
    }
    snapshot();
    const imageData = workData();
    const changed = transparentizeColor(imageData.data,
      work.width, work.height, currentColor, tolerance());
    putWork(imageData);
    redraw();
    toast(changed
      ? `${currentColor.hex} に近い色を透明化しました`
      : "近い色が見つかりませんでした。許容値を上げてみて");
  });
  q(".st-copy").addEventListener("click", async () => {
    if (!currentColor) { toast("先に色を拾ってね"); return; }
    try {
      await navigator.clipboard.writeText(currentColor.hex);
      toast(`${currentColor.hex} をコピーしました`);
    } catch {
      toast(`コピーできませんでした。色は ${currentColor.hex} です`);
    }
  });
  q(".st-undo").addEventListener("click", () => {
    const prev = undoStack.pop();
    if (!prev) { toast("戻せる作業がありません"); return; }
    work.getContext("2d").clearRect(0, 0, work.width, work.height);
    work.getContext("2d").drawImage(prev.image, 0, 0);
    selection = prev.selection;
    redraw();
  });

  // ---- 自動塗り足しとの受け渡し ----
  // 選択(Uint8Arrayの濃さ)を白マスクのalphaへ写す。ぼかしもそのまま渡る。
  const selectionBounds = () => {
    let minX = work.width, minY = work.height, maxX = -1, maxY = -1;
    for (let y = 0; y < work.height; y++) {
      for (let x = 0; x < work.width; x++) {
        if (selection[y * work.width + x] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return maxX < 0 ? null
      : { x: minX, y: minY,
          width: maxX - minX + 1, height: maxY - minY + 1 };
  };
  q(".st-to-inpaint").addEventListener("click", () => {
    if (!needSelection()) return;
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = work.width;
    maskCanvas.height = work.height;
    const mctx = maskCanvas.getContext("2d");
    const img = mctx.createImageData(work.width, work.height);
    for (let px = 0; px < selection.length; px++) {
      const i = px * 4;
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
      img.data[i + 3] = selection[px];
    }
    mctx.putImageData(img, 0, 0);
    // sourceDataUrl: この画面で塗った/消した途中の絵も一緒に渡す
    // （渡さないと塗り足し側が元のパーツ画像から始まってしまう）
    const payload = {
      source: "select-tools",
      partId: part.id,
      partName: part.name || "パーツ",
      width: work.width,
      height: work.height,
      bounds: selectionBounds(),
      maskCanvas,
      maskDataUrl: maskCanvas.toDataURL("image/png"),
      sourceDataUrl: work.toDataURL("image/png"),
      createdAt: Date.now(),
      consumed: false
    };
    window.__inochiInpaintHandoff = payload;
    window.dispatchEvent(new CustomEvent(
      "inochi:inpaint-handoff", { detail: payload }));
    if (payload.consumed) {
      modal.remove();
    } else {
      // 塗り足し側がまだ居ない時は選択を残し、次に塗り足しを開いた時に使う
      toast("選択を渡しました。🖌️自動塗り足しを開くと囲みが入っています");
    }
  });

  // 塗り足し側の囲みを受け取る（逆向き）
  let handoffToken = 0;
  const applySelectHandoff = incoming => {
    if (!incoming || (!incoming.maskCanvas && !incoming.maskDataUrl)) return;
    const token = ++handoffToken;
    const partIdAtStart = part.id;
    const applyMask = maskSource => {
      if (token !== handoffToken || part.id !== partIdAtStart
        || !modal.isConnected) return;
      const tmp = document.createElement("canvas");
      tmp.width = work.width;
      tmp.height = work.height;
      const tctx = tmp.getContext("2d", { willReadFrequently: true });
      tctx.drawImage(maskSource, 0, 0, work.width, work.height);
      const data = tctx.getImageData(0, 0, work.width, work.height).data;
      selection = new Uint8Array(work.width * work.height);
      for (let px = 0; px < selection.length; px++) {
        selection[px] = data[px * 4 + 3];
      }
      redraw();
      toast("自動塗り足しの囲みを選択として受け取りました");
    };
    const applySourceThenMask = () => {
      if (incoming.maskCanvas) { applyMask(incoming.maskCanvas); return; }
      const maskImage = new Image();
      maskImage.onload = () => applyMask(maskImage);
      maskImage.src = incoming.maskDataUrl;
    };
    if (incoming.sourceDataUrl) {
      const sourceImage = new Image();
      sourceImage.onload = () => {
        if (token !== handoffToken || part.id !== partIdAtStart
          || !modal.isConnected) return;
        const wctx = work.getContext("2d");
        wctx.clearRect(0, 0, work.width, work.height);
        wctx.drawImage(sourceImage, 0, 0, work.width, work.height);
        applySourceThenMask();
      };
      sourceImage.onerror = applySourceThenMask;
      sourceImage.src = incoming.sourceDataUrl;
    } else {
      applySourceThenMask();
    }
  };

  const finish = asNew => {
    const result = document.createElement("canvas");
    result.width = work.width;
    result.height = work.height;
    result.getContext("2d").drawImage(work, 0, 0);
    if (asNew) {
      const created = createPart(state, {
        name: `${part.name || "パーツ"} 編集`,
        image: result,
        x: part.x, y: part.y,
        width: part.width, height: part.height
      });
      created.category = part.category || "未分類";
    } else {
      part.image = result;
    }
    modal.remove();
    state.refreshPartList?.();
    state.requestRender?.();
    toast("適用しました");
  };
  q(".st-apply").addEventListener("click", () => finish(false));
  q(".st-apply-new").addEventListener("click", () => finish(true));
  q(".feature-close").addEventListener("click", () => modal.remove());

  setTool(initialTool);
  renderHistory();
  if (colorHistory.length) showColor(colorHistory[0]);
  loadPart();
  if (handoff) applySelectHandoff(handoff);
  return true;
}

// ---------- ボタン追加（✨便利機能グリッドへ） ----------
let selectHandoffBound = false;
export function initializeSelectTools(state) {
  if (!selectHandoffBound) {
    selectHandoffBound = true;
    window.addEventListener("inochi:select-tools-handoff", event => {
      const payload = event.detail || window.__inochiSelectHandoff;
      if (!payload) return;
      payload.consumed = openSelectTools(state, "wand", payload) === true;
      if (payload.consumed
        && window.__inochiSelectHandoff === payload) {
        window.__inochiSelectHandoff = null;
      }
    });
  }
  let tries = 0;
  const addButtons = () => {
    if (document.getElementById("selectToolsButton")) return;
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButtons, 300);
      return;
    }
    const wand = document.createElement("button");
    wand.type = "button";
    wand.id = "selectToolsButton";
    wand.textContent = "🪄 自動選択";
    wand.addEventListener("click", () => {
      const pending = window.__inochiSelectHandoff;
      window.__inochiSelectHandoff = null;
      openSelectTools(state, "wand", pending || null);
    });
    grid.appendChild(wand);
    const dropper = document.createElement("button");
    dropper.type = "button";
    dropper.id = "eyedropperButton";
    dropper.textContent = "💧 スポイト";
    dropper.addEventListener("click",
      () => openSelectTools(state, "dropper"));
    grid.appendChild(dropper);
  };
  addButtons();
}
