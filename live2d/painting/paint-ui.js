
import {
  setPaintSettings,
  clearPartPaint
} from "./paint-manager.js";

export function initializePaintUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) return;

  const existing = document.getElementById("paintSettings");
  if (existing) existing.remove();

  const panel = document.createElement("section");

  panel.id = "paintSettings";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">ブラシ・消しゴム設定</div>

    <div class="paint-control">
      <label>描画モード</label>
      <div style="display:flex;gap:8px;">
        <button
          type="button"
          id="paintBrushMode"
          class="wide-button"
          style="flex:1;"
        >ブラシ</button>

        <button
          type="button"
          id="paintEraserButton"
          class="wide-button"
          style="flex:1;"
        >消しゴム</button>
      </div>
    </div>

    <div class="paint-control" id="paintColorControl">
      <label for="paintColor">色</label>
      <input
        type="color"
        id="paintColor"
        value="#ff6699"
        style="width:100%;height:40px;"
      >
    </div>

    <div class="paint-control">
      <label for="paintSize">
        太さ
        <span id="paintSizeValue">12 px</span>
      </label>

      <input
        type="range"
        id="paintSize"
        min="1"
        max="200"
        value="12"
      >

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
        <button type="button" class="paint-size-preset" data-size="4">細</button>
        <button type="button" class="paint-size-preset" data-size="12">中</button>
        <button type="button" class="paint-size-preset" data-size="24">太</button>
        <button type="button" class="paint-size-preset" data-size="48">極太</button>
      </div>
    </div>

    <div class="paint-control">
      <label for="paintOpacity">
        不透明度
        <span id="paintOpacityValue">100%</span>
      </label>

      <input
        type="range"
        id="paintOpacity"
        min="0"
        max="100"
        value="100"
      >
    </div>

    <button
      type="button"
      id="clearPaintButton"
      class="wide-button"
    >
      選択パーツの塗りを全消去
    </button>

    <div
      id="paintModeStatus"
      style="font-size:12px;margin-top:8px;opacity:.75;"
    >
      ブラシで描画できます
    </div>
  `;

  const toolSection = leftPanel.querySelector(".panel-section");

  if (toolSection) {
    toolSection.after(panel);
  } else {
    leftPanel.prepend(panel);
  }

  const colorInput = panel.querySelector("#paintColor");
  const sizeInput = panel.querySelector("#paintSize");
  const opacityInput = panel.querySelector("#paintOpacity");

  const sizeValue = panel.querySelector("#paintSizeValue");
  const opacityValue = panel.querySelector("#paintOpacityValue");

  const brushButton = panel.querySelector("#paintBrushMode");
  const eraserButton = panel.querySelector("#paintEraserButton");
  const clearButton = panel.querySelector("#clearPaintButton");

  const colorControl = panel.querySelector("#paintColorControl");
  const status = panel.querySelector("#paintModeStatus");

  function refreshPaintUI() {
    const manager = state.paintManager;
    if (!manager) return;

    colorInput.value = manager.color;
    sizeInput.value = manager.size;
    opacityInput.value = manager.opacity * 100;

    sizeValue.textContent = `${manager.size} px`;

    opacityValue.textContent =
      `${Math.round(manager.opacity * 100)}%`;

    const eraser = manager.eraser;

    brushButton.classList.toggle("active", !eraser);
    eraserButton.classList.toggle("active", eraser);

    colorControl.style.opacity = eraser ? "0.45" : "1";
    colorInput.disabled = eraser;

    status.textContent = eraser
      ? "消しゴムで塗りを透明にできます"
      : "ブラシで描画できます";
  }

  colorInput.addEventListener("input", () => {
    setPaintSettings(state, {
      color: colorInput.value
    });
  });

  sizeInput.addEventListener("input", () => {
    const size = Number(sizeInput.value);

    setPaintSettings(state, { size });

    sizeValue.textContent = `${size} px`;
  });

  opacityInput.addEventListener("input", () => {
    const opacity = Number(opacityInput.value) / 100;

    setPaintSettings(state, { opacity });

    opacityValue.textContent =
      `${Math.round(opacity * 100)}%`;
  });

  brushButton.addEventListener("click", () => {
    setPaintSettings(state, {
      eraser: false
    });
  });

  eraserButton.addEventListener("click", () => {
    setPaintSettings(state, {
      eraser: true
    });
  });

  panel.querySelectorAll(".paint-size-preset").forEach(button => {
    button.addEventListener("click", () => {
      const size = Number(button.dataset.size);

      setPaintSettings(state, { size });
    });
  });

  clearButton.addEventListener("click", () => {
    const partId = state.selectedPartId;

    if (!partId) {
      alert("塗りを消すパーツを選択してください");
      return;
    }

    if (!confirm("このパーツの塗りをすべて消しますか？")) {
      return;
    }

    clearPartPaint(state, partId);
  });

  state.refreshPaintUI = refreshPaintUI;

  refreshPaintUI();

  return panel;
}
