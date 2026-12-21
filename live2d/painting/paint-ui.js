
import {
  setPaintSettings,
  clearPartPaint
} from "./paint-manager.js";

const COLOR_PRESETS = [
  "#ff6699",
  "#ff3366",
  "#ff9900",
  "#ffcc33",
  "#ffff66",
  "#66cc66",
  "#33cccc",
  "#3399ff",
  "#6666ff",
  "#9966ff",
  "#ffffff",
  "#222222"
];

const SIZE_PRESETS = [2, 4, 8, 12, 20, 32, 48, 72];

export function initializePaintUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) {
    console.warn("Paint UI: 左パネルがありません");
    return;
  }

  document.getElementById("paintSettings")?.remove();

  const panel = document.createElement("section");

  panel.id = "paintSettings";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">
      🎨 ブラシ・塗り設定
    </div>

    <div class="paint-control">
      <div class="paint-label">描画モード</div>

      <div class="paint-mode-buttons">
        <button
          type="button"
          id="paintBrushMode"
          class="paint-action-button"
        >
          ✎ ブラシ
        </button>

        <button
          type="button"
          id="paintEraserButton"
          class="paint-action-button"
        >
          ◯ 消しゴム
        </button>
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">カラー</div>

      <input
        type="color"
        id="paintColor"
        value="#ff6699"
        class="paint-color-input"
      >

      <div id="paintColorPresets" class="paint-color-grid">
        ${COLOR_PRESETS.map(color => `
          <button
            type="button"
            class="paint-color-button"
            data-color="${color}"
            style="background:${color};"
            aria-label="${color}"
            title="${color}"
          ></button>
        `).join("")}
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">
        太さ
        <span id="paintSizeValue">12 px</span>
      </div>

      <input
        type="range"
        id="paintSize"
        min="1"
        max="200"
        value="12"
        class="paint-range"
      >

      <div id="paintSizePresets" class="paint-size-grid">
        ${SIZE_PRESETS.map(size => `
          <button
            type="button"
            class="paint-size-button"
            data-size="${size}"
          >${size}</button>
        `).join("")}
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">
        不透明度
        <span id="paintOpacityValue">100%</span>
      </div>

      <input
        type="range"
        id="paintOpacity"
        min="0"
        max="100"
        value="100"
        class="paint-range"
      >
    </div>

    <div class="paint-control">
      <div class="paint-label">操作</div>

      <button
        type="button"
        id="clearPaintButton"
        class="paint-danger-button"
      >
        🗑 選択パーツの塗りを全消去
      </button>
    </div>

    <div id="paintModeStatus" class="paint-status">
      ブラシ設定を準備しています
    </div>

    <style>
      #paintSettings {
        display: block;
        padding-bottom: 16px;
      }

      #paintSettings .paint-control {
        margin-top: 14px;
      }

      #paintSettings .paint-label {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
        font-size: 13px;
        font-weight: 600;
      }

      #paintSettings .paint-mode-buttons {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }

      #paintSettings .paint-action-button {
        min-height: 46px;
        border: 1px solid #55536e;
        border-radius: 9px;
        background: #29283b;
        color: white;
        font-size: 14px;
        touch-action: manipulation;
      }

      #paintSettings .paint-action-button.active {
        background: #7655c9;
        border-color: #b49aff;
      }

      #paintSettings .paint-color-input {
        width: 100%;
        height: 42px;
        border: 0;
        border-radius: 8px;
        background: transparent;
      }

      #paintSettings .paint-color-grid {
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: 8px;
        margin-top: 10px;
      }

      #paintSettings .paint-color-button {
        width: 100%;
        min-width: 0;
        aspect-ratio: 1;
        border: 2px solid rgba(255,255,255,.4);
        border-radius: 8px;
      }

      #paintSettings .paint-color-button.active {
        outline: 3px solid #a78bfa;
        outline-offset: 2px;
      }

      #paintSettings .paint-range {
        width: 100%;
        min-height: 32px;
        accent-color: #a78bfa;
        touch-action: pan-y;
      }

      #paintSettings .paint-size-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 7px;
        margin-top: 8px;
      }

      #paintSettings .paint-size-button {
        min-height: 38px;
        border: 1px solid #55536e;
        border-radius: 8px;
        background: #29283b;
        color: white;
        font-size: 13px;
        touch-action: manipulation;
      }

      #paintSettings .paint-size-button.active {
        background: #7655c9;
        border-color: #b49aff;
      }

      #paintSettings .paint-danger-button {
        width: 100%;
        min-height: 44px;
        border: 1px solid #a94c62;
        border-radius: 9px;
        background: #572c3a;
        color: white;
        font-size: 13px;
        touch-action: manipulation;
      }

      #paintSettings .paint-status {
        margin-top: 14px;
        padding: 10px;
        border-radius: 8px;
        background: rgba(139,92,246,.12);
        color: #d6c9ff;
        font-size: 12px;
        line-height: 1.6;
      }
    </style>
  `;

  const firstSection = leftPanel.querySelector(".panel-section");

  if (firstSection) {
    firstSection.after(panel);
  } else {
    leftPanel.prepend(panel);
  }

  const $ = selector => panel.querySelector(selector);

  const colorInput = $("#paintColor");
  const sizeInput = $("#paintSize");
  const opacityInput = $("#paintOpacity");

  const sizeValue = $("#paintSizeValue");
  const opacityValue = $("#paintOpacityValue");

  const brushButton = $("#paintBrushMode");
  const eraserButton = $("#paintEraserButton");
  const clearButton = $("#clearPaintButton");
  const status = $("#paintModeStatus");

  function activatePaintTool(eraser) {
    if (!state.paintManager) return;

    // 描画ツールへ切り替える
    state.activeTool = "brush";

    document.querySelectorAll(".tool-button").forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.tool === "brush"
      );
    });

    setPaintSettings(state, { eraser });

    state.brushCursor = state.brushCursor || {
      x: 0,
      y: 0,
      visible: false
    };

    refreshPaintUI();
    state.requestRender?.();
  }

  function refreshPaintUI() {
    const manager = state.paintManager;

    if (!manager) return;

    colorInput.value = manager.color || "#ff6699";
    sizeInput.value = manager.size || 12;
    opacityInput.value = Math.round(
      (manager.opacity ?? 1) * 100
    );

    sizeValue.textContent = `${manager.size || 12} px`;

    opacityValue.textContent =
      `${Math.round((manager.opacity ?? 1) * 100)}%`;

    const eraser = !!manager.eraser;

    brushButton.classList.toggle("active", !eraser);
    eraserButton.classList.toggle("active", eraser);

    panel.querySelectorAll(".paint-color-button").forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.color.toLowerCase() ===
          manager.color.toLowerCase()
      );
    });

    panel.querySelectorAll(".paint-size-button").forEach(button => {
      button.classList.toggle(
        "active",
        Number(button.dataset.size) === manager.size
      );
    });

    if (state.activeTool !== "brush") {
      status.textContent =
        "描画設定中：キャンバスのブラシツールを選ぶか、ブラシボタンを押してください。";
    } else if (!state.selectedPartId) {
      status.textContent =
        "ブラシモード：先に塗りたいパーツを選択してください。";
    } else {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part) {
        status.textContent = "選択パーツが見つかりません。";
      } else if (!part.visible) {
        status.textContent = "このパーツは非表示です。表示してから塗ってください。";
      } else if (part.locked) {
        status.textContent = "このパーツはロック中です。ロックを解除してください。";
      } else {
        status.textContent = eraser
          ? `消しゴムモード：${part.name || "選択パーツ"} の塗りを消せます。`
          : `ブラシモード：${part.name || "選択パーツ"} に描画できます。`;
      }
    }
  }

  // 色の直接指定
  colorInput.addEventListener("input", () => {
    setPaintSettings(state, {
      color: colorInput.value
    });

    refreshPaintUI();
  });

  // 色プリセット
  panel.querySelectorAll(".paint-color-button").forEach(button => {
    button.addEventListener("click", () => {
      const color = button.dataset.color;

      setPaintSettings(state, { color });

      refreshPaintUI();
    });
  });

  // 太さ
  sizeInput.addEventListener("input", () => {
    setPaintSettings(state, {
      size: Number(sizeInput.value)
    });

    refreshPaintUI();
  });

  // 太さプリセット
  panel.querySelectorAll(".paint-size-button").forEach(button => {
    button.addEventListener("click", () => {
      setPaintSettings(state, {
        size: Number(button.dataset.size)
      });

      refreshPaintUI();
    });
  });

  // 不透明度
  opacityInput.addEventListener("input", () => {
    setPaintSettings(state, {
      opacity: Number(opacityInput.value) / 100
    });

    refreshPaintUI();
  });

  // ブラシ
  brushButton.addEventListener("click", () => {
    activatePaintTool(false);
  });

  // 消しゴム
  eraserButton.addEventListener("click", () => {
    activatePaintTool(true);
  });

  // 選択パーツの塗りを消去
  clearButton.addEventListener("click", () => {
    const partId = state.selectedPartId;

    if (!partId) {
      alert("先にパーツを選択してください。");
      return;
    }

    const part = state.parts.find(
      item => item.id === partId
    );

    if (!part || !part.paintStrokes?.length) {
      alert("このパーツには消す塗りがありません。");
      return;
    }

    if (!confirm(
      `「${part.name || "選択パーツ"}」の塗りをすべて消しますか？`
    )) {
      return;
    }

    clearPartPaint(state, partId);
    refreshPaintUI();
  });

  state.refreshPaintUI = refreshPaintUI;

  refreshPaintUI();

  console.log("Paint UI: Ready");

  return panel;
}
