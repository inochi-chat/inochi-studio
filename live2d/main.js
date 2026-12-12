
import { createEditorState } from "./core/editor-state.js";
import { initializeEditor } from "./core/editor-init.js";
import { renderCanvas } from "./canvas/canvas-renderer.js";

import {
  initializeHistory,
  undo,
  redo
} from "./core/history-manager.js";

import {
  initializeParameterManager,
  createParameter
} from "./parameters/parameter-manager.js";

import {
  initializeParameterBinding
} from "./parameters/parameter-binding.js";

import {
  initializeParameterUI,
  renderParameterUI
} from "./parameters/parameter-ui.js";

import {
  initializeAnimationManager,
  createAnimation
} from "./animation/animation-manager.js";

import {
  initializePlayback,
  playAnimation,
  stopAnimation
} from "./animation/animation-playback.js";

import {
  recordSelectedPart
} from "./animation/animation-recorder.js";

import {
  initializeTimeline
} from "./animation/timeline-manager.js";

import {
  renderTimeline
} from "./animation/timeline-renderer.js";

import {
  initializeTimelineInteraction
} from "./animation/timeline-interaction.js";

import {
  initializeMeshManager
} from "./mesh/mesh-manager.js";

import {
  initializeMeshEditor,
  generatePartMesh,
  enableMeshEditor,
  resetSelectedVertex,
  resetMeshVertices
} from "./mesh/mesh-editor.js";

import {
  regenerateMesh
} from "./mesh/mesh-generator.js";

import {
  downloadProjectFile,
  readProjectFile
} from "./core/project-serializer.js";


const state = createEditorState();

window.inochiLive2D = state;


const menuItems = {
  file: [
    { label: "画像を読み込む", target: "importImageButton" },
    { label: "保存", target: "saveButton" },
    { label: "プロジェクト読み込み", target: "loadProjectButton" },
    { label: "書き出し", target: "exportButton" }
  ],
  edit: [
    { label: "元に戻す", target: "undoButton" },
    { label: "やり直す", target: "redoButton" }
  ],
  view: [
    { label: "拡大", target: "zoomInButton" },
    { label: "縮小", target: "zoomOutButton" },
    { label: "全体表示", target: "fitCanvasButton" }
  ],
  model: [
    { label: "パーツを追加", target: "addPartButton" },
    { label: "パラメータを追加", target: "addParameterButton" },
    { label: "デフォーマを追加", target: "addDeformerButton" }
  ],
  mesh: [
    { label: "メッシュツール", tool: "mesh" }
  ],
  animation: [
    { label: "再生", target: "playButton" },
    { label: "停止", target: "stopButton" },
    { label: "キーフレームを追加", target: "addKeyframeButton" }
  ],
  help: [
    { label: "操作について", message: "各メニューから機能を呼び出せるよ！" }
  ]
};


// 編集履歴ボタン
function initializeHistoryControls() {
  const undoButton = document.getElementById("undoButton");
  const redoButton = document.getElementById("redoButton");

  undoButton?.addEventListener("click", () => {
    undo(state);
  });

  redoButton?.addEventListener("click", () => {
    redo(state);
  });
}


// メニュー
function initializeEditorMenu() {
  const menuButtons = document.querySelectorAll(
    ".editor-menu button[data-menu]"
  );

  const dropdown = document.getElementById("menuDropdown");

  if (!dropdown) return;

  dropdown.hidden = true;

  Object.assign(dropdown.style, {
    position: "fixed",
    zIndex: "9999",
    minWidth: "180px",
    padding: "6px",
    background: "#252535",
    border: "1px solid #666",
    borderRadius: "8px",
    boxShadow: "0 5px 20px rgba(0,0,0,0.35)"
  });

  let activeMenu = null;

  function closeMenu() {
    dropdown.hidden = true;
    activeMenu = null;
  }

  menuButtons.forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();

      const menuName = button.dataset.menu;

      if (activeMenu === menuName && !dropdown.hidden) {
        closeMenu();
        return;
      }

      activeMenu = menuName;
      dropdown.replaceChildren();

      const items = menuItems[menuName] || [];

      items.forEach(item => {
        const itemButton = document.createElement("button");
        itemButton.textContent = item.label;

        Object.assign(itemButton.style, {
          display: "block",
          width: "100%",
          padding: "10px",
          margin: "2px 0",
          textAlign: "left",
          color: "#fff",
          background: "transparent",
          border: "none",
          borderRadius: "5px",
          fontSize: "14px"
        });

        itemButton.addEventListener("click", () => {
          if (item.target) {
            document.getElementById(item.target)?.click();
          }

          if (item.tool) {
            document.querySelector(
              `.tool-button[data-tool="${item.tool}"]`
            )?.click();
          }

          if (item.message) {
            alert(item.message);
          }

          closeMenu();
        });

        dropdown.appendChild(itemButton);
      });

      const rect = button.getBoundingClientRect();

      dropdown.style.left = Math.max(
        0,
        Math.min(rect.left, window.innerWidth - 200)
      ) + "px";

      dropdown.style.top = rect.bottom + "px";
      dropdown.hidden = false;
    });
  });

  document.addEventListener("click", event => {
    if (
      !dropdown.contains(event.target) &&
      !event.target.closest(".editor-menu")
    ) {
      closeMenu();
    }
  });
}


