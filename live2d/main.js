
import { createEditorState } from "./core/editor-state.js";
import { initializeEditor } from "./core/editor-init.js";
import { renderCanvas } from "./canvas/canvas-renderer.js?v=2500";

import { initializePhysicsManager } from "./physics/physics-manager.js";
import { initializePhysicsUI } from "./physics/physics-ui.js";

import { initializePartGroups } from "./parts/part-groups.js";

import { initializeDeformerManager } from "./deformers/deformer-manager.js";
import { initializeDeformerUI } from "./deformers/deformer-ui.js";

import { initializeHistory } from "./core/history-manager.js";
import { initializeHistoryControls } from "./core/history-controls.js";

import {
  initializePanelResizer,
  initializeTimelineToggle,
  initializePanelReset
} from "./core/panel-controls.js";

import { initializeProjectControls } from "./core/project-controls.js";
import { initializeWorkspaceControls } from "./core/workspace-controls.js";

import { initializeParameterControls } from "./parameters/parameter-controls.js";
import { renderParameterUI } from "./parameters/parameter-ui.js";

import { initializeAutoBlink } from "./animation/auto-blink.js";
import { initializeSimpleBlinkSetup } from "./animation/simple-blink-setup.js";
import { initializeAnimationControls } from "./animation/animation-controls.js";
import { initializeKeyframeEditor } from "./animation/keyframe-editor.js";
import { initializeTimelineUI } from "./animation/timeline-ui.js";

import { initializeMeshManager } from "./mesh/mesh-manager.js";
import { initializeMeshEditor } from "./mesh/mesh-editor.js";
import { initializeMeshControls } from "./mesh/mesh-controls.js";

import { initializeEditorMenu } from "./ui/editor-menu.js";
import { initializeChatLink } from "./core/chat-link.js?v=2500";
import { initializeMobileUsability } from "./ui/mobile-usability.js?v=2500";
import { initializeFeaturePack } from "./ui/feature-pack.js?v=2500";
import { initializeFeaturesAll } from "./ui/features-all.js?v=2500";
import { initializeAiCutout } from "./ai/ai-cutout.js?v=2500";
import { initializeSheetSlicer } from "./ui/sheet-slicer.js?v=2500";
import { initializeInpaint } from "./ui/inpaint.js?v=2500";
import { initializeSelectTools } from "./ui/select-tools.js?v=2500";
import { initializePartExport } from "./ui/part-export.js?v=2500";
import { initializeScaleTool } from "./ui/scale-tool.js?v=2500";
import { initializeMeshPoints } from "./ui/mesh-points.js?v=2500";
import { initializePartSelect } from "./ui/part-select.js?v=2500";
import { initializeSoloLock } from "./ui/solo-lock.js?v=2500";
import { initializeTopBar } from "./ui/topbar.js?v=2500";
import { initializeLightExport } from "./ui/light-export.js?v=2500";

const state = createEditorState();

window.inochiLive2D = state;


function startEditor() {
  // エディター基本設定
  initializeEditor(state);
  initializePartGroups(state);

  // デフォーマ
  initializeDeformerManager(state);
  initializeDeformerUI(state);

  // メッシュ
  initializeMeshManager(state);
  initializeMeshEditor(state);
  initializeMeshControls(state);

  // パネル操作
  initializePanelResizer();
  initializeTimelineToggle();
  initializePanelReset();

  // 空状態の案内（◇ モデルを制作しよう）はパーツが無い時だけ出す。
  // 画像読込以外（プロジェクトJSON読込・自動保存の復元・シート切り出し等）でも
  // 消えるよう、描画のたびにパーツ数で切り替える。
  const syncCanvasEmpty = () => {
    const empty = document.getElementById("canvasEmpty");
    if (!empty) return;
    const hasParts = (state.parts || []).length > 0;
    empty.style.display = hasParts ? "none" : "";
    empty.style.pointerEvents = hasParts ? "none" : "";
  };
  state.syncCanvasEmpty = syncCanvasEmpty;

  // 描画更新
  state.requestRender = () => {
    syncCanvasEmpty();
    renderCanvas(state);
    state.requestTimelineRender?.();
  };

  // 物理演算
  initializePhysicsManager(state);
  initializePhysicsUI(state);

  renderCanvas(state);
  syncCanvasEmpty();
  // 描画を呼ばない経路でパーツが増減しても案内が残らないよう見張る
  setInterval(syncCanvasEmpty, 500);

  // パラメータ
  initializeParameterControls(state);

  // まばたき
  initializeAutoBlink(state);
  initializeSimpleBlinkSetup(state);

  // アニメーション
  initializeAnimationControls(state);
  initializeKeyframeEditor(state);

  // タイムライン
  initializeTimelineUI(state);

  // プロジェクト
  initializeProjectControls(
    state,
    renderParameterUI,
    initializeHistory
  );
  initializeChatLink(state);
  initializeMobileUsability(state);
  initializeFeaturePack(state);
  initializeAiCutout(state);
  initializeFeaturesAll(state);
  initializeSheetSlicer(state);
  initializeInpaint(state);
  initializeSelectTools(state);
  initializePartExport(state);
  initializeScaleTool(state);
  initializeMeshPoints(state);
  initializePartSelect(state);
  initializeSoloLock(state);
  initializeTopBar(state);
  initializeLightExport(state);

  // 編集履歴
  initializeHistory(state);
  initializeHistoryControls(state);

  // ワークスペース表示切替
  initializeWorkspaceControls();

  // メニュー
  initializeEditorMenu();

  console.log("Inochi Live2D Studio 起動完了");
}


// DOM読み込み後に起動
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startEditor);
} else {
  startEditor();
}
