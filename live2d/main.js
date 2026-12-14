
import { createEditorState } from "./core/editor-state.js";
import { initializeEditor } from "./core/editor-init.js";
import { renderCanvas } from "./canvas/canvas-renderer.js";
import { initializePhysicsManager } from "./physics/physics-manager.js";
import { initializePhysicsUI } from "./physics/physics-ui.js";
import { initializePartGroups } from "./parts/part-groups.js";

import {
  initializeDeformerManager
} from "./deformers/deformer-manager.js";

import {
  initializeDeformerUI
} from "./deformers/deformer-ui.js";


import {
  initializeHistory,
  undo,
  redo,
  recordHistory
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
  createAnimation,
  getSelectedAnimation,
  selectAnimation,
  removeAnimation,
  renameAnimation,
  setAnimationDuration,
  setAnimationLoop
} from "./animation/animation-manager.js";

import {
  initializeAutoBlink
} from "./animation/auto-blink.js";

import {
  initializeSimpleBlinkSetup
} from "./animation/simple-blink-setup.js";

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
  initializeKeyframeInteraction
} from "./animation/keyframe-interaction.js";

import {
  initializeKeyframeEditor,
  duplicateKeyframe,
  copySelectedKeyframes,
  pasteKeyframes,
  deleteSelectedKeyframes,
  getSelectedKeyframes
} from "./animation/keyframe-editor.js";

import {
  initializeTrackUI
} from "./animation/track-ui.js";

import {
  initializeMeshManager
} from "./mesh/mesh-manager.js";

import {
  initializeMeshEditor,
  generatePartMesh,
  enableMeshEditor,
  resetSelectedVertex,
  resetMeshVertices,
  addMeshTriangle,
  deleteSelectedTriangle,
  selectTriangle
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
    { label: "メッシュツール", tool: "mesh" },
    { label: "三角形を追加", target: "addTriangleButton" },
    { label: "三角形を削除", target: "deleteTriangleButton" }
  ],

  animation: [
    { label: "アニメーション作成", target: "newAnimationButton" },
    { label: "再生", target: "playButton" },
    { label: "停止", target: "stopButton" },
    { label: "キーフレームを追加", target: "addKeyframeButton" },
    { label: "キーフレームを複製", target: "duplicateKeyframeButton" },
    { label: "キーフレームをコピー", target: "copyKeyframeButton" },
    { label: "キーフレームを貼り付け", target: "pasteKeyframeButton" },
    { label: "キーフレームを削除", target: "deleteKeyframeButton" }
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
    recordHistory(state);

    createParameter(state, {
      name: `パラメータ ${state.parameters.length + 1}`,
      value: 0,
      min: -1,
      max: 1,
      step: 0.01
    });

    recordHistory(state);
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
  initializeKeyframeInteraction(state, timelineCanvas);

  state.requestTimelineRender();

  window.addEventListener("resize", () => {
    state.requestTimelineRender?.();
  });
}


// ボタン作成
function createControlButton(parent, id, label, action) {
  const button = document.createElement("button");

  button.id = id;
  button.type = "button";
  button.textContent = label;

  button.addEventListener("click", action);

  parent.appendChild(button);

  return button;
}


