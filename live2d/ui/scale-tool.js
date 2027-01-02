// =========================
// パーツ拡大縮小ツール
// ツール「⤢ 拡大縮小」を選ぶと、キャンバスでパーツをドラッグ／
// 2本指ピンチで中心基準に拡大縮小できる。下部パネルでは
// 大きさ・横だけ・縦だけ・回転をスライダーと数値で調整できる。
// 左右反転（scaleX がマイナス）の符号は保ったまま大きさだけ変える。
// main.js に2行足すだけ:
//   import { initializeScaleTool } from "./ui/scale-tool.js?v=10100";
//   initializeScaleTool(state);
// =========================

import { recordHistory } from "../core/history-manager.js?v=11700";

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 5;

export function clampScaleMagnitude(value) {
  const n = Math.abs(Number(value) || 1);
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));
}

// 符号（反転）を保って倍率だけ掛ける
export function scaledValue(current, factor) {
  const sign = (Number(current) || 1) < 0 ? -1 : 1;
  return sign * clampScaleMagnitude((Number(current) || 1) * factor);
}

// 符号を保って大きさ（%）を直接指定する
export function scaleFromPercent(current, percent) {
  const sign = (Number(current) || 1) < 0 ? -1 : 1;
  return sign * clampScaleMagnitude(percent / 100);
}

export function uniformPercent(part) {
  const sx = Math.abs(Number(part?.scaleX) || 1);
  const sy = Math.abs(Number(part?.scaleY) || 1);
  return Math.sqrt(sx * sy) * 100;
}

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

