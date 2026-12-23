
import { createEditorState } from "./core/editor-state.js";
import { initializeEditor } from "./core/editor-init.js?v=3200";
import { renderCanvas } from "./canvas/canvas-renderer.js?v=3200";

import { initializePhysicsManager } from "./physics/physics-manager.js?v=3200";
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
} from "./core/panel-controls.js?v=3200";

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

import { initializeEditorMenu } from "./ui/editor-menu.js?v=3200";
import { initializeChatLink } from "./core/chat-link.js?v=2500";

// スマホUIはキャッシュを更新
import { initializeMobileUsability } from "./ui/mobile-usability.js?v=3200";
import { initializeTopBar } from "./ui/topbar.js?v=3200";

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

import { initializeSettingsOrganizer } from "./ui/settings-organizer.js?v=3200";
import { initializeSettingsPanelLayout } from "./ui/settings-panel-layout.js";

const state = createEditorState();

window.inochiLive2D = state;

let editorStarted = false;

function startEditor() {
  if (editorStarted) return;
  editorStarted = true;

  const safe = (label, fn) => {
    try { fn(); } catch (error) {
      console.error(`初期化エラー（${label}）:`, error);
    }
  };
  state.safeInit = safe;

  try {
    // スマホUIを先に初期化（本体で失敗してもタブを残す）
    safe("スマホUI", () => initializeMobileUsability(state));
    safe("タブバー", () => initializeTopBar(state));

    safe("エディター本体", () => initializeEditor(state));

    // この下は今のコードをそのまま残す
    // =====================================
    // パーツ・履歴
    // =====================================

    safe("initializePartGroups(sta", () => initializePartGroups(state));

    safe("initializeHistory(state)", () => initializeHistory(state));
    safe("initializeHistoryControl", () => initializeHistoryControls(state));

    // =====================================
    // デフォーマ
    // =====================================

    safe("initializeDeformerManage", () => initializeDeformerManager(state));
    safe("initializeDeformerUI(sta", () => initializeDeformerUI(state));

    // =====================================
    // メッシュ
    // =====================================

    safe("initializeMeshManager(st", () => initializeMeshManager(state));
    safe("init", () => initializeMeshEditor(state));
    safe("initializeMeshControls(s", () => initializeMeshControls(state));

    // =====================================
    // パネル操作
    // =====================================

    safe("initializePanelResizer()", () => initializePanelResizer(state));
    safe("initializeTimelineToggle", () => initializeTimelineToggle(state));
    safe("initializePanelReset();", () => initializePanelReset());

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

    let renderQueued = false;

    state.requestRender = () => {
      if (renderQueued) return;
      renderQueued = true;

      requestAnimationFrame(() => {
        renderQueued = false;
        syncCanvasEmpty();
        renderCanvas(state);
        state.requestTimelineRender?.();
      });
    };

    renderCanvas(state);
    syncCanvasEmpty();

    setInterval(syncCanvasEmpty, 500);

    // =====================================
    // 物理演算
    // =====================================

    safe("initializePhysicsManager", () => initializePhysicsManager(state));
    safe("initializePhysicsUI(stat", () => initializePhysicsUI(state));

    // =====================================
    // パラメータ
    // =====================================

    safe("initializeParameterContr", () => initializeParameterControls(state));

    // =====================================
    // まばたき
    // =====================================

    safe("initializeAutoBlink(stat", () => initializeAutoBlink(state));
    safe("initializeSimpleBlinkSet", () => initializeSimpleBlinkSetup(state));

    // =====================================
    // アニメーション・タイムライン
    // =====================================

    safe("init", () => initializeKeyframeEditor(state));
    safe("initializeAnimationContr", () => initializeAnimationControls(state));
    safe("initializeTimelineUI(sta", () => initializeTimelineUI(state));

    // =====================================
    // プロジェクト操作
    // =====================================

    safe("プロジェクト操作", () => initializeProjectControls(
      state,
      renderParameterUI,
      initializeHistory
    ));

    // =====================================
    // エディターメニュー
    // =====================================

    safe("initializeEditorMenu();", () => initializeEditorMenu());

    // =====================================
    // チャット連携
    // =====================================

    safe("initializeChatLink(state", () => initializeChatLink(state));

    // =====================================
    // 機能パック
    // =====================================

    safe("initializeFeaturePack(st", () => initializeFeaturePack(state));
    safe("initializeFeaturesAll(st", () => initializeFeaturesAll(state));

    // =====================================
    // AI画像編集
    // =====================================

    safe("initializeAiCutout(state", () => initializeAiCutout(state));
    safe("initializeSheetSlicer(st", () => initializeSheetSlicer(state));
    safe("initializeSheetPartsImpo", () => initializeSheetPartsImport(state));
    safe("initializeInpaint(state)", () => initializeInpaint(state));

    // =====================================
    // 選択・編集ツール
    // =====================================

    safe("initializeSelectTools(st", () => initializeSelectTools(state));
    safe("initializePartSelect(sta", () => initializePartSelect(state));
    safe("initializeScaleTool(stat", () => initializeScaleTool(state));

    // =====================================
    // メッシュ補助
    // =====================================

    safe("initializeMeshPoints(sta", () => initializeMeshPoints(state));
    safe("initializeSoloLock(state", () => initializeSoloLock(state));

    // =====================================
    // 書き出し
    // =====================================

    safe("initializePartExport(sta", () => initializePartExport(state));
    safe("initializeLightExport(st", () => initializeLightExport(state));

    // =====================================
    // 設定パネル
    // =====================================

    safe("initializeSettingsOrgani", () => initializeSettingsOrganizer());
    safe("initializeSettingsPanelL", () => initializeSettingsPanelLayout());

    // =====================================
    // 起動完了
    // =====================================

    console.log("Inochi Studio 起動処理完了");

  } catch (error) {
    editorStarted = false;

    console.error("Inochi Studio 起動エラー:", error);

    console.error(error);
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
