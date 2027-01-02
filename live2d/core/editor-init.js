import { initializeCanvas } from "../canvas/canvas-manager.js?v=10100";
import { initializePartManager } from "../parts/part-manager.js?v=10100";
import { initializePartList } from "../parts/part-list.js?v=11700";
import { initializePartTransformUI } from "../parts/part-transform-ui.js?v=11000";
import { initializeColorAdjustmentUI } from "../parts/color-adjustment-ui.js?v=10100";
import { initializeImageManager } from "../assets/image-manager.js?v=10100";
import { initializeEditorEvents } from "./event-manager.js?v=11900";
import { initializeGrid } from "../canvas/canvas-grid.js?v=10100";
import { initializeImageImportUI } from "./image-import-ui.js?v=10100";
import { initializeEditorToolbar } from "./editor-toolbar.js?v=10500";
import { initializeSegmentationUI } from "../ai/segmentation-ui.js?v=10100";
import { initializeSeeThroughUI } from "../ai/see-through-ui.js?v=10100";
import { initializeWorkspaceControls } from "./workspace-controls.js?v=10500";
import { renderCanvas } from "../canvas/canvas-renderer.js?v=11700";

import {
  initializePaintManager
} from "../painting/paint-manager.js?v=10100";

import {
  initializePaintUI
} from "../painting/paint-ui.js?v=10100";

import {
  initializePaintSettingsReset
} from "../painting/paint-settings-reset.js?v=10100";

import {
  initializeBrushPresets
} from "../painting/brush-presets.js?v=10100";

import {
  initializePaintLayerEffects
} from "../painting/paint-layer-effects.js?v=10100";

import {
  initializePaintLayers
} from "../painting/paint-layer-manager.js?v=10100";

import {
  initializeMaskManager
} from "../painting/mask-manager.js?v=10100";

import {
  initializeMaskUI
} from "../painting/mask-ui.js?v=10100";

// ボーン Stage 1: 🦴骨ツール（イベント初期化より前にボタンを足す）
import {
  initializeBoneUI
} from "../bones/bone-ui.js?v=11700";

export function initializeEditor(state) {
  if (state.initialized) return state;

  console.log("Inochi Studio Editor: Initializing...");

  // キャンバスとステータス表示
  initializeCanvas(state);
  state.editorStatus = document.getElementById("editorStatus");

  initializeImageManager(state);
  initializePartManager(state);
  initializePartList(state);
  initializeGrid(state);

  state.requestRender = () => {
    renderCanvas(state);
  };

  initializeImageImportUI(state);
  initializeEditorToolbar(state);

  // ペイント機能
  initializePaintUI(state);
  initializePaintManager(state);
  initializePaintSettingsReset(state);
  initializePaintLayers(state);
  initializeBrushPresets(state);
  initializePaintLayerEffects(state);

  // マスク機能
  initializeMaskManager(state);
  initializeMaskUI(state);

  // パーツ変形機能
  initializePartTransformUI(state);

  // 色調補正機能
  initializeColorAdjustmentUI(state);

  // ボーン（ツールボタンのclick結線に乗せるためイベントより前）
  try {
    initializeBoneUI(state);
  } catch (error) {
    console.error("ボーン初期化エラー:", error);
  }

  // エディター操作イベント
  initializeEditorEvents(state);

  // AIパーツ切り抜き
  initializeSegmentationUI(state);

  // See-through AIパーツ分け
  initializeSeeThroughUI();

  // 画面レイアウト切り替え
  initializeWorkspaceControls();

  state.initialized = true;

  renderCanvas(state);

  console.log("Inochi Studio Editor: Ready");

  return state;
}
