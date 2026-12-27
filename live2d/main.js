
import { createEditorState } from "./core/editor-state.js?v=8900";
import { initializeEditor } from "./core/editor-init.js?v=9400";
import { renderCanvas } from "./canvas/canvas-renderer.js?v=9400";

import { initializePhysicsManager } from "./physics/physics-manager.js?v=5900";
import { initializePhysicsUI } from "./physics/physics-ui.js?v=5900";
import { initializePartGroups } from "./parts/part-groups.js?v=5900";

import { initializeDeformerManager } from "./deformers/deformer-manager.js?v=5900";
import { initializeDeformerUI } from "./deformers/deformer-ui.js?v=5900";

import { initializeHistory } from "./core/history-manager.js?v=9400";
import { initializeHistoryControls } from "./core/history-controls.js?v=5900";

import {
  initializePanelResizer,
  initializeTimelineToggle,
  initializePanelReset
} from "./core/panel-controls.js?v=5900";

import { initializeProjectControls } from "./core/project-controls.js?v=5900";

import { initializeParameterControls } from "./parameters/parameter-controls.js?v=5900";
import { renderParameterUI } from "./parameters/parameter-ui.js?v=5900";

import { initializeAutoBlink } from "./animation/auto-blink.js?v=7600";
import { initializeSimpleBlinkSetup } from "./animation/simple-blink-setup.js?v=5900";
import { initializeAnimationControls } from "./animation/animation-controls.js?v=5900";
import { initializeKeyframeEditor } from "./animation/keyframe-editor.js?v=5900";
import { initializeTimelineUI } from "./animation/timeline-ui.js?v=5900";

import { initializeMeshManager } from "./mesh/mesh-manager.js?v=5900";
import { initializeMeshEditor } from "./mesh/mesh-editor.js?v=5900";
import { initializeMeshControls } from "./mesh/mesh-controls.js?v=5900";

import { initializeEditorMenu } from "./ui/editor-menu.js?v=5900";
import { initializeChatLink } from "./core/chat-link.js?v=9400";

import { initializeMobileUsability } from "./ui/mobile-usability.js?v=7600";
import { initializeTopBar } from "./ui/topbar.js?v=5900";

import { initializeFeaturePack } from "./ui/feature-pack.js?v=9400";
import { initializeFeaturesAll } from "./ui/features-all.js?v=8800";

import { initializeAiCutout } from "./ai/ai-cutout.js?v=5900";
import { initializeSheetSlicer } from "./ui/sheet-slicer.js?v=5900";
import { initializeSheetPartsImport } from "./ui/sheet-parts-import.js?v=5900";
import { initializeInpaint } from "./ui/inpaint.js?v=5900";

import { initializeSelectTools } from "./ui/select-tools.js?v=5900";
import { initializePartWand } from "./ui/part-wand.js?v=5900";
import { initializePartExport } from "./ui/part-export.js?v=9400";
import { initializeScaleTool } from "./ui/scale-tool.js?v=5900";

import { initializeMeshPoints } from "./ui/mesh-points.js?v=5900";
import { initializePartSelect } from "./ui/part-select.js?v=6300";
import { initializeSoloLock } from "./ui/solo-lock.js?v=5900";

import { initializeLightExport } from "./ui/light-export.js?v=9400";
import { initializeClippingMask } from "./ui/clipping-mask.js?v=5900";
import { initializeAutoMesh } from "./ui/auto-mesh.js?v=5900";
import { initializeProjectBackup } from "./ui/project-backup.js?v=5900";
import { initializePartSliders } from "./ui/part-sliders.js?v=5900";
import { initializeSliderAnim } from "./ui/slider-anim.js?v=8800";

import { initializeSettingsOrganizer } from "./ui/settings-organizer.js?v=5900";
import { initializeSettingsPanelLayout } from "./ui/settings-panel-layout.js?v=5900";
import { initializeSidePanels } from "./ui/side-panels.js?v=5900";
import { initializeShortLabels } from "./ui/short-labels.js?v=6000";
import { initializeUsabilityPolish } from "./ui/usability-polish.js?v=5900";
import { initializeFeatureDrawerGroups } from "./ui/feature-drawer-groups.js?v=9500";
import { installAppDialog, showAppMessage } from "./ui/app-dialog.js?v=5900";

// alert をアプリ内ダイアログへ（confirm/prompt は同期戻り値のため標準のまま）
installAppDialog();

// 未処理エラーを黙って落とさず、控えめに知らせる（連発時は間引く）
let lastErrorShownAt = 0;
function reportUnhandledError(error) {
  const message = String(error?.message || error || "");
  // ブラウザ内部の無害な通知は出さない
  if (!message || message.includes("ResizeObserver loop")) return;
  const now = Date.now();
  if (now - lastErrorShownAt < 10000) return;
  lastErrorShownAt = now;
  showAppMessage(
    "エラーが起きました。作業は自動保存されていることが多いので、"
    + "おかしければ画面を再読み込みして「続きから作る」を選んでね。\n"
    + `（${message.slice(0, 200)}）`);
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
    // スマホUI
    safe("スマホUI", () => initializeMobileUsability(state));
    safe("タブバー", () => initializeTopBar(state));

    // パーツグループを先に (一覧の初回描画にグループを出す)
    safe("パーツグループ", () => initializePartGroups(state));
    // エディター本体
    safe("エディター本体", () => initializeEditor(state));
    state.refreshPartList?.();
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
    safe("プロジェクト操作", () => initializeProjectControls(
      state,
      renderParameterUI,
      initializeHistory
    ));

    // エディターメニュー
    safe("エディターメニュー", () => initializeEditorMenu());

    // チャット連携
    safe("チャット連携", () => initializeChatLink(state));

    // 機能パック
    safe("機能パック", () => initializeFeaturePack(state));
    safe("追加機能", () => initializeFeaturesAll(state));

    // AI画像編集
    safe("AI切り抜き", () => initializeAiCutout(state));
    safe("シート分割", () => initializeSheetSlicer(state));
    safe("シートパーツ読み込み", () => initializeSheetPartsImport(state));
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

    // サイドパネル（セクション移動のため最後に初期化する）
    safe("サイドパネル", () => initializeSidePanels(state));
    safe("短い文言", () => initializeShortLabels());
    safe("操作性", () => initializeUsabilityPolish());
    // ✨便利／🌟新機能の小見出し整理 (?v=9500、移動のみ)
    safe("便利ドロワー整理", () => initializeFeatureDrawerGroups());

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