// アニメーション管理UI
function initializeAnimationManagement(controls) {
  if (!controls) return;

  const select = document.createElement("select");
  select.id = "animationSelect";
  select.setAttribute("aria-label", "アニメーション選択");

  select.style.maxWidth = "150px";

  controls.appendChild(select);

  function refreshAnimationSelect() {
    select.replaceChildren();

    state.animations.forEach(animation => {
      const option = document.createElement("option");

      option.value = animation.id;
      option.textContent = animation.name;

      select.appendChild(option);
    });

    select.value =
      state.animationManager.selectedAnimationId || "";
  }

  select.addEventListener("change", () => {
    stopAnimation(state);
    selectAnimation(state, select.value);

    state.requestTimelineRender?.();
    state.requestRender?.();
    state.refreshTrackUI?.();
  });


  // 新規作成
  createControlButton(
    controls,
    "newAnimationButton",
    "＋ アニメ作成",
    () => {
      const name = prompt(
        "アニメーション名を入力してね",
        "新しいアニメーション"
      );

      if (name === null || !name.trim()) return;

      recordHistory(state);

      createAnimation(state, {
        name: name.trim(),
        duration: 5,
        frameRate: 30
      });

      recordHistory(state);

      state.project.modified = true;

      refreshAnimationSelect();
      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
    }
  );


  // 名前変更
  createControlButton(
    controls,
    "renameAnimationButton",
    "名前変更",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      const name = prompt(
        "新しい名前を入力してね",
        animation.name
      );

      if (name === null) return;

      if (!name.trim()) {
        alert("名前を入力してね！");
        return;
      }

      recordHistory(state);

      const success = renameAnimation(
        state,
        animation.id,
        name
      );

      if (!success) return;

      recordHistory(state);

      state.project.modified = true;
      refreshAnimationSelect();
    }
  );


  // 長さ変更
  createControlButton(
    controls,
    "durationAnimationButton",
    "長さ変更",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      const value = prompt(
        "長さを秒で入力してね",
        String(animation.duration)
      );

      if (value === null) return;

      const duration = Number(value);

      if (!Number.isFinite(duration) || duration <= 0) {
        alert("0より大きい数字を入力してね！");
        return;
      }

      recordHistory(state);

      const success = setAnimationDuration(
        state,
        animation.id,
        duration
      );

      if (!success) return;

      recordHistory(state);

      state.project.modified = true;
      state.requestTimelineRender?.();
    }
  );


  // ループ切り替え
  createControlButton(
    controls,
    "loopAnimationButton",
    "ループ切替",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      const nextValue = !animation.loop;

      recordHistory(state);

      const success = setAnimationLoop(
        state,
        animation.id,
        nextValue
      );

      if (!success) return;

      recordHistory(state);

      state.project.modified = true;

      alert(
        nextValue
          ? "ループ再生 ON"
          : "ループ再生 OFF"
      );
    }
  );


  // 削除
  createControlButton(
    controls,
    "deleteAnimationButton",
    "アニメ削除",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      if (state.animations.length <= 1) {
        alert("最後のアニメーションは削除できないよ！");
        return;
      }

      if (!confirm(`「${animation.name}」を削除する？`)) {
        return;
      }

      stopAnimation(state);

      recordHistory(state);

      const success = removeAnimation(
        state,
        animation.id
      );

      if (!success) return;

      const nextId =
        state.animationManager.selectedAnimationId;

      if (nextId) {
        selectAnimation(state, nextId);
      }

      recordHistory(state);

      state.project.modified = true;

      refreshAnimationSelect();
      state.requestTimelineRender?.();
      state.requestRender?.();
      state.refreshTrackUI?.();
    }
  );

  refreshAnimationSelect();

  state.refreshAnimationSelect = refreshAnimationSelect;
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
    state.refreshTrackUI?.();

    console.log("キーフレームを記録したよ！", recorded);
  });

  const controls = keyframeButton?.parentElement;

  if (!controls) return;


  // キーフレーム複製
  createControlButton(
    controls,
    "duplicateKeyframeButton",
    "複製",
    () => {
      const selected = getSelectedKeyframes(state);

      if (selected.length === 0) {
        alert("複製するキーフレームを選択してね！");
        return;
      }

      let duplicated = 0;

      for (const item of selected) {
        const result = duplicateKeyframe(
          state,
          item.animationId,
          item.trackId,
          item.keyframeId
        );

        if (result) duplicated++;
      }

      if (duplicated === 0) {
        alert("複製できなかったよ！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
    }
  );


  // キーフレームコピー
  createControlButton(
    controls,
    "copyKeyframeButton",
    "コピー",
    () => {
      if (!copySelectedKeyframes(state)) {
        alert("コピーするキーフレームを選択してね！");
      }
    }
  );


  // キーフレーム貼り付け
  createControlButton(
    controls,
    "pasteKeyframeButton",
    "貼り付け",
    () => {
      const animationId =
        state.animationManager.selectedAnimationId;

      const pasted = pasteKeyframes(
        state,
        animationId,
        state.animationManager.currentTime
      );

      if (pasted.length === 0) {
        alert("貼り付けできなかったよ！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
    }
  );


  // キーフレーム削除
  createControlButton(
    controls,
    "deleteKeyframeButton",
    "削除",
    () => {
      const deleted = deleteSelectedKeyframes(state);

      if (deleted === 0) {
        alert("削除するキーフレームを選択してね！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
    }
  );


  // アニメーション管理
  initializeAnimationManagement(controls);

  // トラック管理
  initializeTrackUI(state, controls);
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

      state.refreshDeformerList?.();
      state.refreshPartList?.();
      state.refreshPaintUI?.();
      
      renderParameterUI(state);
      state.requestRender?.();
      state.requestTimelineRender?.();

      state.refreshAnimationSelect?.();
      state.refreshTrackUI?.();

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

  if (!buttonArea) return;

  function createMeshButton(id, label) {
    const button = document.createElement("button");

    button.id = id;
    button.type = "button";
    button.textContent = label;
    button.className = "wide-button";
    button.style.marginTop = "8px";

    buttonArea.appendChild(button);

    return button;
  }

  const detailButton = createMeshButton(
    "meshDetailButton",
    "メッシュ細分化"
  );

  const resetButton = createMeshButton(
    "resetVertexButton",
    "選択頂点をリセット"
  );

  const resetAllButton = createMeshButton(
    "resetAllVerticesButton",
    "全頂点をリセット"
  );

  const addTriangleButton = createMeshButton(
    "addTriangleButton",
    "三角形を追加"
  );

  const deleteTriangleButton = createMeshButton(
    "deleteTriangleButton",
    "選択三角形を削除"
  );


  // メッシュツール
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

    if (!mesh) {
      alert("メッシュを作成できませんでした。");
      return;
    }

    enableMeshEditor(state, mesh.id);

    state.activeTool = "mesh";
    state.requestRender?.();
  });


  // メッシュ細分化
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

    const columnsInput = prompt(
      "横の分割数を入力してね（1〜50）",
      "8"
    );

    if (columnsInput === null) return;

    const columns = Number(columnsInput);

    if (!Number.isInteger(columns) || columns < 1 || columns > 50) {
      alert("分割数は1〜50の整数にしてね！");
      return;
    }

    const rowsInput = prompt(
      "縦の分割数を入力してね（1〜50）",
      "8"
    );

    if (rowsInput === null) return;

    const rows = Number(rowsInput);

    if (!Number.isInteger(rows) || rows < 1 || rows > 50) {
      alert("分割数は1〜50の整数にしてね！");
      return;
    }

    regenerateMesh(state, mesh.id, {
      columns,
      rows
    });

    state.meshEditor.selectedVertexIndex = null;
    state.meshEditor.selectedTriangleId = null;

    state.requestRender?.();

    alert("メッシュを細かくしたよ！");
  });


  // 選択頂点をリセット
  resetButton.addEventListener("click", () => {
    const success = resetSelectedVertex(state);

    if (!success) {
      alert("先にリセットしたい頂点を選択してね！");
      return;
    }

    state.requestRender?.();

    alert("頂点を元の位置に戻したよ！");
  });


  // 全頂点をリセット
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


  // 三角形を追加
  addTriangleButton.addEventListener("click", () => {
    const mesh = state.meshes.find(
      item => item.id === state.meshManager?.selectedMeshId
    );

    if (!mesh) {
      alert("先にメッシュツールを選択してね！");
      return;
    }

    const askIndex = label => {
      const value = prompt(
        `${label}の頂点番号を入力してね（0から開始）`
      );

      if (value === null || value.trim() === "") {
        return null;
      }

      const index = Number(value);

      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= mesh.vertices.length
      ) {
        alert("存在する頂点番号を入力してね！");
        return null;
      }

      return index;
    };

    const a = askIndex("1つ目");
    if (a === null) return;

    const b = askIndex("2つ目");
    if (b === null) return;

    const c = askIndex("3つ目");
    if (c === null) return;

    if (new Set([a, b, c]).size !== 3) {
      alert("3つの異なる頂点番号を入力してね！");
      return;
    }

    const triangle = addMeshTriangle(state, a, b, c);

    if (!triangle) {
      alert("三角形を追加できませんでした。");
      return;
    }

    selectTriangle(state, triangle.id);

    state.meshEditor.selectedVertexIndex = null;
    state.requestRender?.();

    alert("三角形を追加したよ！");
  });


  // 選択三角形を削除
  deleteTriangleButton.addEventListener("click", () => {
    const success = deleteSelectedTriangle(state);

    if (!success) {
      alert("先に削除したい三角形をタップして選択してね！");
      return;
    }

    state.requestRender?.();

    alert("選択した三角形を削除したよ！");
  });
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


// エディター起動
function startEditor() {
  initializeEditor(state);
  initializePartGroups(state);

  initializeDeformerManager(state);
  initializeDeformerUI(state);

  initializeMeshManager(state);
  initializeMeshEditor(state);
  initializeMeshControls();

  initializePanelResizer();
  initializeTimelineToggle();

  state.requestRender = () => {
    renderCanvas(state);
    state.requestTimelineRender?.();
  };

  initializePhysicsManager(state);
  initializePhysicsUI(state);
  renderCanvas(state);

  initializeParameterControls();
  initializeAutoBlink(state);
  initializeSimpleBlinkSetup(state);
  initializeAnimationControls();
  initializeKeyframeEditor(state);
  initializeTimelineUI();

  initializeEditorMenu();
  initializeProjectControls();

  initializeHistory(state);
  initializeHistoryControls();

  console.log("Inochi Live2D Studio 起動完了");
}


// DOM読み込み後に起動
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startEditor);
} else {
  startEditor();
}