export function initializeScaleTool(state) {
  const canvas = state.canvas || document.getElementById("live2dCanvas");
  if (!canvas) return;

  // ---------- 下部パネル ----------
  const panel = document.createElement("div");
  panel.id = "scaleToolPanel";
  panel.className = "scale-tool-panel";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="scale-tool-head">
      <strong>⤢ 拡大縮小</strong>
      <span class="scale-tool-name">パーツを選んでね</span>
      <button type="button" class="scale-tool-close" aria-label="閉じる">✕</button>
    </div>
    <p class="scale-tool-hint">キャンバスでパーツをドラッグ／2本指ピンチでも変えられます</p>
    <label class="scale-tool-row">
      <span>大きさ</span>
      <input type="range" class="st-uniform" min="10" max="300" step="1" value="100">
      <output class="st-uniform-val">100%</output>
    </label>
    <label class="scale-tool-row">
      <span>横だけ</span>
      <input type="range" class="st-x" min="10" max="300" step="1" value="100">
      <output class="st-x-val">100%</output>
    </label>
    <label class="scale-tool-row">
      <span>縦だけ</span>
      <input type="range" class="st-y" min="10" max="300" step="1" value="100">
      <output class="st-y-val">100%</output>
    </label>
    <label class="scale-tool-row">
      <span>回転</span>
      <input type="range" class="st-rot" min="-180" max="180" step="1" value="0">
      <output class="st-rot-val">0°</output>
    </label>
    <div class="scale-tool-buttons">
      <button type="button" class="st-smaller">－ 小さく</button>
      <button type="button" class="st-bigger">＋ 大きく</button>
      <button type="button" class="st-rot-l">⟲ 5°</button>
      <button type="button" class="st-rot-r">⟳ 5°</button>
      <button type="button" class="st-reset">100%に戻す</button>
    </div>`;
  document.body.appendChild(panel);

  const q = sel => panel.querySelector(sel);
  const nameEl = q(".scale-tool-name");
  const uniformEl = q(".st-uniform");
  const xEl = q(".st-x");
  const yEl = q(".st-y");
  const rotEl = q(".st-rot");

  const selectedPart = () =>
    (state.parts || []).find(p => p.id === state.selectedPartId) || null;

  let sliding = false;
  let lastUniform = 100;

  function syncPanel() {
    const active = state.activeTool === "scale";
    panel.hidden = !active;
    if (!active || sliding) return;
    const part = selectedPart();
    nameEl.textContent = part
      ? `「${part.name || "パーツ"}」${part.locked ? "（ロック中）" : ""}`
      : "パーツを選んでね";
    const disabled = !part || part.locked;
    panel.querySelectorAll("input, .scale-tool-buttons button")
      .forEach(el => { el.disabled = disabled; });
    if (!part) return;
    lastUniform = uniformPercent(part);
    uniformEl.value = String(Math.min(300, Math.max(10, Math.round(lastUniform))));
    q(".st-uniform-val").textContent = `${Math.round(lastUniform)}%`;
    const px = Math.abs(Number(part.scaleX) || 1) * 100;
    const py = Math.abs(Number(part.scaleY) || 1) * 100;
    xEl.value = String(Math.min(300, Math.max(10, Math.round(px))));
    yEl.value = String(Math.min(300, Math.max(10, Math.round(py))));
    q(".st-x-val").textContent = `${Math.round(px)}%`;
    q(".st-y-val").textContent = `${Math.round(py)}%`;
    let rot = ((Number(part.rotation) || 0) % 360 + 540) % 360 - 180;
    rotEl.value = String(Math.round(rot));
    q(".st-rot-val").textContent = `${Math.round(rot)}°`;
  }

  function changed() {
    if (state.project) state.project.modified = true;
    state.requestRender?.();
    syncPanel();
  }

  // スライダー操作は開始時と終了時に履歴へ残す（↶で戻せる）
  function bindSlider(el, apply) {
    el.addEventListener("pointerdown", () => {
      if (!selectedPart()) return;
      sliding = true;
      recordHistory(state);
    });
    el.addEventListener("input", () => {
      const part = selectedPart();
      if (!part || part.locked) return;
      if (!sliding) { sliding = true; recordHistory(state); }
      apply(part, Number(el.value));
      if (state.project) state.project.modified = true;
      state.requestRender?.();
      // 数値表示だけ更新（スライダー位置は指に任せる）
      const keep = sliding;
      sliding = false;
      const values = [uniformEl.value, xEl.value, yEl.value, rotEl.value];
      syncPanel();
      [uniformEl.value, xEl.value, yEl.value, rotEl.value] = values;
      sliding = keep;
    });
    el.addEventListener("change", () => {
      if (!sliding) return;
      sliding = false;
      recordHistory(state);
      syncPanel();
    });
  }

  bindSlider(uniformEl, (part, value) => {
    // 横縦の比率を保ったまま、表示%との比率で両方に掛ける
    const factor = value / Math.max(lastUniform, 1);
    part.scaleX = scaledValue(part.scaleX ?? 1, factor);
    part.scaleY = scaledValue(part.scaleY ?? 1, factor);
    lastUniform = value;
  });
  bindSlider(xEl, (part, value) => {
    part.scaleX = scaleFromPercent(part.scaleX ?? 1, value);
  });
  bindSlider(yEl, (part, value) => {
    part.scaleY = scaleFromPercent(part.scaleY ?? 1, value);
  });
  bindSlider(rotEl, (part, value) => {
    part.rotation = value;
  });

  function stepButton(sel, apply) {
    q(sel).addEventListener("click", () => {
      const part = selectedPart();
      if (!part) { toast("先にパーツを選んでね"); return; }
      if (part.locked) { toast("ロック中のパーツは変えられません"); return; }
      recordHistory(state);
      apply(part);
      recordHistory(state);
      changed();
    });
  }
  stepButton(".st-smaller", part => {
    part.scaleX = scaledValue(part.scaleX ?? 1, 0.95);
    part.scaleY = scaledValue(part.scaleY ?? 1, 0.95);
  });
  stepButton(".st-bigger", part => {
    part.scaleX = scaledValue(part.scaleX ?? 1, 1.05);
    part.scaleY = scaledValue(part.scaleY ?? 1, 1.05);
  });
  stepButton(".st-rot-l", part => { part.rotation = (Number(part.rotation) || 0) - 5; });
  stepButton(".st-rot-r", part => { part.rotation = (Number(part.rotation) || 0) + 5; });
  stepButton(".st-reset", part => {
    part.scaleX = scaleFromPercent(part.scaleX ?? 1, 100);
    part.scaleY = scaleFromPercent(part.scaleY ?? 1, 100);
    part.rotation = 0;
    toast("100%・回転0°に戻しました");
  });

  q(".scale-tool-close").addEventListener("click", () => {
    // 選択ツールへ戻す
    document.querySelector('.tool-button[data-tool="select"]')?.click();
    if (state.activeTool === "scale") state.activeTool = "select";
    syncPanel();
  });

  // ツール切替・パーツ選択に追従
  document.querySelectorAll(".tool-button").forEach(button => {
    button.addEventListener("click", () => {
      setTimeout(syncPanel, 0);
      if (button.dataset.tool === "scale") {
        toast(selectedPart()
          ? "ドラッグ／ピンチか下のスライダーで大きさを変えられます"
          : "大きさを変えたいパーツをタップしてね");
      }
    });
  });
  setInterval(syncPanel, 400);
  syncPanel();

  // ---------- キャンバス操作（ドラッグ／ピンチ） ----------
  const pointers = new Map();
  let drag = null; // {part, mode, startDist, startX, startY, scaleX, scaleY, moved}

  function partSize(part) {
    return {
      width: part.width || part.image?.naturalWidth || part.image?.width || 0,
      height: part.height || part.image?.naturalHeight || part.image?.height || 0
    };
  }

  function partCenterScreen(part) {
    const { width, height } = partSize(part);
    const zoom = state.zoom || 1;
    return {
      x: ((part.x || 0) + width / 2) * zoom + (state.panX || 0),
      y: ((part.y || 0) + height / 2) * zoom + (state.panY || 0)
    };
  }

  function hitPart(point) {
    const zoom = state.zoom || 1;
    const worldX = (point.x - (state.panX || 0)) / zoom;
    const worldY = (point.y - (state.panY || 0)) / zoom;
    for (let i = (state.parts || []).length - 1; i >= 0; i--) {
      const part = state.parts[i];
      if (!part.visible || !part.image) continue;
      const { width, height } = partSize(part);
      if (!width || !height) continue;
      const dx = worldX - ((part.x || 0) + width / 2);
      const dy = worldY - ((part.y || 0) + height / 2);
      const angle = -(part.rotation || 0) * Math.PI / 180;
      const rx = dx * Math.cos(angle) - dy * Math.sin(angle);
      const ry = dx * Math.sin(angle) + dy * Math.cos(angle);
      const localX = rx / (part.scaleX || 1) + width / 2;
      const localY = ry / (part.scaleY || 1) + height / 2;
      if (localX >= 0 && localX <= width && localY >= 0 && localY <= height) {
        return part;
      }
    }
    return null;
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function beginDrag(part, mode, startDist, point) {
    recordHistory(state);
    drag = {
      part,
      mode,
      startDist: Math.max(startDist, 1),
      startY: point.y,
      scaleX: part.scaleX ?? 1,
      scaleY: part.scaleY ?? 1,
      moved: false
    };
  }

  function applyFactor(factor) {
    if (!drag) return;
    drag.part.scaleX = scaledValue(drag.scaleX, factor);
    drag.part.scaleY = scaledValue(drag.scaleY, factor);
    drag.moved = true;
    if (state.project) state.project.modified = true;
    state.requestRender?.();
    syncPanel();
  }

  function endDrag() {
    if (!drag) return;
    if (drag.moved) recordHistory(state);
    drag = null;
    syncPanel();
  }

  // capture で既存の移動・ピンチズームより先に処理する（拡大縮小ツール中だけ）
  canvas.addEventListener("pointerdown", event => {
    if (state.activeTool !== "scale" || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const point = canvasPoint(event);
    pointers.set(event.pointerId, point);
    try { canvas.setPointerCapture(event.pointerId); } catch {}

    if (pointers.size === 2) {
      // 2本指ピンチで選択中パーツを拡大縮小
      const part = selectedPart();
      const [a, b] = [...pointers.values()];
      if (part && !part.locked) {
        if (drag?.moved) recordHistory(state);
        drag = null;
        beginDrag(part, "pinch", Math.hypot(a.x - b.x, a.y - b.y), point);
      }
      return;
    }
    if (pointers.size > 2) return;

    const hit = hitPart(point);
    if (!hit) {
      drag = { part: null, mode: "blank", startY: point.y, moved: false };
      return;
    }
    const wasSelected = hit.id === state.selectedPartId;
    if (!wasSelected) {
      state.selectedPartId = hit.id;
      state.refreshPartList?.();
      state.onPartSelected?.(hit);
      syncPanel();
      // 選択中だけ動く: 掴み直しでは選択だけ（このドラッグでは拡縮しない）
      if (state.soloLock) {
        toast(`「${hit.name || "パーツ"}」を選択しました。もう一度ドラッグで大きさが変わります`);
        drag = { part: null, mode: "blank", startY: point.y, moved: false };
        return;
      }
    }
    if (hit.locked) {
      toast("ロック中のパーツは変えられません");
      drag = { part: null, mode: "blank", startY: point.y, moved: false };
      return;
    }
    const center = partCenterScreen(hit);
    const dist = Math.hypot(point.x - center.x, point.y - center.y);
    // 中心近くを掴んだら上下ドラッグ、それ以外は中心からの距離で拡縮
    beginDrag(hit, dist < 28 ? "vertical" : "radial", dist, point);
  }, true);

  canvas.addEventListener("pointermove", event => {
    if (state.activeTool !== "scale" || !pointers.has(event.pointerId)) return;
    event.preventDefault();
    event.stopPropagation();
    const point = canvasPoint(event);
    pointers.set(event.pointerId, point);
    if (!drag || !drag.part) return;

    if (drag.mode === "pinch") {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()];
      applyFactor(Math.hypot(a.x - b.x, a.y - b.y) / drag.startDist);
    } else if (drag.mode === "radial") {
      const center = partCenterScreen(drag.part);
      const dist = Math.hypot(point.x - center.x, point.y - center.y);
      applyFactor(dist / drag.startDist);
    } else if (drag.mode === "vertical") {
      applyFactor(Math.exp((drag.startY - point.y) / 160));
    }
  }, true);

  function finishPointer(event) {
    if (state.activeTool !== "scale" || !pointers.has(event.pointerId)) return;
    event.preventDefault();
    event.stopPropagation();
    pointers.delete(event.pointerId);
    if (drag?.mode === "pinch" && pointers.size >= 1) {
      // 片指が残ったら一旦終了（次に触れたら再開）
      endDrag();
      return;
    }
    if (pointers.size === 0) {
      if (drag?.mode === "blank") {
        toast("大きさを変えたいパーツをタップしてね");
        drag = null;
        syncPanel();
      } else {
        endDrag();
      }
    }
  }
  canvas.addEventListener("pointerup", finishPointer, true);
  canvas.addEventListener("pointercancel", finishPointer, true);
}
