
import {
  setMaskSettings,
  clearPartMask
} from "./mask-manager.js?v=10100";

const SIZE_PRESETS = [4, 8, 12, 20, 32, 48, 72];

export function initializeMaskUI(state) {
  const leftPanel = document.querySelector(".left-panel");
  const toolGrid = document.querySelector(".tool-grid");

  if (!leftPanel || !toolGrid) {
    console.warn("Mask UI: ツール欄が見つかりません");
    return;
  }

  // マスクツールボタン
  if (!toolGrid.querySelector('[data-tool="mask"]')) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tool-button";
    button.dataset.tool = "mask";
    button.innerHTML = '◐<span>マスク</span>';
    toolGrid.appendChild(button);
  }

  document.getElementById("maskSettings")?.remove();

  const panel = document.createElement("section");
  panel.id = "maskSettings";
  panel.className = "panel-section";

  panel.innerHTML = `
    <div class="panel-title">◐ マスク設定</div>

    <div class="mask-control">
      <div class="mask-label">マスクモード</div>
      <div class="mask-mode-buttons">
        <button type="button" id="maskHideButton">
          ◯ 隠す
        </button>
        <button type="button" id="maskRevealButton">
          ◉ 復元
        </button>
      </div>
    </div>

    <div class="mask-control">
      <div class="mask-label">
        ブラシサイズ
        <span id="maskSizeValue">20 px</span>
      </div>

      <input
        type="range"
        id="maskSize"
        min="1"
        max="200"
        value="20"
      >

      <div class="mask-size-grid">
        ${SIZE_PRESETS.map(size => `
          <button
            type="button"
            class="mask-size-button"
            data-size="${size}"
          >${size}</button>
        `).join("")}
      </div>
    </div>

    <div class="mask-control">
      <div class="mask-label">操作</div>
      <button type="button" id="clearMaskButton">
        🗑 選択パーツのマスクを全消去
      </button>
    </div>

    <div id="maskStatus" class="mask-status">
      マスクツールを準備しています
    </div>

    <style>
      #maskSettings {
        padding-bottom: 16px;
      }

      #maskSettings .mask-control {
        margin-top: 14px;
      }

      #maskSettings .mask-label {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
        font-size: 13px;
        font-weight: 600;
      }

      #maskSettings .mask-mode-buttons {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }

      #maskSettings button {
        min-height: 42px;
        border: 1px solid #55536e;
        border-radius: 8px;
        background: #29283b;
        color: white;
        font-size: 13px;
        touch-action: manipulation;
      }

      #maskSettings button.active {
        background: #7655c9;
        border-color: #b49aff;
      }

      #maskSettings input[type="range"] {
        width: 100%;
        min-height: 36px;
        accent-color: #a78bfa;
        touch-action: pan-y;
      }

      #maskSettings .mask-size-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 7px;
        margin-top: 8px;
      }

      #maskSettings .mask-size-button {
        min-height: 36px;
      }

      #maskSettings #clearMaskButton {
        width: 100%;
        border-color: #a94c62;
        background: #572c3a;
      }

      #maskSettings .mask-status {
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

  const paintPanel = document.getElementById("paintSettings");

  if (paintPanel) {
    paintPanel.after(panel);
  } else {
    const firstSection = leftPanel.querySelector(".panel-section");
    if (firstSection) {
      firstSection.after(panel);
    } else {
      leftPanel.prepend(panel);
    }
  }

  const $ = selector => panel.querySelector(selector);

  const sizeInput = $("#maskSize");
  const sizeValue = $("#maskSizeValue");
  const hideButton = $("#maskHideButton");
  const revealButton = $("#maskRevealButton");
  const clearButton = $("#clearMaskButton");
  const status = $("#maskStatus");

  function activateMode(mode) {
    setMaskSettings(state, { mode });
    refreshMaskUI();
    state.requestRender?.();
  }

  function refreshMaskUI() {
    const manager = state.maskManager;
    if (!manager) return;

    sizeInput.value = manager.size;
    sizeValue.textContent = `${manager.size} px`;

    hideButton.classList.toggle(
      "active",
      manager.mode === "hide"
    );

    revealButton.classList.toggle(
      "active",
      manager.mode === "reveal"
    );

    panel.querySelectorAll(".mask-size-button").forEach(button => {
      button.classList.toggle(
        "active",
        Number(button.dataset.size) === manager.size
      );
    });

    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (state.activeTool !== "mask") {
      status.textContent =
        "マスクツールを選択すると描画できます。";
    } else if (!part) {
      status.textContent =
        "先にマスクを編集するパーツを選択してください。";
    } else if (!part.visible) {
      status.textContent =
        "このパーツは非表示です。";
    } else if (part.locked) {
      status.textContent =
        "このパーツはロック中です。";
    } else {
      status.textContent =
        `${part.name || "選択パーツ"}：` +
        `${manager.mode === "hide" ? "描画した部分を隠す" : "隠した部分を復元する"}`;
    }
  }

  sizeInput.addEventListener("input", () => {
    setMaskSettings(state, {
      size: Number(sizeInput.value)
    });
    refreshMaskUI();
  });

  panel.querySelectorAll(".mask-size-button").forEach(button => {
    button.addEventListener("click", () => {
      setMaskSettings(state, {
        size: Number(button.dataset.size)
      });
      refreshMaskUI();
    });
  });

  hideButton.addEventListener("click", () => {
    activateMode("hide");
  });

  revealButton.addEventListener("click", () => {
    activateMode("reveal");
  });

  clearButton.addEventListener("click", () => {
    const partId = state.selectedPartId;

    if (!partId) {
      alert("先にパーツを選択してください。");
      return;
    }

    const part = state.parts.find(
      item => item.id === partId
    );

    if (!part || !part.maskStrokes?.length) {
      alert("このパーツにはマスクがありません。");
      return;
    }

    if (!confirm(
      `「${part.name || "選択パーツ"}」のマスクをすべて消去しますか？`
    )) {
      return;
    }

    clearPartMask(state, partId);
    refreshMaskUI();
  });

  state.refreshMaskUI = refreshMaskUI;

  refreshMaskUI();

  console.log("Mask UI: Ready");

  return panel;
}
