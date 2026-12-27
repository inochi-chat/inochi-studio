
import { recordHistory } from "../core/history-manager.js?v=10100";

function getActiveLayer(state) {
  return state.paintLayers?.find(
    layer => layer.id === state.activePaintLayerId
  ) || state.paintLayers?.[0] || null;
}

function updateLayer(state, layer, changes) {
  if (!layer) return false;

  const changed = Object.entries(changes).some(
    ([key, value]) => layer[key] !== value
  );

  if (!changed) return true;

  recordHistory(state);

  Object.assign(layer, changes);

  recordHistory(state);

  state.project && (state.project.modified = true);
  state.refreshPaintLayerEffectsUI?.();
  state.refreshPaintLayersUI?.();
  state.requestRender?.();

  return true;
}

export function initializePaintLayerEffects(state) {
  if (!Array.isArray(state.paintLayers)) {
    state.paintLayers = [];
  }

  for (const layer of state.paintLayers) {
    layer.clipToBelow = layer.clipToBelow === true;
    layer.maskLayerId =
      typeof layer.maskLayerId === "string"
        ? layer.maskLayerId
        : null;
    layer.maskInverted = layer.maskInverted === true;
  }

  const leftPanel = document.querySelector(".left-panel");
  if (!leftPanel) return;

  document.getElementById("paintLayerEffectsPanel")?.remove();

  const panel = document.createElement("section");
  panel.id = "paintLayerEffectsPanel";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">🎭 レイヤークリッピング・マスク</div>

    <label class="paint-effect-label" for="paintEffectLayer">
      設定するレイヤー
    </label>
    <select id="paintEffectLayer" class="paint-effect-select"></select>

    <label class="paint-effect-check">
      <input type="checkbox" id="paintClipToBelow">
      下のレイヤーにクリッピング
    </label>

    <div class="paint-effect-divider"></div>

    <label class="paint-effect-label" for="paintMaskSource">
      マスク元レイヤー
    </label>
    <select id="paintMaskSource" class="paint-effect-select"></select>

    <label class="paint-effect-check">
      <input type="checkbox" id="paintMaskInverted">
      マスクを反転
    </label>

    <div class="paint-effect-help">
      クリッピングは下のレイヤーの描画範囲を基準にします。
      マスクは別のレイヤーの透明部分を基準に表示範囲を調整します。
    </div>
  `;

  const style = document.createElement("style");
  style.textContent = `
    #paintLayerEffectsPanel {
      padding-bottom: 16px;
    }

    #paintLayerEffectsPanel .paint-effect-label {
      display: block;
      margin: 10px 0 5px;
      color: #c9c7d8;
      font-size: 12px;
    }

    #paintLayerEffectsPanel .paint-effect-select {
      width: 100%;
      min-height: 38px;
      padding: 7px;
      border: 1px solid #55536e;
      border-radius: 7px;
      background: #29283b;
      color: white;
      font-size: 12px;
    }

    #paintLayerEffectsPanel .paint-effect-check {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
      color: white;
      font-size: 12px;
    }

    #paintLayerEffectsPanel .paint-effect-check input {
      width: 18px;
      height: 18px;
    }

    #paintLayerEffectsPanel .paint-effect-divider {
      height: 1px;
      margin: 14px 0;
      background: #55536e;
    }

    #paintLayerEffectsPanel .paint-effect-help {
      margin-top: 12px;
      color: #aaa8bd;
      font-size: 11px;
      line-height: 1.6;
    }
  `;

  panel.append(style);
  leftPanel.append(panel);

  const layerSelect = panel.querySelector("#paintEffectLayer");
  const clipCheckbox = panel.querySelector("#paintClipToBelow");
  const maskSelect = panel.querySelector("#paintMaskSource");
  const invertedCheckbox = panel.querySelector("#paintMaskInverted");

  function refresh() {
    const layers = state.paintLayers || [];
    const active = getActiveLayer(state);

    layerSelect.replaceChildren();

    for (const layer of layers) {
      const option = document.createElement("option");
      option.value = layer.id;
      option.textContent = layer.name;
      layerSelect.append(option);
    }

    if (!active) {
      clipCheckbox.checked = false;
      clipCheckbox.disabled = true;
      maskSelect.disabled = true;
      invertedCheckbox.disabled = true;
      return;
    }

    layerSelect.value = active.id;

    clipCheckbox.checked = active.clipToBelow === true;
    clipCheckbox.disabled =
      layers.indexOf(active) === layers.length - 1;

    maskSelect.replaceChildren();

    const none = document.createElement("option");
    none.value = "";
    none.textContent = "なし";
    maskSelect.append(none);

    for (const layer of layers) {
      if (layer.id === active.id) continue;

      const option = document.createElement("option");
      option.value = layer.id;
      option.textContent = layer.name;
      maskSelect.append(option);
    }

    const validMask = layers.some(
      layer =>
        layer.id === active.maskLayerId &&
        layer.id !== active.id
    );

    maskSelect.value = validMask ? active.maskLayerId : "";
    maskSelect.disabled = layers.length <= 1;

    invertedCheckbox.checked = active.maskInverted === true;
    invertedCheckbox.disabled = !validMask;
  }

  layerSelect.addEventListener("change", () => {
    state.activePaintLayerId = layerSelect.value;
    refresh();
    state.refreshPaintLayersUI?.();
  });

  clipCheckbox.addEventListener("change", () => {
    const layer = getActiveLayer(state);
    if (!layer) return;

    updateLayer(state, layer, {
      clipToBelow: clipCheckbox.checked
    });
  });

  maskSelect.addEventListener("change", () => {
    const layer = getActiveLayer(state);
    if (!layer) return;

    updateLayer(state, layer, {
      maskLayerId: maskSelect.value || null,
      maskInverted: maskSelect.value
        ? layer.maskInverted === true
        : false
    });
  });

  invertedCheckbox.addEventListener("change", () => {
    const layer = getActiveLayer(state);
    if (!layer || !layer.maskLayerId) return;

    updateLayer(state, layer, {
      maskInverted: invertedCheckbox.checked
    });
  });

  state.refreshPaintLayerEffectsUI = refresh;
  refresh();

  console.log("Paint Layer Effects: Ready");
}
