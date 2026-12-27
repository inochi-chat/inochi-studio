
import { recordHistory } from "../core/history-manager.js?v=10100";

export const PAINT_BLEND_MODES = [
  { value: "source-over", label: "通常" },
  { value: "multiply", label: "乗算" },
  { value: "screen", label: "スクリーン" },
  { value: "overlay", label: "オーバーレイ" },
  { value: "darken", label: "比較（暗）" },
  { value: "lighten", label: "比較（明）" },
  { value: "color-dodge", label: "覆い焼きカラー" },
  { value: "color-burn", label: "焼き込みカラー" },
  { value: "hard-light", label: "ハードライト" },
  { value: "soft-light", label: "ソフトライト" },
  { value: "difference", label: "差の絶対値" },
  { value: "exclusion", label: "除外" },
  { value: "lighter", label: "加算" }
];

function getNextLayerId(layers) {
  let maxId = 0;

  for (const layer of layers) {
    const match = String(layer.id).match(/^paint_layer_(\d+)$/);

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

function isValidBlendMode(mode) {
  return PAINT_BLEND_MODES.some(item => item.value === mode);
}

function normalizeLayer(layer, index) {
  return {
    ...layer,

    name: String(
      layer.name || `レイヤー ${index + 1}`
    ).slice(0, 30),

    visible: layer.visible !== false,

    opacity: Number.isFinite(layer.opacity)
      ? Math.max(0, Math.min(1, layer.opacity))
      : 1,

    blendMode: isValidBlendMode(layer.blendMode)
      ? layer.blendMode
      : "source-over",

    clipToBelow: layer.clipToBelow === true,

    maskLayerId:
      typeof layer.maskLayerId === "string"
        ? layer.maskLayerId
        : null,

    maskInverted: layer.maskInverted === true
  };
}

function refreshLayerUIs(state) {
  state.refreshPaintLayersUI?.();
  state.refreshPaintLayerEffectsUI?.();
}

export function initializePaintLayers(state) {
  if (!Array.isArray(state.paintLayers) || !state.paintLayers.length) {
    state.paintLayers = [{
      id: "paint_layer_1",
      name: "レイヤー 1",
      visible: true,
      opacity: 1,
      blendMode: "source-over",
      clipToBelow: false,
      maskLayerId: null,
      maskInverted: false
    }];
  } else {
    state.paintLayers = state.paintLayers.map(normalizeLayer);
  }

  state.paintLayerNextId = getNextLayerId(state.paintLayers);

  state.activePaintLayerId =
    state.paintLayers.some(
      layer => layer.id === state.activePaintLayerId
    )
      ? state.activePaintLayerId
      : state.paintLayers[0].id;

  const validIds = new Set(
    state.paintLayers.map(layer => layer.id)
  );

  for (const layer of state.paintLayers) {
    if (
      !layer.maskLayerId ||
      layer.maskLayerId === layer.id ||
      !validIds.has(layer.maskLayerId)
    ) {
      layer.maskLayerId = null;
      layer.maskInverted = false;
    }
  }

  for (const part of state.parts || []) {
    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }

    for (const stroke of part.paintStrokes) {
      if (
        !stroke.layerId ||
        !validIds.has(stroke.layerId)
      ) {
        stroke.layerId = state.paintLayers[0].id;
      }
    }
  }

  createPaintLayersUI(state);
  refreshLayerUIs(state);

  console.log("Paint Layer Manager: Ready");
}

export function createPaintLayer(state) {
  const number = state.paintLayerNextId++;

  const layer = {
    id: `paint_layer_${number}`,
    name: `レイヤー ${number}`,
    visible: true,
    opacity: 1,
    blendMode: "source-over",

    // クリッピング・マスクの初期設定
    clipToBelow: false,
    maskLayerId: null,
    maskInverted: false
  };

  recordHistory(state);

  state.paintLayers.unshift(layer); // 先頭=最前面。追加直後から上に描ける
  state.activePaintLayerId = layer.id;

  recordHistory(state);

  refreshLayerUIs(state);
  state.requestRender?.();

  return layer;
}

export function selectPaintLayer(state, layerId) {
  if (!state.paintLayers?.some(layer => layer.id === layerId)) {
    return false;
  }

  state.activePaintLayerId = layerId;

  refreshLayerUIs(state);

  return true;
}

export function renamePaintLayer(state, layerId, name) {
  const layer = state.paintLayers?.find(
    item => item.id === layerId
  );

  const nextName = String(name || "").trim();

  if (!layer || !nextName || nextName === layer.name) {
    return false;
  }

  recordHistory(state);

  layer.name = nextName.slice(0, 30);

  recordHistory(state);

  refreshLayerUIs(state);
  state.requestRender?.();

  return true;
}

export function setPaintLayerVisibility(state, layerId, visible) {
  const layer = state.paintLayers?.find(
    item => item.id === layerId
  );

  if (!layer) return false;

  if (layer.visible === Boolean(visible)) {
    return true;
  }

  recordHistory(state);

  layer.visible = Boolean(visible);

  recordHistory(state);

  refreshLayerUIs(state);
  state.requestRender?.();

  return true;
}

export function setPaintLayerOpacity(state, layerId, opacity) {
  const layer = state.paintLayers?.find(
    item => item.id === layerId
  );

  if (!layer || !Number.isFinite(opacity)) {
    return false;
  }

  layer.opacity = Math.max(0, Math.min(1, opacity));

  if (state.project) {
    state.project.modified = true;
  }

  state.requestRender?.();

  return true;
}

export function setPaintLayerBlendMode(state, layerId, blendMode) {
  const layer = state.paintLayers?.find(
    item => item.id === layerId
  );

  if (!layer || !isValidBlendMode(blendMode)) {
    return false;
  }

  if (layer.blendMode === blendMode) {
    return true;
  }

  recordHistory(state);

  layer.blendMode = blendMode;

  recordHistory(state);

  refreshLayerUIs(state);
  state.requestRender?.();

  return true;
}

export function movePaintLayer(state, layerId, direction) {
  const index = state.paintLayers.findIndex(
    layer => layer.id === layerId
  );

  const target = index + direction;

  if (
    index < 0 ||
    target < 0 ||
    target >= state.paintLayers.length
  ) {
    return false;
  }

  recordHistory(state);

  [
    state.paintLayers[index],
    state.paintLayers[target]
  ] = [
    state.paintLayers[target],
    state.paintLayers[index]
  ];

  recordHistory(state);

  refreshLayerUIs(state);
  state.requestRender?.();

  return true;
}

export function deletePaintLayer(state, layerId) {
  if (state.paintLayers.length <= 1) {
    alert("最後のレイヤーは削除できません。");
    return false;
  }

  const index = state.paintLayers.findIndex(
    layer => layer.id === layerId
  );

  if (index < 0) return false;

  const layer = state.paintLayers[index];

  if (!confirm(
    `「${layer.name}」と、そのレイヤーの塗りを削除しますか？`
  )) {
    return false;
  }

  recordHistory(state);

  for (const part of state.parts || []) {
    part.paintStrokes = (part.paintStrokes || []).filter(
      stroke => stroke.layerId !== layerId
    );
  }

  state.paintLayers.splice(index, 1);

  // 削除したレイヤーを参照するマスクを解除
  for (const otherLayer of state.paintLayers) {
    if (otherLayer.maskLayerId === layerId) {
      otherLayer.maskLayerId = null;
      otherLayer.maskInverted = false;
    }
  }

  if (state.activePaintLayerId === layerId) {
    state.activePaintLayerId =
      state.paintLayers[Math.max(0, index - 1)].id;
  }

  state.paintLayerNextId = getNextLayerId(
    state.paintLayers
  );

  recordHistory(state);

  refreshLayerUIs(state);
  state.requestRender?.();

  return true;
}

function createPaintLayersUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) return;

  document.getElementById("paintLayersPanel")?.remove();

  const panel = document.createElement("section");

  panel.id = "paintLayersPanel";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">🗂️ ペイントレイヤー</div>

    <button type="button" id="addPaintLayer" class="paint-layer-add">
      ＋ レイヤーを追加
    </button>

    <div id="paintLayerList"></div>

    <div class="paint-layer-help">
      上にあるレイヤーほど前面に表示されます。
    </div>
  `;

  const style = document.createElement("style");

  style.textContent = `
    #paintLayersPanel {
      padding-bottom: 16px;
    }

    #paintLayersPanel .paint-layer-add,
    #paintLayersPanel .paint-layer-action {
      min-height: 38px;
      padding: 6px 9px;
      border: 1px solid #55536e;
      border-radius: 8px;
      background: #29283b;
      color: white;
      font-size: 12px;
    }

    #paintLayersPanel .paint-layer-add {
      width: 100%;
      margin-bottom: 10px;
    }

    #paintLayersPanel .paint-layer-item {
      padding: 9px;
      margin-top: 8px;
      border: 1px solid #55536e;
      border-radius: 9px;
      background: #242337;
    }

    #paintLayersPanel .paint-layer-item.active {
      border-color: #a78bfa;
      background: #35304d;
    }

    #paintLayersPanel .paint-layer-top {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    #paintLayersPanel .paint-layer-name {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
      color: white;
      font-size: 13px;
      text-align: left;
      background: transparent;
      border: 0;
      padding: 7px 2px;
    }

    #paintLayersPanel .paint-layer-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-top: 7px;
    }

    #paintLayersPanel .paint-layer-opacity {
      width: 100%;
      margin-top: 8px;
    }

    #paintLayersPanel .paint-layer-help {
      margin-top: 9px;
      color: #aaa8bd;
      font-size: 11px;
      line-height: 1.5;
    }

    #paintLayersPanel .paint-layer-blend {
      display: block;
      width: 100%;
      min-height: 36px;
      margin-top: 9px;
      padding: 6px 8px;
      border: 1px solid #55536e;
      border-radius: 7px;
      background: #29283b;
      color: white;
      font-size: 12px;
    }
  `;

  panel.append(style);
  leftPanel.append(panel);

  panel.querySelector("#addPaintLayer").addEventListener(
    "click",
    () => createPaintLayer(state)
  );

  state.refreshPaintLayersUI = () => {
    const list = panel.querySelector("#paintLayerList");

    if (!list) return;

    list.replaceChildren();

    state.paintLayers.forEach((layer, index) => {
      const item = document.createElement("div");

      item.className =
        "paint-layer-item" +
        (
          layer.id === state.activePaintLayerId
            ? " active"
            : ""
        );

      const top = document.createElement("div");
      top.className = "paint-layer-top";

      const visibility = document.createElement("button");

      visibility.type = "button";
      visibility.className = "paint-layer-action";
      visibility.textContent = layer.visible ? "👁" : "🚫";
      visibility.title = "表示・非表示";

      visibility.addEventListener("click", () => {
        setPaintLayerVisibility(
          state,
          layer.id,
          !layer.visible
        );
      });

      const name = document.createElement("button");

      name.type = "button";
      name.className = "paint-layer-name";
      name.textContent = layer.name;

      name.addEventListener("click", () => {
        selectPaintLayer(state, layer.id);
      });

      const rename = document.createElement("button");

      rename.type = "button";
      rename.className = "paint-layer-action";
      rename.textContent = "名前";

      rename.addEventListener("click", () => {
        const nextName = prompt(
          "レイヤー名を入力してください",
          layer.name
        );

        if (nextName !== null) {
          renamePaintLayer(state, layer.id, nextName);
        }
      });

      top.append(visibility, name, rename);

      const blendLabel = document.createElement("div");

      blendLabel.className = "paint-layer-help";
      blendLabel.textContent = "合成モード";

      const blendSelect = document.createElement("select");

      blendSelect.className = "paint-layer-blend";
      blendSelect.setAttribute(
        "aria-label",
        "合成モード"
      );

      for (const mode of PAINT_BLEND_MODES) {
        const option = document.createElement("option");

        option.value = mode.value;
        option.textContent = mode.label;

        blendSelect.append(option);
      }

      blendSelect.value = isValidBlendMode(layer.blendMode)
        ? layer.blendMode
        : "source-over";

      blendSelect.addEventListener("change", () => {
        setPaintLayerBlendMode(
          state,
          layer.id,
          blendSelect.value
        );
      });

      const opacityLabel = document.createElement("div");

      opacityLabel.className = "paint-layer-help";
      opacityLabel.textContent =
        `不透明度：${Math.round((layer.opacity ?? 1) * 100)}%`;

      const opacity = document.createElement("input");

      opacity.type = "range";
      opacity.className = "paint-layer-opacity";
      opacity.min = "0";
      opacity.max = "100";
      opacity.step = "1";
      opacity.value = String(
        Math.round((layer.opacity ?? 1) * 100)
      );

      opacity.addEventListener("focus", () => {
        recordHistory(state);
      });

      opacity.addEventListener("input", () => {
        const value = Number(opacity.value);

        setPaintLayerOpacity(
          state,
          layer.id,
          value / 100
        );

        opacityLabel.textContent =
          `不透明度：${value}%`;
      });

      opacity.addEventListener("change", () => {
        recordHistory(state);
      });

      const actions = document.createElement("div");

      actions.className = "paint-layer-actions";

      const up = document.createElement("button");

      up.type = "button";
      up.className = "paint-layer-action";
      up.textContent = "↑ 上へ";
      up.disabled = index === state.paintLayers.length - 1;

      up.addEventListener("click", () => {
        movePaintLayer(state, layer.id, 1);
      });

      const down = document.createElement("button");

      down.type = "button";
      down.className = "paint-layer-action";
      down.textContent = "↓ 下へ";
      down.disabled = index === 0;

      down.addEventListener("click", () => {
        movePaintLayer(state, layer.id, -1);
      });

      const remove = document.createElement("button");

      remove.type = "button";
      remove.className = "paint-layer-action";
      remove.textContent = "削除";
      remove.disabled = state.paintLayers.length <= 1;

      remove.addEventListener("click", () => {
        deletePaintLayer(state, layer.id);
      });

      actions.append(up, down, remove);

      item.append(
        top,
        blendLabel,
        blendSelect,
        opacityLabel,
        opacity,
        actions
      );

      list.append(item);
    });
  };
}
