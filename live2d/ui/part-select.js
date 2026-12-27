// パーツ選択の改善：
// - 透明部分は当たり判定から外す（アルファ判定）
// - 同じ場所を続けてタップすると重なったパーツを手前→奥へ巡回
// - 長押しで候補一覧（サムネイル付き）を出して選ぶ
import { selectPart, setPartVisibility, setPartLocked } from "../parts/part-manager.js?v=10100";

const alphaCache = new WeakMap();
const thumbCache = new WeakMap();

function getPartSize(part) {
  return {
    width: part.width || part.image?.naturalWidth || part.image?.width || 0,
    height: part.height || part.image?.naturalHeight || part.image?.height || 0
  };
}

function screenToPartLocal(state, point, part, zoom) {
  const safeZoom = zoom || 1;
  const worldX = (point.x - (state.panX || 0)) / safeZoom;
  const worldY = (point.y - (state.panY || 0)) / safeZoom;
  const { width, height } = getPartSize(part);
  const anchorX = width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const anchorY = height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pivotX = width * (Number.isFinite(part.pivotX) ? part.pivotX : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pivotY = height * (Number.isFinite(part.pivotY) ? part.pivotY : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
  const dx = worldX - (part.physicsOffsetX || 0) - (part.x || 0) - pivotX;
  const dy = worldY - (part.physicsOffsetY || 0) - (part.y || 0) - pivotY;
  const angle = -((part.rotation || 0) + (part.physicsRotation || 0)) * Math.PI / 180;
  const rx = dx * Math.cos(angle) - dy * Math.sin(angle);
  const ry = dx * Math.sin(angle) + dy * Math.cos(angle);
  return {
    x: (rx - (anchorX - pivotX)) / (part.scaleX ?? 1) + anchorX,
    y: (ry - (anchorY - pivotY)) / (part.scaleY ?? 1) + anchorY,
    width, height
  };
}

function getAlphaMap(image) {
  if (!image) return null;
  if (alphaCache.has(image)) return alphaCache.get(image);
  let result = null;
  try {
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    if (iw && ih && typeof document !== "undefined") {
      const scale = Math.min(1, 256 / Math.max(iw, ih));
      const w = Math.max(1, Math.round(iw * scale));
      const h = Math.max(1, Math.round(ih * scale));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const alpha = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3];
      result = { w, h, alpha };
    }
  } catch (_) {
    result = null; // 読めない画像は四角判定にフォールバック
  }
  alphaCache.set(image, result);
  return result;
}

// local座標（パーツ画像のピクセル座標）で不透明かどうか
export function isOpaqueAt(part, local) {
  const map = getAlphaMap(part.image);
  if (!map) return true;
  const px = Math.floor(local.x / local.width * map.w);
  const py = Math.floor(local.y / local.height * map.h);
  if (px < 0 || py < 0 || px >= map.w || py >= map.h) return false;
  // 近傍3x3のどれかが不透明なら当たったことにする（細い線でも拾える）
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= map.w || y >= map.h) continue;
      if (map.alpha[y * map.w + x] > 16) return true;
    }
  }
  return false;
}

// その点に重なるパーツを手前→奥の順で返す
export function candidatesAt(state, point, zoom, options = {}) {
  const result = [];
  const parts = state.parts || [];
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (!part.image) continue;
    // ガイド表示OFFの間は、見えないガイドがタップを奪わない
    if (String(part.name || "").startsWith("region:")
        && state.showRegionGuides !== true) continue;
    if (!part.visible && !options.includeHidden) continue;
    if (part.locked && !options.includeLocked) continue;
    const local = screenToPartLocal(state, point, part, zoom);
    if (local.x < 0 || local.x > local.width ||
        local.y < 0 || local.y > local.height) continue;
    if (!isOpaqueAt(part, local)) continue;
    result.push(part);
  }
  return result;
}

// 巡回：候補の中で今選択中の次（なければ先頭＝一番手前）
export function cycleCandidate(candidates, selectedId) {
  if (!candidates.length) return null;
  const idx = candidates.findIndex(p => p.id === selectedId);
  const next = idx === -1 ? 0 : (idx + 1) % candidates.length;
  return { part: candidates[next], index: next, total: candidates.length };
}

function thumbnailUrl(part) {
  const image = part.image;
  if (!image) return "";
  if (image.src) return image.src;
  if (thumbCache.has(image)) return thumbCache.get(image);
  let url = "";
  try { url = image.toDataURL("image/png"); } catch (_) { url = ""; }
  thumbCache.set(image, url);
  return url;
}

