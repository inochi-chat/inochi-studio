
import { createEditorState } from "./core/editor-state.js?v=10100";
import { initializeEditor } from "./core/editor-init.js?v=10100";
import { renderCanvas } from "./canvas/canvas-renderer.js?v=10100";

import { initializePhysicsManager } from "./physics/physics-manager.js?v=10100";
import { initializePhysicsUI } from "./physics/physics-ui.js?v=10100";
import { initializePartGroups } from "./parts/part-groups.js?v=10100";

import { initializeDeformerManager } from "./deformers/deformer-manager.js?v=10100";
import { initializeDeformerUI } from "./deformers/deformer-ui.js?v=10100";

import { initializeHistory } from "./core/history-manager.js?v=10100";
import { initializeHistoryControls } from "./core/history-controls.js?v=10100";

import {
  initializePanelResizer,
  initializeTimelineToggle,
  initializePanelReset
} from "./core/panel-controls.js?v=10100";

import { initializeProjectControls } from "./core/project-controls.js?v=10100";

import { initializeParameterControls } from "./parameters/parameter-controls.js?v=10100";
import { renderParameterUI } from "./parameters/parameter-ui.js?v=10100";

import { initializeAutoBlink } from "./animation/auto-blink.js?v=10400";
import { initializeSimpleBlinkSetup } from "./animation/simple-blink-setup.js?v=10100";
import { initializeAnimationControls } from "./animation/animation-controls.js?v=10100";
import { initializeKeyframeEditor } from "./animation/keyframe-editor.js?v=10100";
import { initializeTimelineUI } from "./animation/timeline-ui.js?v=10100";

import { initializeMeshManager } from "./mesh/mesh-manager.js?v=10100";
import { initializeMeshEditor } from "./mesh/mesh-editor.js?v=10100";
import { initializeMeshControls } from "./mesh/mesh-controls.js?v=10100";

import { initializeEditorMenu } from "./ui/editor-menu.js?v=10100";
import { initializeChatLink } from "./core/chat-link.js?v=10400";

import { initializeMobileUsability } from "./ui/mobile-usability.js?v=10100";

import { initializeFeaturePack } from "./ui/feature-pack.js?v=10400";
import { initializeFeaturesAll } from "./ui/features-all.js?v=10400";

import { initializeAiCutout } from "./ai/ai-cutout.js?v=10100";
import { initializeAnimeFaceLandmark } from "./ai/anime-face-landmark.js?v=10300";
import { initializeSheetSlicer } from "./ui/sheet-slicer.js?v=10100";
import { initializeSheetPartsImport } from "./ui/sheet-parts-import.js?v=10100";
import { initializeInpaint } from "./ui/inpaint.js?v=10100";

import { initializeSelectTools } from "./ui/select-tools.js?v=10100";
import { initializePartWand } from "./ui/part-wand.js?v=10100";
import { initializePartExport } from "./ui/part-export.js?v=10100";
import { initializeScaleTool } from "./ui/scale-tool.js?v=10100";

import { initializeMeshPoints } from "./ui/mesh-points.js?v=10100";
import { initializePartSelect } from "./ui/part-select.js?v=10100";
import { initializeSoloLock } from "./ui/solo-lock.js?v=10100";

import { initializeLightExport } from "./ui/light-export.js?v=10100";
import { initializeClippingMask } from "./ui/clipping-mask.js?v=10100";
import { initializeAutoMesh } from "./ui/auto-mesh.js?v=10100";
import { initializeProjectBackup } from "./ui/project-backup.js?v=10100";
import { initializePartSliders } from "./ui/part-sliders.js?v=10100";
import { initializeSliderAnim } from "./ui/slider-anim.js?v=10400";

import { initializeSettingsOrganizer } from "./ui/settings-organizer.js?v=10100";
import { initializeSettingsPanelLayout } from "./ui/settings-panel-layout.js?v=10100";
import { initializeSidePanels } from "./ui/side-panels.js?v=10100";
import { initializeShortLabels } from "./ui/short-labels.js?v=10100";
import { initializeUsabilityPolish } from "./ui/usability-polish.js?v=10100";
import { initializeFeatureDrawerGroups } from "./ui/feature-drawer-groups.js?v=10100";
import { installAppDialog, showAppMessage } from "./ui/app-dialog.js?v=10100";

installAppDialog();

let lastErrorShownAt = 0;

function reportUnhandledError(error) {
  const message = String(error?.message || error || "");

  if (!message || message.includes("ResizeObserver loop")) return;

  const now = Date.now();
  if (now - lastErrorShownAt < 10000) return;

  lastErrorShownAt = now;

  showAppMessage(
    "エラーが起きました。作業は自動保存されていることが多いので、"
    + "おかしければ画面を再読み込みして「続きから作る」を選んでね。\n"
    + `（${message.slice(0, 200)}）`
  );
}

window.addEventListener("error", event => {
  reportUnhandledError(event.error || event.message);
});

window.addEventListener("unhandledrejection", event => {
  reportUnhandledError(event.reason);
});

