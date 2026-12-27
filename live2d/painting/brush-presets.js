
import { setPaintSettings } from "./paint-manager.js?v=10100";

const STORAGE_KEY = "inochi-studio-brush-presets";
const MAX_PRESETS = 10;

const SETTING_KEYS = [
  "color",
  "size",
  "opacity",
  "smoothing",
  "taper",
  "brushShape",
  "pressureSensitivity"
];

function loadPresets() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];

    const presets = JSON.parse(saved);
    if (!Array.isArray(presets)) return [];

    return presets
      .filter(item =>
        item &&
        typeof item.name === "string" &&
        item.settings &&
        typeof item.settings === "object"
      )
      .slice(0, MAX_PRESETS);
  } catch (error) {
    console.warn("ブラシプリセットの読み込みに失敗:", error);
    return [];
  }
}

function savePresets(presets) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch (error) {
    console.warn("ブラシプリセットの保存に失敗:", error);
    return false;
  }
}

export function initializeBrushPresets(state) {
  const panel = document.getElementById("paintSettings");
  if (!panel) return;

  panel.querySelector("#brushPresets")?.remove();

  const section = document.createElement("div");
  section.id = "brushPresets";
  section.className = "paint-control";

  section.innerHTML = `
    <div class="paint-label">📌 ブラシプリセット</div>

    <input
      type="text"
      id="brushPresetName"
      maxlength="24"
      placeholder="プリセット名"
      class="brush-preset-name"
    >

    <button type="button" id="saveBrushPreset" class="paint-action-button">
      ＋ 現在の設定を保存
    </button>

    <div id="brushPresetList" class="brush-preset-list"></div>

    <div class="paint-help">
      ブラシ設定を最大10種類まで保存できます。
    </div>
  `;

  const shapeControl = panel.querySelector("#brushShapeRound")
    ?.closest(".paint-control");

  if (shapeControl) {
    shapeControl.after(section);
  } else {
    panel.append(section);
  }

  const style = document.createElement("style");
  style.textContent = `
    #brushPresets .brush-preset-name {
      box-sizing: border-box;
      width: 100%;
      min-height: 40px;
      margin-bottom: 8px;
      padding: 8px;
      border: 1px solid #55536e;
      border-radius: 8px;
      background: #29283b;
      color: white;
      font-size: 14px;
    }

    #brushPresets .brush-preset-list {
      display: grid;
      gap: 8px;
      margin-top: 10px;
    }

    #brushPresets .brush-preset-item {
      display: grid;
      grid-template-columns: 1fr auto auto;
      gap: 6px;
      align-items: center;
    }

    #brushPresets .brush-preset-load,
    #brushPresets .brush-preset-delete {
      min-height: 38px;
      padding: 6px 9px;
      border: 1px solid #55536e;
      border-radius: 7px;
      background: #29283b;
      color: white;
      font-size: 12px;
    }

    #brushPresets .brush-preset-load {
      text-align: left;
      overflow-wrap: anywhere;
    }

    #brushPresets .brush-preset-delete {
      border-color: #a94c62;
      background: #572c3a;
    }
  `;

  section.append(style);

  const nameInput = section.querySelector("#brushPresetName");
  const saveButton = section.querySelector("#saveBrushPreset");
  const list = section.querySelector("#brushPresetList");

  let presets = loadPresets();

  function renderList() {
    list.replaceChildren();

    presets.forEach((preset, index) => {
      const item = document.createElement("div");
      item.className = "brush-preset-item";

      const loadButton = document.createElement("button");
      loadButton.type = "button";
      loadButton.className = "brush-preset-load";
      loadButton.textContent = `▶ ${preset.name}`;

      loadButton.addEventListener("click", () => {
        const settings = {};

        SETTING_KEYS.forEach(key => {
          if (preset.settings[key] !== undefined) {
            settings[key] = preset.settings[key];
          }
        });

        setPaintSettings(state, settings);
        state.refreshPaintUI?.();

        if (state.editorStatus) {
          state.editorStatus.textContent =
            `ブラシプリセット「${preset.name}」を読み込みました。`;
        }
      });

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "brush-preset-delete";
      deleteButton.textContent = "削除";

      deleteButton.addEventListener("click", () => {
        if (!confirm(`「${preset.name}」を削除しますか？`)) {
          return;
        }

        presets.splice(index, 1);

        if (savePresets(presets)) {
          renderList();
        } else {
          alert("プリセットを削除できませんでした。");
        }
      });

      item.append(loadButton, deleteButton);
      list.append(item);
    });

    saveButton.disabled = presets.length >= MAX_PRESETS;
    saveButton.textContent = presets.length >= MAX_PRESETS
      ? "保存上限（10種類）"
      : "＋ 現在の設定を保存";
  }

  saveButton.addEventListener("click", () => {
    const manager = state.paintManager;
    if (!manager) {
      alert("ブラシ設定がまだ準備できていません。");
      return;
    }

    if (presets.length >= MAX_PRESETS) {
      alert("プリセットは最大10種類までです。");
      return;
    }

    const name = nameInput.value.trim();

    if (!name) {
      alert("プリセット名を入力してください。");
      nameInput.focus();
      return;
    }

    const settings = {};

    SETTING_KEYS.forEach(key => {
      settings[key] = manager[key];
    });

    presets.push({
      name,
      settings
    });

    if (!savePresets(presets)) {
      presets.pop();
      alert("プリセットを保存できませんでした。");
      return;
    }

    nameInput.value = "";
    renderList();

    if (state.editorStatus) {
      state.editorStatus.textContent =
        `ブラシプリセット「${name}」を保存しました。`;
    }
  });

  renderList();
}