// パラメータ
function initializeParameterControls() {
  initializeParameterManager(state);
  initializeParameterBinding(state);
  initializeParameterUI(state);

  const facialParameters = [
    { name: "左目の開閉", min: 0, max: 1 },
    { name: "右目の開閉", min: 0, max: 1 },
    { name: "眉の角度", min: -1, max: 1 },
    { name: "口の開閉", min: 0, max: 1 },
    { name: "口角", min: -1, max: 1 }
  ];

  facialParameters.forEach(item => {
    const exists = state.parameters.some(
      parameter => parameter.name === item.name
    );

    if (exists) return;

    createParameter(state, {
      name: item.name,
      value: 0,
      min: item.min,
      max: item.max,
      step: 0.01
    });
  });

  renderParameterUI(state);

  const addButton = document.getElementById("addParameterButton");

  if (!addButton) return;

  addButton.addEventListener("click", () => {
    createParameter(state, {
      name: `パラメータ ${state.parameters.length + 1}`,
      value: 0,
      min: -1,
      max: 1,
      step: 0.01
    });

    renderParameterUI(state);
    state.project.modified = true;
  });
}


// タイムライン
function initializeTimelineUI() {
  const timelineCanvas = document.getElementById("timelineCanvas");

  if (!timelineCanvas) {
    console.warn("タイムラインキャンバスが見つかりません");
    return;
  }

  Object.assign(timelineCanvas.style, {
    display: "block",
    width: "100%",
    height: "100%",
    touchAction: "pan-y"
  });

  initializeTimeline(state);

  state.requestTimelineRender = () => {
    renderTimeline(state, timelineCanvas);
  };

  initializeTimelineInteraction(state, timelineCanvas);

  state.requestTimelineRender();

  window.addEventListener("resize", () => {
    state.requestTimelineRender?.();
  });
}


// アニメーション
function initializeAnimationControls() {
  initializeAnimationManager(state);

  createAnimation(state, {
    name: "新しいアニメーション",
    duration: 5,
    frameRate: 30
  });

  initializePlayback(state);

  const playButton = document.getElementById("playButton");
  const stopButton = document.getElementById("stopButton");
  const keyframeButton = document.getElementById("addKeyframeButton");

  playButton?.addEventListener("click", () => {
    playAnimation(state);
  });

  stopButton?.addEventListener("click", () => {
    stopAnimation(state);
    state.requestTimelineRender?.();
  });

  keyframeButton?.addEventListener("click", () => {
    const recorded = recordSelectedPart(state);

    if (recorded.length === 0) {
      alert("先にパーツを選択してね！");
      return;
    }

    state.requestTimelineRender?.();

    console.log("キーフレームを記録したよ！", recorded);
  });
}


// パネルサイズ変更
function initializePanelResizer() {
  const layout = document.querySelector(".editor-layout");
  const handle = document.getElementById("panelResizeHandle");
  const canvasArea = document.querySelector(".canvas-area");

  if (!layout || !handle || !canvasArea) return;

  let startY = 0;
  let startHeight = 0;

  handle.addEventListener("pointerdown", event => {
    if (window.innerWidth > 600) return;

    startY = event.clientY;
    startHeight = canvasArea.getBoundingClientRect().height;

    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  handle.addEventListener("pointermove", event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;

    const delta = event.clientY - startY;
    const availableHeight = layout.clientHeight - handle.offsetHeight;
    const minTop = 160;
    const minBottom = 120;

    const newHeight = Math.max(
      minTop,
      Math.min(startHeight + delta, availableHeight - minBottom)
    );

    layout.style.gridTemplateRows =
      `${newHeight}px ${handle.offsetHeight}px minmax(120px, 1fr)`;
  });

  handle.addEventListener("pointerup", event => {
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
  });

  handle.addEventListener("pointercancel", event => {
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
  });
}


// プロジェクト保存・読み込み
function initializeProjectControls() {
  const saveButton = document.getElementById("saveButton");
  const exportButton = document.getElementById("exportButton");

  if (!saveButton) {
    console.warn("保存ボタンが見つかりません");
    return;
  }

  const buttonArea = saveButton.parentElement;

  if (!buttonArea) return;

  let loadButton = document.getElementById("loadProjectButton");

  if (!loadButton) {
    loadButton = document.createElement("button");
    loadButton.id = "loadProjectButton";
    loadButton.type = "button";
    loadButton.textContent = "読み込み";
    loadButton.className = saveButton.className;

    if (exportButton && exportButton.parentElement === buttonArea) {
      buttonArea.insertBefore(loadButton, exportButton);
    } else {
      buttonArea.appendChild(loadButton);
    }
  }

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,.inochi.json,application/json";
  fileInput.hidden = true;

  document.body.appendChild(fileInput);

  saveButton.addEventListener("click", () => {
    try {
      downloadProjectFile(state);
      alert("プロジェクトを保存したよ！");
    } catch (error) {
      console.error(error);
      alert("保存に失敗しました: " + error.message);
    }
  });

  loadButton.addEventListener("click", () => {
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];

    if (!file) return;

    try {
      await readProjectFile(state, file);

      state.refreshPartList?.();
      renderParameterUI(state);
      state.requestRender?.();
      state.requestTimelineRender?.();

      // 読み込んだ状態を新しい履歴の開始点にする
      initializeHistory(state);

      alert("プロジェクトを読み込んだよ！");
    } catch (error) {
      console.error(error);
      alert("読み込みに失敗しました: " + error.message);
    }

    fileInput.value = "";
  });
}


