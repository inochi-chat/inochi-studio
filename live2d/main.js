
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

// スマホUIはキャッシュを更新
import { initializeMobileUsability } from "./ui/mobile-usability.js?v=2702";
import { initializeTopBar } from "./ui/topbar.js?v=2702";

import { initializeFeaturePack } from "./ui/feature-pack.js?v=2500";
import { initializeFeaturesAll } from "./ui/features-all.js?v=2500";

import { initializeAiCutout } from "./ai/ai-cutout.js?v=2500";
import { initializeSheetSlicer } from "./ui/sheet-slicer.js?v=2500";
import { initializeSheetPartsImport } from "./ui/sheet-parts-import.js";
import { initializeInpaint } from "./ui/inpaint.js?v=2500";

import { initializeSelectTools } from "./ui/select-tools.js?v=2500";
import { initializePartExport } from "./ui/part-export.js?v=2500";
import { initializeScaleTool } from "./ui/scale-tool.js?v=2500";

import { initializeMeshPoints } from "./ui/mesh-points.js?v=2500";
import { initializePartSelect } from "./ui/part-select.js?v=2500";
import { initializeSoloLock } from "./ui/solo-lock.js?v=2500";

import { initializeLightExport } from "./ui/light-export.js?v=2500";

import { initializeSettingsOrganizer } from "./ui/settings-organizer.js";
import { initializeSettingsPanelLayout } from "./ui/settings-panel-layout.js";

const state = createEditorState();

window.inochiLive2D = state;

let editorStarted = false;

function startEditor() {
  if (editorStarted) return;
  editorStarted = true;

  try {
    // =====================================
    // 基本エディター初期化
    // =====================================

    initializeEditor(state);

    // =====================================
    // スマホUIを先に初期化
    // =====================================

    try {
      initializeMobileUsability(state);
      initializeTopBar(state);
      console.log("スマホUI初期化完了");
    } catch (error) {
      console.error("スマホUI初期化エラー:", error);
    }

    // =====================================
    // パーツ・履歴
    // =====================================

    initializePartGroups(state);

    initializeHistory(state);
    initializeHistoryControls(state);

    // =====================================
    // デフォーマ
    // =====================================

    initializeDeformerManager(state);
    initializeDeformerUI(state);

    // =====================================
    // メッシュ
    // =====================================

    initializeMeshManager(state);
    initializeMeshEditor(state);
    initializeMeshControls(state);

    // =====================================
    // パネル操作
    // =====================================

    initializePanelResizer();
    initializeTimelineToggle();
    initializePanelReset();

    // =====================================
    // キャンバス空表示制御
    // =====================================

    const syncCanvasEmpty = () => {
      const empty = document.getElementById("canvasEmpty");

      if (!empty) return;

      const hasParts = (state.parts || []).length > 0;

      empty.style.display = hasParts ? "none" : "";
      empty.style.pointerEvents = hasParts ? "none" : "";
    };

    state.syncCanvasEmpty = syncCanvasEmpty;

    // =====================================
    // 描画処理
    // =====================================

    state.requestRender = () => {
      syncCanvasEmpty();
      renderCanvas(state);
      state.requestTimelineRender?.();
    };

    renderCanvas(state);
    syncCanvasEmpty();

    setInterval(syncCanvasEmpty, 500);

    // =====================================
    // 物理演算
    // =====================================

    initializePhysicsManager(state);
    initializePhysicsUI(state);

    // =====================================
    // パラメータ
    // =====================================

    initializeParameterControls(state);

    // =====================================
    // まばたき
    // =====================================

    initializeAutoBlink(state);
    initializeSimpleBlinkSetup(state);

    // =====================================
    // アニメーション・タイムライン
    // =====================================

    initializeKeyframeEditor(state);
    initializeAnimationControls(state);
    initializeTimelineUI(state);

    // =====================================
    // プロジェクト操作
    // =====================================

    initializeProjectControls(
      state,
      renderParameterUI,
      initializeHistory
    );

    // =====================================
    // エディターメニュー
    // =====================================

    initializeEditorMenu();

    // =====================================
    // チャット連携
    // =====================================

    initializeChatLink(state);

    // =====================================
    // 機能パック
    // =====================================

    initializeFeaturePack(state);
    initializeFeaturesAll(state);

    // =====================================
    // AI画像編集
    // =====================================

    initializeAiCutout(state);
    initializeSheetSlicer(state);
    initializeSheetPartsImport(state);
    initializeInpaint(state);

    // =====================================
    // 選択・編集ツール
    // =====================================

    initializeSelectTools(state);
    initializePartSelect(state);
    initializeScaleTool(state);

    // =====================================
    // メッシュ補助
    // =====================================

    initializeMeshPoints(state);
    initializeSoloLock(state);

    // =====================================
    // 書き出し
    // =====================================

    initializePartExport(state);
    initializeLightExport(state);

    // =====================================
    // 設定パネル
    // =====================================

    initializeSettingsOrganizer();
    initializeSettingsPanelLayout();

    // =====================================
    // 起動完了
    // =====================================

    console.log("Inochi Studio 起動処理完了");

  } catch (error) {
    editorStarted = false;

    console.error("Inochi Studio 起動エラー:", error);

    alert(
      "エディターの起動中にエラーが発生しました。\n" +
      "ページを再読み込みしてください。\n" +
      "詳細はブラウザのコンソールを確認してください。"
    );
  }
}

// =====================================
// 起動タイミング
// =====================================

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    startEditor,
    { once: true }
  );
} else {
  startEditor();
}