export function showSelectToast(message) {
  let toast = document.getElementById("studioToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "studioToast";
    toast.className = "studio-toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function openPicker(state, candidates) {
  document.querySelector(".part-picker-sheet")?.remove();
  const sheet = document.createElement("div");
  sheet.className = "part-picker-sheet";
  sheet.innerHTML = `
    <div class="part-picker-backdrop"></div>
    <div class="part-picker-panel" role="dialog" aria-label="重なったパーツから選ぶ">
      <div class="part-picker-title">重なったパーツ（手前→奥）</div>
      <div class="part-picker-list"></div>
      <button type="button" class="part-picker-close">閉じる</button>
    </div>`;
  const list = sheet.querySelector(".part-picker-list");
  candidates.forEach((part, i) => {
    const row = document.createElement("div");
    row.className = "part-picker-row" +
      (part.id === state.selectedPartId ? " active" : "");
    const img = document.createElement("img");
    img.className = "part-picker-thumb";
    img.alt = "";
    img.src = thumbnailUrl(part);
    const label = document.createElement("button");
    label.type = "button";
    label.className = "part-picker-name";
    label.textContent = `${i + 1}. ${part.name || "パーツ"}` +
      (part.visible ? "" : "（非表示）") +
      (part.locked ? "（ロック中）" : "");
    label.addEventListener("click", () => {
      selectPart(state, part.id);
      state.refreshPartList?.();
      state.onPartSelected?.(part);
      state.requestRender?.();
      showSelectToast(`${part.name || "パーツ"} ${i + 1}/${candidates.length}`);
      sheet.remove();
    });
    const eye = document.createElement("button");
    eye.type = "button";
    eye.className = "part-picker-toggle";
    eye.textContent = part.visible ? "👁" : "🚫";
    eye.title = "表示／非表示";
    eye.addEventListener("click", () => {
      setPartVisibility(state, part.id, !part.visible);
      eye.textContent = part.visible ? "👁" : "🚫";
      state.refreshPartList?.();
      state.requestRender?.();
    });
    const lock = document.createElement("button");
    lock.type = "button";
    lock.className = "part-picker-toggle";
    lock.textContent = part.locked ? "🔒" : "🔓";
    lock.title = "ロック切替";
    lock.addEventListener("click", () => {
      setPartLocked(state, part.id, !part.locked);
      lock.textContent = part.locked ? "🔒" : "🔓";
      state.refreshPartList?.();
    });
    row.append(img, label, eye, lock);
    list.appendChild(row);
  });
  sheet.querySelector(".part-picker-close")
    .addEventListener("click", () => sheet.remove());
  sheet.querySelector(".part-picker-backdrop")
    .addEventListener("click", () => sheet.remove());
  document.body.appendChild(sheet);
}

export function initializePartSelect(state) {
  state.partSelectToast = showSelectToast;
  const canvas = state.canvas;
  if (!canvas || canvas.dataset.partSelectReady) return;
  canvas.dataset.partSelectReady = "true";

  let timer = null;
  let start = null;

  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    start = null;
  };

  canvas.addEventListener("pointerdown", event => {
    if (!["select", "move"].includes(state.activeTool || "select")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    start = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      clientX: event.clientX,
      clientY: event.clientY,
      pointerId: event.pointerId
    };
    timer = setTimeout(() => {
      if (!start) return;
      const candidates = candidatesAt(
        state, start, state.zoom || 1,
        { includeLocked: true, includeHidden: true }
      );
      if (candidates.length > 1) {
        // 長押しで候補を開く間、移動ドラッグを止める
        if (state.canvasInteraction) {
          state.canvasInteraction.dragging = false;
          state.canvasInteraction.draggingPart = false;
        }
        openPicker(state, candidates);
      } else if (candidates.length === 1) {
        showSelectToast(candidates[0].name || "パーツ");
      }
      cancel();
    }, 550);
  });

  canvas.addEventListener("pointermove", event => {
    if (!start || event.pointerId !== start.pointerId) return;
    if (Math.hypot(event.clientX - start.clientX,
                   event.clientY - start.clientY) > 12) cancel();
  });
  canvas.addEventListener("pointerup", cancel);
  canvas.addEventListener("pointercancel", cancel);
}