// メッシュ編集
function initializeMeshControls() {
  const meshButton = document.querySelector(
    '.tool-button[data-tool="mesh"]'
  );

  if (!meshButton) return;

  const buttonArea = meshButton.parentElement;

  const detailButton = document.createElement("button");

  detailButton.textContent = "メッシュ細分化";
  detailButton.className = "wide-button";
  detailButton.style.marginTop = "8px";

  buttonArea.appendChild(detailButton);

  const resetButton = document.createElement("button");

  resetButton.textContent = "選択頂点をリセット";
  resetButton.className = "wide-button";
  resetButton.style.marginTop = "8px";

  buttonArea.appendChild(resetButton);

  const resetAllButton = document.createElement("button");

  resetAllButton.textContent = "全頂点をリセット";
  resetAllButton.className = "wide-button";
  resetAllButton.style.marginTop = "8px";

  buttonArea.appendChild(resetAllButton);

  meshButton.addEventListener("click", () => {
    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (!part || !part.image) {
      alert("先にメッシュを作りたいパーツを選択してね！");
      return;
    }

    let mesh = state.meshes.find(
      item => item.partId === part.id
    );

    if (!mesh) {
      mesh = generatePartMesh(state, part.id, {
        columns: 4,
        rows: 4
      });
    }

    enableMeshEditor(state, mesh.id);

    state.activeTool = "mesh";
    state.requestRender?.();
  });

  detailButton.addEventListener("click", () => {
    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (!part || !part.image) {
      alert("先にパーツを選択してね！");
      return;
    }

    const mesh = state.meshes.find(
      item => item.partId === part.id
    );

    if (!mesh) {
      alert("先にメッシュを作成してね！");
      return;
    }

    const columns = Number(
      prompt("横の分割数を入力してね（1〜50）", "8")
    );

    if (!Number.isInteger(columns) || columns < 1 || columns > 50) {
      return;
    }

    const rows = Number(
      prompt("縦の分割数を入力してね（1〜50）", "8")
    );

    if (!Number.isInteger(rows) || rows < 1 || rows > 50) {
      return;
    }

    regenerateMesh(state, mesh.id, {
      columns,
      rows
    });

    state.meshEditor.selectedVertexIndex = null;
    state.requestRender?.();

    alert("メッシュを細かくしたよ！");
  });

  resetButton.addEventListener("click", () => {
    const success = resetSelectedVertex(state);

    if (!success) {
      alert("先にリセットしたい頂点を選択してね！");
      return;
    }

    state.requestRender?.();

    alert("頂点を元の位置に戻したよ！");
  });

  resetAllButton.addEventListener("click", () => {
    const success = resetMeshVertices(state);

    if (!success) {
      alert("先にメッシュを作成して選択してね！");
      return;
    }

    state.meshEditor.selectedVertexIndex = null;
    state.requestRender?.();

    alert("すべての頂点を元の位置に戻したよ！");
  });
}


// エディター起動
function startEditor() {
  initializeEditor(state);

  initializeMeshManager(state);
  initializeMeshEditor(state);
  initializeMeshControls();
  initializePanelResizer();
  initializeTimelineToggle();

  state.requestRender = () => {
    renderCanvas(state);
    state.requestTimelineRender?.();
  };

  renderCanvas(state);

  initializeParameterControls();
  initializeAnimationControls();
  initializeTimelineUI();
  initializeEditorMenu();
  initializeProjectControls();

  // 履歴を初期化してボタンを接続
  initializeHistory(state);
  initializeHistoryControls();

  console.log("Inochi Live2D Studio 起動完了");
}


// タイムライン表示切り替え
function initializeTimelineToggle() {
  const timeline = document.querySelector(".timeline-panel");
  const layout = document.querySelector(".editor-layout");
  const button = document.getElementById("timelineToggleButton");

  if (!timeline || !layout || !button) return;

  button.addEventListener("click", () => {
    const isCollapsed = timeline.classList.toggle("collapsed");

    if (isCollapsed) {
      const headerHeight = window.innerWidth <= 600 ? 52 : 58;

      layout.style.height =
        `calc(100dvh - ${headerHeight}px - 36px - 42px)`;

      button.textContent = "▼ 開く";
    } else {
      layout.style.height = "";

      button.textContent = "▲ 閉じる";
    }
  });
}


// DOM読み込み後に起動
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startEditor);
} else {
  startEditor();
}
