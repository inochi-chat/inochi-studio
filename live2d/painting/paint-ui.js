
import {
  setPaintSettings,
  clearPartPaint
} from "./paint-manager.js";

export function initializePaintUI(state) {
  const leftPanel = document.querySelector(".left-panel");

  if (!leftPanel) return;

  if (document.getElementById("paintSettings")) return;

  const panel = document.createElement("section");

  panel.id = "paintSettings";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">ブラシ設定</div>

    <div class="paint-control">
      <label for="paintColor">色</label>
      <input
        type="color"
        id="paintColor"
        value="#ff6699"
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
      id="paintEraserButton"
      class="wide-button"
    >
      消しゴム：OFF
    </button>

    <button
      type="button"
      id="clearPaintButton"
      class="wide-button"
    >
      選択パーツの塗りを消去
    </button>
  `;

  const toolSection = leftPanel.querySelector(
    ".panel-section"
  );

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

  const eraserButton = panel.querySelector(
    "#paintEraserButton"
  );

  const clearButton = panel.querySelector(
    "#clearPaintButton"
  );

  let eraserEnabled = false;

  function refreshPaintUI() {
    const manager = state.paintManager;
    if (!manager) return;

    colorInput.value = manager.color;
    sizeInput.value = manager.size;
    opacityInput.value = manager.opacity * 100;

    sizeValue.textContent = `${manager.size} px`;

    opacityValue.textContent =
      `${Math.round(manager.opacity * 100)}%`;

    eraserEnabled = manager.eraser;

    eraserButton.textContent =
      `消しゴム：${eraserEnabled ? "ON" : "OFF"}`;

    eraserButton.classList.toggle(
      "active",
      eraserEnabled
    );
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

  eraserButton.addEventListener("click", () => {
    eraserEnabled = !eraserEnabled;

    setPaintSettings(state, {
      eraser: eraserEnabled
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
