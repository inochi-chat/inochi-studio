
import { getPartById } from "./part-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";
import {
  isEyePart, isMouthPart, mouthGroupParts, mouthGroupAnchor
} from "../parameters/rig-anchors.js?v=11000";
import { partPointToScreen } from "../canvas/render-utils.js?v=10100";
import { screenToPartLocal } from "../core/event-coordinates.js?v=10100";

// ---------- アンカー手動調整 (?v=11000) ----------
// anchor = 拡縮の中心 (目=下まぶた / 口=上唇 が目安)。
// 手で付けたら part.anchorManual=true を付け、自動修復
// (applyRigAnchors) が二度と上書きしないようにする。
// アンカーを動かしても絵が跳ばないよう、現在の倍率・回転で
// 見た目の位置が変わらない分だけ x/y を補正する。

function clampRatio(value) {
  return Math.min(3, Math.max(-2, value));
}

export function eyeSideOf(part) {
  const text = `${part?.name || ""} ${part?.category || ""}`;
  if (/左|left|eye[_\- ]?l(?![a-z])|[_\- ]l[_\- ]|[_\- ]l$|目l|l目/i
      .test(text)) return "L";
  if (/右|right|eye[_\- ]?r(?![a-z])|[_\- ]r[_\- ]|[_\- ]r$|目r|r目/i
      .test(text)) return "R";
  return null;
}

// アンカーを合わせる対象: 口は口全体で共有、目は同じ側で共有。
// それ以外 (表情差分・ガイド含む) は選択中パーツだけ。
export function anchorTargetParts(state, selected, shareGroup = true) {
  if (!selected) return [];
  if (!shareGroup) return [selected];
  const name = String(selected.name || "");
  if (name.startsWith("region:") || name.startsWith("expression:")) {
    return [selected];
  }
  if (isMouthPart(selected)) {
    const group = mouthGroupParts(state);
    if (group.some(part => part.id === selected.id)) return group;
    return [selected];
  }
  if (isEyePart(selected)) {
    const side = eyeSideOf(selected);
    if (!side) return [selected];
    const group = (state.parts || []).filter(part =>
      isEyePart(part) && eyeSideOf(part) === side
      && !String(part.name || "").startsWith("region:")
      && !String(part.name || "").startsWith("expression:")
      && Number(part.width) > 0 && Number(part.height) > 0);
    return group.length ? group : [selected];
  }
  return [selected];
}

export function snapshotAnchorPart(part) {
  return {
    part,
    x: Number(part.x) || 0,
    y: Number(part.y) || 0,
    width: Number(part.width) || 0,
    height: Number(part.height) || 0,
    anchorX: Number.isFinite(part.anchorX) ? part.anchorX : 0.5,
    anchorY: Number.isFinite(part.anchorY) ? part.anchorY : 0.5,
    pivotX: Number.isFinite(part.pivotX) ? part.pivotX : null,
    pivotY: Number.isFinite(part.pivotY) ? part.pivotY : null,
    scaleX: Number.isFinite(part.scaleX) ? part.scaleX : 1,
    scaleY: Number.isFinite(part.scaleY) ? part.scaleY : 1,
    rotation: Number(part.rotation) || 0
  };
}

// 絶対座標 (absX, absY) を拡縮中心にする。絵の見た目位置は
// 現在の倍率・回転のまま変わらないよう x/y を補正する。
export function applyAnchorAbsolute(snap, absX, absY) {
  const part = snap.part;
  if (!(snap.width > 0 && snap.height > 0)) return false;
  const ratioX = clampRatio((absX - snap.x) / snap.width);
  const ratioY = clampRatio((absY - snap.y) / snap.height);
  const dAx = (ratioX - snap.anchorX) * snap.width;
  const dAy = (ratioY - snap.anchorY) * snap.height;
  // 見た目オフセットの変化分 (回転前)。pivot 未設定の軸は
  // pivot=anchor として描かれるので式が変わる。
  const preX = snap.pivotX !== null
    ? dAx * (1 - snap.scaleX) : -dAx * snap.scaleX;
  const preY = snap.pivotY !== null
    ? dAy * (1 - snap.scaleY) : -dAy * snap.scaleY;
  const angle = snap.rotation * Math.PI / 180;
  // pivot 未設定の軸は pivot 自体もアンカーと一緒に動く
  // (描画式の x+pivot 項) ので、その分も補正に含める。
  const offX = (snap.pivotX === null ? dAx : 0)
    + preX * Math.cos(angle) - preY * Math.sin(angle);
  const offY = (snap.pivotY === null ? dAy : 0)
    + preX * Math.sin(angle) + preY * Math.cos(angle);
  part.anchorX = ratioX;
  part.anchorY = ratioY;
  part.x = snap.x - offX;
  part.y = snap.y - offY;
  part.anchorManual = true;
  if (part.mouthGroupAnchor) part.mouthGroupAnchor = false;
  return true;
}

