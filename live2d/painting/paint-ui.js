
import {
  setPaintSettings,
  clearPartPaint,
  setSymmetrySettings
} from "./paint-manager.js?v=10100";

import {
  initializePalette,
  getPaletteColors,
  addPaletteColor,
  removePaletteColor
} from "./palette-manager.js?v=10100";

const COLOR_PRESETS = [
  "#ff6699", "#ff3366", "#ff9900",
  "#ffcc33", "#ffff66", "#66cc66",
  "#33cccc", "#3399ff", "#6666ff",
  "#9966ff", "#ffffff", "#222222"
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
    <div class="panel-title">🎨 ペイント設定</div>

    <div class="paint-control">
      <div class="paint-label">描画モード</div>
      <div class="paint-mode-buttons">
        <button type="button" id="paintBrushMode" class="paint-action-button">✎ ブラシ</button>
        <button type="button" id="paintEraserButton" class="paint-action-button">◯ 消しゴム</button>
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">カラー</div>
      <input type="color" id="paintColor" value="#ff6699" class="paint-color-input">
      <div class="paint-color-grid">
        ${COLOR_PRESETS.map(color => `
          <button type="button" class="paint-color-button"
            data-color="${color}" style="background:${color}"
            aria-label="${color}"></button>
        `).join("")}
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">📚 マイパレット</div>
      <button type="button" id="addPaletteColor" class="paint-action-button">＋ 現在の色を登録</button>
      <div id="customPalette" class="custom-palette"></div>
      <div class="paint-help">登録した色は次回も保存されます。最大48色。</div>
    </div>

    <div class="paint-control">
      <div class="paint-label">ブラシの太さ <span id="paintSizeValue">12 px</span></div>
      <input type="range" id="paintSize" min="1" max="200" value="12" class="paint-range">
      <div class="paint-size-grid">
        ${SIZE_PRESETS.map(size => `
          <button type="button" class="paint-size-button" data-size="${size}">${size}</button>
        `).join("")}
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">ブラシ形状</div>
      <div class="paint-mode-buttons">
        <button type="button" id="brushShapeRound" class="paint-action-button">● 丸</button>
        <button type="button" id="brushShapeSquare" class="paint-action-button">■ 四角</button>
      </div>
      <div class="paint-help">線の端や角の形に反映されます。</div>
    </div>

    <div class="paint-control">
      <div class="paint-label">筆圧の効き具合 <span id="paintPressureValue">100%</span></div>
      <input type="range" id="paintPressure"
        min="0" max="100" step="5" value="100" class="paint-range">
      <div class="paint-help">
        0%：筆圧を使わず一定の太さ<br>
        100%：筆圧を最大限反映
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">不透明度 <span id="paintOpacityValue">100%</span></div>
      <input type="range" id="paintOpacity" min="0" max="100" value="100" class="paint-range">
    </div>

    <div class="paint-control">
      <div class="paint-label">手ブレ補正 <span id="paintSmoothingValue">35%</span></div>
      <input type="range" id="paintSmoothing" min="0" max="90" step="5" value="35" class="paint-range">
      <div class="paint-help">
        0%：指の動きにそのまま追従<br>
        35%：標準的な補正<br>
        90%：強い補正
      </div>
    </div>

    <div class="paint-control">
      <div class="paint-label">線の入り抜き <span id="paintTaperValue">35%</span></div>
      <input type="range" id="paintTaper" min="0" max="100" step="5" value="35" class="paint-range">
    </div>

    <div class="paint-control">
      <div class="paint-label">🪣 バケツ許容値 <span id="paintToleranceValue">32</span></div>
      <input type="range" id="paintTolerance" min="0" max="255" value="32" class="paint-range">
    </div>

    <div class="paint-control">
      <div class="paint-label">🎨 塗り足し幅 <span id="paintExpandValue">1px</span></div>
      <input type="range" id="paintExpand" min="0" max="3" step="1" value="1" class="paint-range">
    </div>

    <div class="paint-control">
      <div class="paint-label">🪞 対称編集</div>
      <label class="paint-check"><input type="checkbox" id="symmetryHorizontal"> 左右対称</label>
      <label class="paint-check"><input type="checkbox" id="symmetryVertical"> 上下対称</label>
      <label class="paint-check"><input type="checkbox" id="symmetryGuides" checked> 中心ガイドを表示</label>

      <div class="paint-label">
        中心 X
        <input type="number" id="symmetryCenterX" class="paint-number" step="1">
      </div>
      <div class="paint-label">
        中心 Y
        <input type="number" id="symmetryCenterY" class="paint-number" step="1">
      </div>
      <button type="button" id="resetSymmetryCenter" class="paint-action-button">中心位置をリセット</button>
    </div>

    <div class="paint-control">
      <div class="paint-label">操作</div>
      <button type="button" id="clearPaintButton" class="paint-danger-button">🗑 選択パーツの塗りを全消去</button>
    </div>

    <div id="paintModeStatus" class="paint-status">ペイント設定を準備しています</div>

    <style>
      #paintSettings { display:block; padding-bottom:16px; }
      #paintSettings .paint-control { margin-top:14px; }
      #paintSettings .paint-label {
        display:flex; justify-content:space-between; align-items:center;
        gap:8px; margin-bottom:8px; font-size:13px; font-weight:600;
      }
      #paintSettings .paint-mode-buttons {
        display:grid; grid-template-columns:1fr 1fr; gap:8px;
      }
      #paintSettings .paint-action-button {
        min-height:42px; border:1px solid #55536e; border-radius:9px;
        background:#29283b; color:white; font-size:13px; touch-action:manipulation;
      }
      #paintSettings .paint-action-button.active,
      #paintSettings .paint-size-button.active {
        background:#7655c9; border-color:#b49aff;
      }
      #paintSettings .paint-color-input {
        width:100%; height:42px; border:0; border-radius:8px; background:transparent;
      }
      #paintSettings .paint-color-grid {
        display:grid; grid-template-columns:repeat(6,1fr); gap:8px; margin-top:10px;
      }
      #paintSettings .paint-color-button {
        width:100%; min-width:0; aspect-ratio:1;
        border:2px solid rgba(255,255,255,.4); border-radius:8px;
      }
      #paintSettings .paint-color-button.active,
      #paintSettings .palette-color-button.active {
        outline:3px solid #a78bfa; outline-offset:2px;
      }
      #paintSettings .custom-palette {
        display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-top:10px;
      }
      #paintSettings .palette-item { display:flex; flex-direction:column; gap:4px; min-width:0; }
      #paintSettings .palette-color-button {
        width:100%; height:38px; border:2px solid rgba(255,255,255,.4); border-radius:7px;
      }
      #paintSettings .palette-delete-button {
        min-height:28px; border:1px solid #79505c; border-radius:6px;
        background:#492d3a; color:white; font-size:11px;
      }
      #paintSettings .paint-range {
        width:100%; min-height:36px; accent-color:#a78bfa; touch-action:pan-y;
      }
      #paintSettings .paint-size-grid {
        display:grid; grid-template-columns:repeat(4,1fr); gap:7px; margin-top:8px;
      }
      #paintSettings .paint-size-button {
        min-height:38px; border:1px solid #55536e; border-radius:8px;
        background:#29283b; color:white; font-size:13px; touch-action:manipulation;
      }
      #paintSettings .paint-help {
        margin-top:6px; color:#aaa5bd; font-size:11px; line-height:1.8;
      }
      #paintSettings .paint-check {
        display:flex; align-items:center; gap:9px; min-height:38px; font-size:13px;
      }
      #paintSettings .paint-check input {
        width:20px; height:20px; accent-color:#a78bfa;
      }
      #paintSettings .paint-number {
        width:110px; min-height:34px; border:1px solid #55536e;
        border-radius:7px; background:#29283b; color:white; padding:4px 8px;
      }
      #paintSettings .paint-danger-button {
        width:100%; min-height:44px; border:1px solid #a94c62;
        border-radius:9px; background:#572c3a; color:white;
        font-size:13px; touch-action:manipulation;
      }
      #paintSettings .paint-status {
        margin-top:14px; padding:10px; border-radius:8px;
        background:rgba(139,92,246,.12); color:#d6c9ff;
        font-size:12px; line-height:1.6;
      }
    </style>
  `;

  const firstSection = leftPanel.querySelector(".panel-section");
  if (firstSection) firstSection.after(panel);
  else leftPanel.prepend(panel);

  const $ = selector => panel.querySelector(selector);

  const colorInput = $("#paintColor");
  const sizeInput = $("#paintSize");
  const opacityInput = $("#paintOpacity");
  const smoothingInput = $("#paintSmoothing");
  const taperInput = $("#paintTaper");
  const toleranceInput = $("#paintTolerance");
  const expandInput = $("#paintExpand");
  const pressureInput = $("#paintPressure");

  const sizeValue = $("#paintSizeValue");
  const opacityValue = $("#paintOpacityValue");
  const smoothingValue = $("#paintSmoothingValue");
  const taperValue = $("#paintTaperValue");
  const toleranceValue = $("#paintToleranceValue");
  const expandValue = $("#paintExpandValue");
  const pressureValue = $("#paintPressureValue");

  const brushButton = $("#paintBrushMode");
  const eraserButton = $("#paintEraserButton");
  const clearButton = $("#clearPaintButton");
  const roundButton = $("#brushShapeRound");
  const squareButton = $("#brushShapeSquare");
  const status = $("#paintModeStatus");

  const paletteContainer = $("#customPalette");
  const addPaletteButton = $("#addPaletteColor");

  const symmetryHorizontal = $("#symmetryHorizontal");
  const symmetryVertical = $("#symmetryVertical");
  const symmetryGuides = $("#symmetryGuides");
  const symmetryCenterX = $("#symmetryCenterX");
  const symmetryCenterY = $("#symmetryCenterY");

  state.fillTolerance = Math.max(0, Math.min(255, Number(state.fillTolerance ?? 32)));
  state.fillExpand = Math.max(0, Math.min(3, Number(state.fillExpand ?? 1)));

  toleranceInput.value = state.fillTolerance;
  expandInput.value = state.fillExpand;

  function refreshPaletteUI() {
    const colors = getPaletteColors(state);
    const currentColor = state.paintManager?.color || "#ff6699";

    paletteContainer.innerHTML = colors.map(color => `
      <div class="palette-item">
        <button type="button" class="palette-color-button"
          data-color="${color}" style="background:${color}"
          aria-label="${color}を選択"></button>
        <button type="button" class="palette-delete-button"
          data-delete-color="${color}">削除</button>
      </div>
    `).join("");

    paletteContainer.querySelectorAll(".palette-color-button").forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.color.toLowerCase() === currentColor.toLowerCase()
      );
      button.addEventListener("click", () => {
        setPaintSettings(state, { color: button.dataset.color });
        refreshPaintUI();
      });
    });

    paletteContainer.querySelectorAll(".palette-delete-button").forEach(button => {
      button.addEventListener("click", () => {
        removePaletteColor(state, button.dataset.deleteColor);
        refreshPaletteUI();
        refreshPaintUI();
      });
    });
  }

  function refreshSymmetryUI() {
    symmetryHorizontal.checked = !!state.symmetryHorizontal;
    symmetryVertical.checked = !!state.symmetryVertical;
    symmetryGuides.checked = state.showSymmetryGuides !== false;
    symmetryCenterX.value = state.symmetryCenterX ?? "";
    symmetryCenterY.value = state.symmetryCenterY ?? "";
  }

  function updateSymmetrySettings() {
    setSymmetrySettings(state, {
      horizontal: symmetryHorizontal.checked,
      vertical: symmetryVertical.checked,
      showGuides: symmetryGuides.checked,
      centerX: symmetryCenterX.value === "" ? null : Number(symmetryCenterX.value),
      centerY: symmetryCenterY.value === "" ? null : Number(symmetryCenterY.value)
    });
  }

  function activatePaintTool(eraser) {
    if (!state.paintManager) return;

    state.activeTool = "brush";
    document.querySelectorAll(".tool-button").forEach(button => {
      button.classList.toggle("active", button.dataset.tool === "brush");
    });

    setPaintSettings(state, { eraser });
    refreshPaintUI();
    state.requestRender?.();
  }

  function refreshPaintUI() {
    const manager = state.paintManager;
    if (!manager) return;

    const color = manager.color || "#ff6699";
    const size = manager.size || 12;
    const opacity = manager.opacity ?? 1;
    const smoothing = manager.smoothing ?? 0.35;
    const taper = manager.taper ?? 0.35;
    const brushShape = manager.brushShape || "round";
    const pressureSensitivity = manager.pressureSensitivity ?? 1;

    colorInput.value = color;
    sizeInput.value = size;
    opacityInput.value = Math.round(opacity * 100);
    smoothingInput.value = Math.round(smoothing * 100);
    taperInput.value = Math.round(taper * 100);
    pressureInput.value = Math.round(pressureSensitivity * 100);

    toleranceInput.value = state.fillTolerance;
    expandInput.value = state.fillExpand;

    sizeValue.textContent = `${size} px`;
    opacityValue.textContent = `${Math.round(opacity * 100)}%`;
    smoothingValue.textContent = `${Math.round(smoothing * 100)}%`;
    taperValue.textContent = `${Math.round(taper * 100)}%`;
    pressureValue.textContent = `${Math.round(pressureSensitivity * 100)}%`;
    toleranceValue.textContent = state.fillTolerance;
    expandValue.textContent = `${state.fillExpand}px`;

    const eraser = !!manager.eraser;

    brushButton.classList.toggle("active", !eraser);
    eraserButton.classList.toggle("active", eraser);
    roundButton.classList.toggle("active", brushShape === "round");
    squareButton.classList.toggle("active", brushShape === "square");

    panel.querySelectorAll(".paint-color-button").forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.color.toLowerCase() === color.toLowerCase()
      );
    });

    refreshPaletteUI();

    panel.querySelectorAll(".paint-size-button").forEach(button => {
      button.classList.toggle("active", Number(button.dataset.size) === size);
    });

    if (state.activeTool === "fill") {
      status.textContent =
        `バケツモード：許容値 ${state.fillTolerance}・塗り足し ${state.fillExpand}px`;
      return;
    }

    if (state.activeTool !== "brush") {
      status.textContent = "ブラシまたはバケツのツールを選択してください。";
      return;
    }

    if (!state.selectedPartId) {
      status.textContent = "塗りたいパーツを先に選択してください。";
      return;
    }

    const part = state.parts.find(item => item.id === state.selectedPartId);

    if (!part) status.textContent = "選択パーツが見つかりません。";
    else if (!part.visible) status.textContent = "このパーツは非表示です。";
    else if (part.locked) status.textContent = "このパーツはロック中です。";
    else {
      status.textContent = eraser
        ? `消しゴムモード：${part.name || "選択パーツ"} の塗りを消せます。`
        : `ブラシモード：${part.name || "選択パーツ"} に描画できます。`;
    }
  }

  colorInput.addEventListener("input", () => {
    setPaintSettings(state, { color: colorInput.value });
    refreshPaintUI();
  });

  panel.querySelectorAll(".paint-color-button").forEach(button => {
    button.addEventListener("click", () => {
      setPaintSettings(state, { color: button.dataset.color });
      refreshPaintUI();
    });
  });

  addPaletteButton.addEventListener("click", () => {
    const color = state.paintManager?.color || colorInput.value;
    if (!addPaletteColor(state, color)) {
      alert("この色は登録済みか、パレットがいっぱいです。");
      return;
    }
    refreshPaletteUI();
  });

  sizeInput.addEventListener("input", () => {
    setPaintSettings(state, { size: Number(sizeInput.value) });
    refreshPaintUI();
  });

  panel.querySelectorAll(".paint-size-button").forEach(button => {
    button.addEventListener("click", () => {
      setPaintSettings(state, { size: Number(button.dataset.size) });
      refreshPaintUI();
    });
  });

  roundButton.addEventListener("click", () => {
    setPaintSettings(state, { brushShape: "round" });
    refreshPaintUI();
  });

  squareButton.addEventListener("click", () => {
    setPaintSettings(state, { brushShape: "square" });
    refreshPaintUI();
  });

  pressureInput.addEventListener("input", () => {
    setPaintSettings(state, {
      pressureSensitivity: Number(pressureInput.value) / 100
    });
    refreshPaintUI();
  });

  opacityInput.addEventListener("input", () => {
    setPaintSettings(state, { opacity: Number(opacityInput.value) / 100 });
    refreshPaintUI();
  });

  smoothingInput.addEventListener("input", () => {
    setPaintSettings(state, { smoothing: Number(smoothingInput.value) / 100 });
    refreshPaintUI();
  });

  taperInput.addEventListener("input", () => {
    setPaintSettings(state, { taper: Number(taperInput.value) / 100 });
    refreshPaintUI();
  });

  toleranceInput.addEventListener("input", () => {
    state.fillTolerance = Number(toleranceInput.value);
    refreshPaintUI();
  });

  expandInput.addEventListener("input", () => {
    state.fillExpand = Number(expandInput.value);
    refreshPaintUI();
  });

  symmetryHorizontal.addEventListener("change", updateSymmetrySettings);
  symmetryVertical.addEventListener("change", updateSymmetrySettings);
  symmetryGuides.addEventListener("change", updateSymmetrySettings);
  symmetryCenterX.addEventListener("change", updateSymmetrySettings);
  symmetryCenterY.addEventListener("change", updateSymmetrySettings);

  $("#resetSymmetryCenter").addEventListener("click", () => {
    const part = state.parts.find(item => item.id === state.selectedPartId);
    const image = part?.image;
    const width = image?.naturalWidth || image?.width || 0;
    const height = image?.naturalHeight || image?.height || 0;

    symmetryCenterX.value = width / 2;
    symmetryCenterY.value = height / 2;
    updateSymmetrySettings();
  });

  brushButton.addEventListener("click", () => activatePaintTool(false));
  eraserButton.addEventListener("click", () => activatePaintTool(true));

  clearButton.addEventListener("click", () => {
    const partId = state.selectedPartId;

    if (!partId) {
      alert("先にパーツを選択してください。");
      return;
    }

    const part = state.parts.find(item => item.id === partId);

    if (!part || !part.paintStrokes?.length) {
      alert("このパーツには消す塗りがありません。");
      return;
    }

    if (!confirm(`「${part.name || "選択パーツ"}」の塗りをすべて消しますか？`)) {
      return;
    }

    clearPartPaint(state, partId);
    refreshPaintUI();
  });

  state.refreshPaintUI = refreshPaintUI;
  state.refreshPaletteUI = refreshPaletteUI;
  state.refreshSymmetryUI = refreshSymmetryUI;

  initializePalette(state);
  refreshPaletteUI();
  refreshSymmetryUI();
  refreshPaintUI();

  console.log("Paint UI: Ready");
  return panel;
}