const state = createEditorState();
window.inochiLive2D = state;

let editorStarted = false;

function startEditor() {
  if (editorStarted) return;
  editorStarted = true;

  const safe = (label, fn) => {
    try {
      fn();
    } catch (error) {
      console.error(`初期化エラー（${label}）:`, error);
    }
  };

  state.safeInit = safe;

  try {
    // モバイル操作・自動保存・復元
    // 古いタブバーは初期化しない
    safe("スマホ操作・自動保存", () =>
      initializeMobileUsability(state)
    );

    // パーツグループ
    safe("パーツグループ", () => initializePartGroups(state));

    // エディター本体
    safe("エディター本体", () => initializeEditor(state));
    state.refreshPartList?.();

    // 履歴管理
    safe("履歴管理", () => initializeHistory(state));
    safe("履歴操作", () => initializeHistoryControls(state));

    // デフォーマ
    safe("デフォーマ管理", () => initializeDeformerManager(state));
    safe("デフォーマUI", () => initializeDeformerUI(state));

    // メッシュ
    safe("メッシュ管理", () => initializeMeshManager(state));
    safe("メッシュ編集", () => initializeMeshEditor(state));
    safe("メッシュ操作", () => initializeMeshControls(state));

    // パネル操作
    safe("パネルサイズ変更", () => initializePanelResizer(state));
    safe("タイムライン切替", () => initializeTimelineToggle(state));
    safe("パネルリセット", () => initializePanelReset());

    // キャンバス空表示制御
    const syncCanvasEmpty = () => {
      const empty = document.getElementById("canvasEmpty");
      if (!empty) return;

      const hasParts = (state.parts || []).length > 0;
      empty.style.display = hasParts ? "none" : "";
      empty.style.pointerEvents = hasParts ? "none" : "";
    };

    state.syncCanvasEmpty = syncCanvasEmpty;

    // 描画処理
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

    // 物理演算
    safe("物理演算管理", () => initializePhysicsManager(state));
    safe("物理演算UI", () => initializePhysicsUI(state));

    // パラメータ
    safe("パラメータ操作", () => initializeParameterControls(state));

    // まばたき
    safe("自動まばたき", () => initializeAutoBlink(state));
    safe("まばたき設定", () => initializeSimpleBlinkSetup(state));

    // アニメーション・タイムライン
    safe("キーフレーム編集", () => initializeKeyframeEditor(state));
    safe("アニメーション操作", () => initializeAnimationControls(state));
    safe("タイムラインUI", () => initializeTimelineUI(state));

    // プロジェクト操作
    safe("プロジェクト操作", () =>
      initializeProjectControls(
        state,
        renderParameterUI,
        initializeHistory
      )
    );

    // エディターメニュー
    safe("エディターメニュー", () => initializeEditorMenu());

    // チャット連携
    safe("チャット連携", () => initializeChatLink(state));

    // 機能パック
    safe("機能パック", () => initializeFeaturePack(state));
    safe("追加機能", () => initializeFeaturesAll(state));

    // AI画像編集
    safe("AI切り抜き", () => initializeAiCutout(state));
    safe("AI顔検出", () => initializeAnimeFaceLandmark(state));
    safe("シート分割", () => initializeSheetSlicer(state));
    safe("シートパーツ読み込み", () =>
      initializeSheetPartsImport(state)
    );
    safe("画像修復", () => initializeInpaint(state));

    // 選択・編集ツール
    safe("選択ツール", () => initializeSelectTools(state));
    safe("タップでパーツ分け", () => initializePartWand(state));
    safe("パーツ選択", () => initializePartSelect(state));
    safe("拡大縮小ツール", () => initializeScaleTool(state));

    // メッシュ補助
    safe("メッシュポイント", () => initializeMeshPoints(state));
    safe("表示・ロック", () => initializeSoloLock(state));

    // 書き出し
    safe("パーツ別書き出し", () => initializePartExport(state));
    safe("軽量書き出し", () => initializeLightExport(state));
    safe("クリッピング", () => initializeClippingMask(state));
    safe("自動メッシュ", () => initializeAutoMesh(state));
    safe("プロジェクト履歴", () => initializeProjectBackup(state));
    safe("パーツスライダー", () => initializePartSliders(state));
    safe("スライダー動き", () => initializeSliderAnim(state));

    // 設定パネル
    safe("設定整理", () => initializeSettingsOrganizer());
    safe("設定パネル配置", () => initializeSettingsPanelLayout());

    // 新しいサイドパネル
    // セクション移動が必要なので最後に初期化
    safe("サイドパネル", () => initializeSidePanels(state));

    safe("短い文言", () => initializeShortLabels());
    safe("操作性", () => initializeUsabilityPolish());
    safe("便利ドロワー整理", () =>
      initializeFeatureDrawerGroups()
    );

    console.log("Inochi Studio 起動処理完了");
  } catch (error) {
    editorStarted = false;
    console.error("Inochi Studio 起動エラー:", error);
  }
}

// 起動タイミング
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startEditor, {
    once: true
  });
} else {
  startEditor();
}