export function initializePartTransformUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) {
    console.warn("Part Transform UI: left panel not found");
    return;
  }

  let panel = document.getElementById("partTransformSettings");

  if (!panel) {
    panel = document.createElement("section");
    panel.id = "partTransformSettings";
    panel.className = "editor-section";

    const maskPanel = document.getElementById("maskSettings");

    if (maskPanel) {
      maskPanel.insertAdjacentElement("afterend", panel);
    } else {
      leftPanel.appendChild(panel);
    }
  }

  panel.innerHTML = `
    <h3>🔧 パーツ変形</h3>

    <div class="transform-field">
      <label for="partTransformX">X位置</label>
      <input
        id="partTransformX"
        type="number"
        step="1"
        value="0"
      >
    </div>

    <div class="transform-field">
      <label for="partTransformY">Y位置</label>
      <input
        id="partTransformY"
        type="number"
        step="1"
        value="0"
      >
    </div>

    <div class="transform-field">
      <label for="partTransformScaleX">横倍率</label>
      <input
        id="partTransformScaleX"
        type="number"
        min="0.01"
        max="20"
        step="0.01"
        value="1"
      >
    </div>

    <div class="transform-field">
      <label for="partTransformScaleY">縦倍率</label>
      <input
        id="partTransformScaleY"
        type="number"
        min="0.01"
        max="20"
        step="0.01"
        value="1"
      >
    </div>

    <label class="transform-lock">
      <input
        id="lockAspectRatio"
        type="checkbox"
      >
      🔒 縦横比を固定
    </label>

    <div class="transform-field">
      <label for="partTransformRotation">回転角度</label>
      <input
        id="partTransformRotation"
        type="number"
        step="1"
        value="0"
      >
    </div>

    <h3 style="margin-top:16px">🎯 アンカー（拡縮の中心）</h3>
    <p style="font-size:12px;opacity:.85;margin:4px 0">
      目は下まぶた、口は上唇が目安。手で付けた位置は
      自動で上書きされません。絵の位置は動きません。
    </p>

    <label style="display:grid;grid-template-columns:64px 1fr 52px;
      align-items:center;gap:8px;min-height:44px;font-size:13px">
      <span>横 ←→</span>
      <input id="anchorSliderX" type="range" min="-100" max="200"
        step="1" value="50" style="width:100%;height:32px">
      <output id="anchorOutX">50%</output>
    </label>

    <label style="display:grid;grid-template-columns:64px 1fr 52px;
      align-items:center;gap:8px;min-height:44px;font-size:13px">
      <span>縦 ↑↓</span>
      <input id="anchorSliderY" type="range" min="-100" max="200"
        step="1" value="50" style="width:100%;height:32px">
      <output id="anchorOutY">50%</output>
    </label>

    <label class="transform-lock" style="min-height:44px">
      <input id="anchorShareGroup" type="checkbox" checked>
      同じ部位にも合わせる（口全体・同じ側の目）
    </label>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      <button id="anchorDragToggle" type="button"
        aria-pressed="false"
        style="min-height:44px;padding:0 14px">
        ◎ キャンバスでドラッグ
      </button>
      <button id="anchorAutoReset" type="button"
        style="min-height:44px;padding:0 14px">
        アンカーを自動に戻す
      </button>
    </div>

    <p id="anchorStatus">パーツを選択してください</p>

    <button
      id="resetPartTransform"
      type="button"
    >
      ↺ 変形をリセット
    </button>

    <p id="partTransformStatus">
      パーツを選択してください
    </p>
  `;

  const fields = {
    x: panel.querySelector("#partTransformX"),
    y: panel.querySelector("#partTransformY"),
    scaleX: panel.querySelector("#partTransformScaleX"),
    scaleY: panel.querySelector("#partTransformScaleY"),
    rotation: panel.querySelector("#partTransformRotation")
  };

  const aspectLock = panel.querySelector("#lockAspectRatio");
  const resetButton = panel.querySelector("#resetPartTransform");
  const status = panel.querySelector("#partTransformStatus");
  const anchorSliderX = panel.querySelector("#anchorSliderX");
  const anchorSliderY = panel.querySelector("#anchorSliderY");
  const anchorOutX = panel.querySelector("#anchorOutX");
  const anchorOutY = panel.querySelector("#anchorOutY");
  const anchorShare = panel.querySelector("#anchorShareGroup");
  const anchorDragToggle = panel.querySelector("#anchorDragToggle");
  const anchorAutoReset = panel.querySelector("#anchorAutoReset");
  const anchorStatus = panel.querySelector("#anchorStatus");

  // アンカー操作の状態 (ジェスチャ開始時点から計算し直すので
  // 補正で x/y が動いてもドリフトしない)
  let anchorGesture = null;
  let anchorDragMode = false;
  let anchorRafId = null;

  function getSelectedPart() {
    const partId =
      state.selectedPartId ??
      state.partManager?.selectedPartId;

    return partId ? getPartById(state, partId) : null;
  }

  function refreshPartTransformUI() {
    const part = getSelectedPart();

    if (!part) {
      Object.values(fields).forEach(input => {
        input.value = "";
        input.disabled = true;
      });

      aspectLock.checked = false;
      aspectLock.disabled = true;
      resetButton.disabled = true;
      status.textContent = "パーツを選択してください";
      anchorSliderX.disabled = true;
      anchorSliderY.disabled = true;
      anchorShare.disabled = true;
      anchorDragToggle.disabled = true;
      anchorAutoReset.disabled = true;
      anchorStatus.textContent = "パーツを選択してください";
      return;
    }

    const locked = Boolean(part.locked);

    // 表示だけ丸める（内部値・保存データは変更しない）
    const fmt = (v, d) => {
      const n = Number(v);
      return Number.isFinite(n) ? String(Math.round(n * 10 ** d) / 10 ** d) : "";
    };
    fields.x.value = fmt(part.x ?? 0, 2);
    fields.y.value = fmt(part.y ?? 0, 2);
    fields.scaleX.value = fmt(part.scaleX ?? 1, 3);
    fields.scaleY.value = fmt(part.scaleY ?? 1, 3);
    fields.rotation.value = fmt(part.rotation ?? 0, 1);

    Object.values(fields).forEach(input => {
      input.disabled = locked;
    });

    aspectLock.disabled = locked;
    resetButton.disabled = locked;

    status.textContent = locked
      ? "🔒 このパーツはロックされています"
      : "選択中のパーツを変形できます";

    // アンカー表示 (操作中はスライダーを上書きしない)
    const anchorX = Number.isFinite(part.anchorX) ? part.anchorX : 0.5;
    const anchorY = Number.isFinite(part.anchorY) ? part.anchorY : 0.5;
    if (!anchorGesture) {
      anchorSliderX.value = String(Math.round(
        Math.min(200, Math.max(-100, anchorX * 100))));
      anchorSliderY.value = String(Math.round(
        Math.min(200, Math.max(-100, anchorY * 100))));
    }
    anchorOutX.textContent = `${Math.round(anchorX * 100)}%`;
    anchorOutY.textContent = `${Math.round(anchorY * 100)}%`;
    anchorSliderX.disabled = locked;
    anchorSliderY.disabled = locked;
    anchorShare.disabled = locked;
    anchorDragToggle.disabled = locked;
    anchorAutoReset.disabled = locked;
    if (locked) {
      anchorStatus.textContent =
        "🔒 ロック中はアンカーを変えられません";
    } else if (!anchorGesture) {
      const targets = anchorTargetParts(
        state, part, anchorShare.checked);
      const lockedCount = targets.filter(item => item.locked).length;
      anchorStatus.textContent =
        `${part.name || "パーツ"}: 横${Math.round(anchorX * 100)}% `
        + `縦${Math.round(anchorY * 100)}%`
        + `（${part.anchorManual ? "手動" : "自動"}）`
        + (targets.length > 1
          ? `／同じ部位${targets.length}個に合わせます` : "")
        + (lockedCount
          ? `／🔒${lockedCount}個はそのまま` : "");
    }
  }

  function updateTransform(key, input) {
    const part = getSelectedPart();

    if (!part || part.locked) {
      refreshPartTransformUI();
      return;
    }

    const value = Number(input.value);

    if (!Number.isFinite(value)) {
      refreshPartTransformUI();
      return;
    }

    if (key === "scaleX" || key === "scaleY") {
      if (value < 0.01 || value > 20) {
        refreshPartTransformUI();
        return;
      }
    }

    if (key === "x" || key === "y") {
      if (value < -100000 || value > 100000) {
        refreshPartTransformUI();
        return;
      }
    }

    if (key === "rotation" && Math.abs(value) > 360000) {
      refreshPartTransformUI();
      return;
    }

    if (aspectLock.checked && key === "scaleX") {
      const oldX = Number(part.scaleX ?? 1);
      const oldY = Number(part.scaleY ?? 1);
      const ratio = oldY / oldX;

      const newY = value * ratio;

      if (newY < 0.01 || newY > 20) {
        refreshPartTransformUI();
        return;
      }

      part.scaleX = value;
      part.scaleY = newY;

    } else if (aspectLock.checked && key === "scaleY") {
      const oldX = Number(part.scaleX ?? 1);
      const oldY = Number(part.scaleY ?? 1);
      const ratio = oldX / oldY;

      const newX = value * ratio;

      if (newX < 0.01 || newX > 20) {
        refreshPartTransformUI();
        return;
      }

      part.scaleY = value;
      part.scaleX = newX;

    } else {
      part[key] = value;
    }

    state.project.modified = true;

    // 変形後の状態を履歴に保存
    recordHistory(state);

    state.requestRender?.();
    refreshPartTransformUI();
  }

  Object.entries(fields).forEach(([key, input]) => {
    input.addEventListener("change", () => {
      updateTransform(key, input);
    });
  });

  resetButton.addEventListener("click", () => {
    const part = getSelectedPart();

    if (!part || part.locked) return;

    part.x = 0;
    part.y = 0;
    part.scaleX = 1;
    part.scaleY = 1;
    part.rotation = 0;

    aspectLock.checked = false;

    state.project.modified = true;

    recordHistory(state);

    state.requestRender?.();
    refreshPartTransformUI();
  });

  // ---------- アンカー操作 ----------

  function beginAnchorGesture() {
    const part = getSelectedPart();
    if (!part || part.locked) return null;
    const targets = anchorTargetParts(state, part, anchorShare.checked)
      .filter(item => !item.locked
        && Number(item.width) > 0 && Number(item.height) > 0);
    if (!targets.some(item => item.id === part.id)) return null;
    anchorGesture = {
      selectedId: part.id,
      snaps: targets.map(snapshotAnchorPart),
      recorded: false,
      moved: false
    };
    anchorGesture.selectedSnap = anchorGesture.snaps.find(
      snap => snap.part.id === part.id);
    return anchorGesture;
  }

  function applyAnchorGesture(absX, absY) {
    const gesture = anchorGesture;
    if (!gesture) return;
    if (!gesture.recorded) {
      // 変更前の状態を先に記録し、Undo 1回で戻れるようにする
      recordHistory(state);
      gesture.recorded = true;
    }
    for (const snap of gesture.snaps) {
      applyAnchorAbsolute(snap, absX, absY);
    }
    gesture.moved = true;
    if (state.project) state.project.modified = true;
    const part = getSelectedPart();
    if (part) {
      anchorOutX.textContent =
        `${Math.round((part.anchorX ?? 0.5) * 100)}%`;
      anchorOutY.textContent =
        `${Math.round((part.anchorY ?? 0.5) * 100)}%`;
      anchorStatus.textContent =
        `アンカー 横${anchorOutX.textContent} `
        + `縦${anchorOutY.textContent}（手動）`;
    }
    state.requestRender?.();
    positionAnchorMarker();
  }

  function endAnchorGesture() {
    if (!anchorGesture) return;
    const moved = anchorGesture.moved;
    anchorGesture = null;
    if (moved) {
      // 変更後の状態を1回だけ記録 (Undo 1回 = 操作前)
      recordHistory(state);
    }
    refreshPartTransformUI();
  }

  function sliderAnchorPoint() {
    const snap = anchorGesture?.selectedSnap;
    if (!snap) return null;
    return {
      x: snap.x + Number(anchorSliderX.value) / 100 * snap.width,
      y: snap.y + Number(anchorSliderY.value) / 100 * snap.height
    };
  }

  for (const slider of [anchorSliderX, anchorSliderY]) {
    slider.addEventListener("input", () => {
      if (!anchorGesture && !beginAnchorGesture()) {
        refreshPartTransformUI();
        return;
      }
      const point = sliderAnchorPoint();
      if (point) applyAnchorGesture(point.x, point.y);
    });
    slider.addEventListener("change", endAnchorGesture);
  }
  anchorShare.addEventListener("change", refreshPartTransformUI);

  anchorAutoReset.addEventListener("click", () => {
    const part = getSelectedPart();
    if (!part || part.locked) {
      anchorStatus.textContent = part
        ? "🔒 ロック中はアンカーを変えられません"
        : "パーツを選択してください";
      return;
    }
    const gesture = beginAnchorGesture();
    if (!gesture) return;
    const name = String(part.name || "");
    const isMouth = isMouthPart(part)
      && !name.startsWith("expression:")
      && !name.startsWith("region:");
    let absX;
    let absY;
    if (isMouth) {
      const group = mouthGroupAnchor(state);
      absX = group ? group.x
        : gesture.selectedSnap.x + gesture.selectedSnap.width / 2;
      absY = group ? group.y
        : gesture.selectedSnap.y + gesture.selectedSnap.height * 0.12;
    } else if (isEyePart(part)
        && !name.startsWith("expression:")
        && !name.startsWith("region:")) {
      absX = gesture.selectedSnap.x + gesture.selectedSnap.width / 2;
      absY = gesture.selectedSnap.y + gesture.selectedSnap.height * 0.88;
    } else {
      absX = gesture.selectedSnap.x + gesture.selectedSnap.width / 2;
      absY = gesture.selectedSnap.y + gesture.selectedSnap.height / 2;
    }
    applyAnchorGesture(absX, absY);
    // 自動に戻す: 手動印を外し、口は共有アンカーとして扱う
    for (const snap of gesture.snaps) {
      snap.part.anchorManual = false;
      if (isMouth) snap.part.mouthGroupAnchor = true;
    }
    endAnchorGesture();
    anchorStatus.textContent = "アンカーを自動の位置に戻しました";
  });

  // ----- キャンバス上のドラッグマーカー -----

  let anchorMarker = document.getElementById("anchorDragMarker");
  if (!anchorMarker) {
    anchorMarker = document.createElement("div");
    anchorMarker.id = "anchorDragMarker";
    anchorMarker.setAttribute("role", "button");
    anchorMarker.setAttribute("aria-label", "アンカーマーカー（ドラッグで移動）");
    anchorMarker.textContent = "◎";
    anchorMarker.style.cssText =
      "position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;"
      + "display:none;align-items:center;justify-content:center;"
      + "font-size:30px;line-height:1;color:#e91e63;"
      + "text-shadow:0 0 4px #fff,0 0 4px #fff;"
      + "z-index:11900;touch-action:none;cursor:grab;"
      + "user-select:none;-webkit-user-select:none;"
      + "-webkit-touch-callout:none";
    document.body.appendChild(anchorMarker);
  }

  let anchorBar = document.getElementById("anchorDragBar");
  if (!anchorBar) {
    anchorBar = document.createElement("div");
    anchorBar.id = "anchorDragBar";
    anchorBar.style.cssText =
      "position:fixed;left:8px;right:8px;"
      + "bottom:calc(76px + env(safe-area-inset-bottom));"
      + "display:none;align-items:center;gap:8px;z-index:11900;"
      + "background:rgba(255,245,248,.96);color:#4a2436;"
      + "border:1px solid #f3b8cd;border-radius:14px;padding:6px 10px;"
      + "font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.18)";
    anchorBar.innerHTML =
      `<span data-anchor-readout style="flex:1"></span>`
      + `<button type="button" data-anchor-done `
      + `style="min-width:64px;min-height:44px">完了</button>`;
    document.body.appendChild(anchorBar);
  }
  const anchorReadout = anchorBar.querySelector("[data-anchor-readout]");

  function positionAnchorMarker() {
    if (!anchorDragMode) return;
    const part = getSelectedPart();
    const canvas = state.canvas
      || document.getElementById("live2dCanvas");
    if (!part || !canvas) {
      anchorMarker.style.display = "none";
      anchorReadout.textContent = "パーツを選択してください";
      return;
    }
    if (part.locked) {
      anchorMarker.style.display = "none";
      anchorReadout.textContent =
        "🔒 ロック中はアンカーを変えられません";
      return;
    }
    const width = Number(part.width) || 0;
    const height = Number(part.height) || 0;
    const point = partPointToScreen(
      state, part,
      width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5),
      height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
    const rect = canvas.getBoundingClientRect();
    anchorMarker.style.display = "flex";
    anchorMarker.style.left = `${rect.left + point.x}px`;
    anchorMarker.style.top = `${rect.top + point.y}px`;
    anchorReadout.textContent =
      `◎ ${part.name || "パーツ"}のアンカー `
      + `横${Math.round((part.anchorX ?? 0.5) * 100)}% `
      + `縦${Math.round((part.anchorY ?? 0.5) * 100)}%`
      + "（ドラッグで移動）";
  }

  function anchorMarkerLoop() {
    if (!anchorDragMode) {
      anchorRafId = null;
      return;
    }
    positionAnchorMarker();
    anchorRafId = requestAnimationFrame(anchorMarkerLoop);
  }

  function setAnchorDragMode(on) {
    anchorDragMode = on;
    anchorDragToggle.setAttribute("aria-pressed", String(on));
    anchorDragToggle.textContent = on
      ? "◎ ドラッグ中（タップで終了）"
      : "◎ キャンバスでドラッグ";
    anchorBar.style.display = on ? "flex" : "none";
    if (on) {
      // 絵が見えるようドロワーを閉じる
      state.closeSidePanel?.();
      positionAnchorMarker();
      if (anchorRafId === null) {
        anchorRafId = requestAnimationFrame(anchorMarkerLoop);
      }
    } else {
      anchorMarker.style.display = "none";
      endAnchorGesture();
    }
  }

  anchorDragToggle.addEventListener("click", () => {
    if (anchorDragMode) {
      setAnchorDragMode(false);
      return;
    }
    const part = getSelectedPart();
    if (!part) {
      anchorStatus.textContent = "パーツを選択してください";
      return;
    }
    if (part.locked) {
      anchorStatus.textContent =
        "🔒 ロック中はアンカーを変えられません";
      return;
    }
    setAnchorDragMode(true);
  });

  anchorBar.querySelector("[data-anchor-done]")
    .addEventListener("click", () => setAnchorDragMode(false));

  document.addEventListener("keydown", event => {
    if (anchorDragMode && event.key === "Escape") {
      setAnchorDragMode(false);
    }
  });

  anchorMarker.addEventListener("pointerdown", event => {
    event.preventDefault();
    event.stopPropagation();
    if (!beginAnchorGesture()) {
      positionAnchorMarker();
      return;
    }
    anchorMarker.setPointerCapture?.(event.pointerId);
    anchorMarker.style.cursor = "grabbing";
  });

  anchorMarker.addEventListener("pointermove", event => {
    if (!anchorGesture) return;
    event.preventDefault();
    event.stopPropagation();
    const snap = anchorGesture.selectedSnap;
    const canvas = state.canvas
      || document.getElementById("live2dCanvas");
    if (!snap || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const point = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
    // ジェスチャ開始時点のパーツで逆変換する (補正で x/y が
    // 動いても指の位置からずれない)
    const startPart = {
      ...snap.part,
      x: snap.x, y: snap.y,
      width: snap.width, height: snap.height,
      anchorX: snap.anchorX, anchorY: snap.anchorY,
      scaleX: snap.scaleX, scaleY: snap.scaleY,
      rotation: snap.rotation,
      physicsOffsetX: 0, physicsOffsetY: 0, physicsRotation: 0
    };
    if (snap.pivotX !== null) startPart.pivotX = snap.pivotX;
    else delete startPart.pivotX;
    if (snap.pivotY !== null) startPart.pivotY = snap.pivotY;
    else delete startPart.pivotY;
    const local = screenToPartLocal(point, startPart, state);
    const ratioX = Math.min(2, Math.max(-1, local.x / snap.width));
    const ratioY = Math.min(2, Math.max(-1, local.y / snap.height));
    anchorSliderX.value = String(Math.round(ratioX * 100));
    anchorSliderY.value = String(Math.round(ratioY * 100));
    applyAnchorGesture(
      snap.x + ratioX * snap.width,
      snap.y + ratioY * snap.height);
  });

  const finishMarkerDrag = event => {
    if (!anchorGesture) return;
    event.stopPropagation();
    anchorMarker.style.cursor = "grab";
    endAnchorGesture();
  };
  anchorMarker.addEventListener("pointerup", finishMarkerDrag);
  anchorMarker.addEventListener("pointercancel", finishMarkerDrag);

  state.refreshPartTransformUI = refreshPartTransformUI;

  refreshPartTransformUI();

  console.log("Part Transform UI: Ready");
}
