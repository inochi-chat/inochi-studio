
import { initializeCanvas } from "../canvas/canvas-manager.js?v=3000";
import { initializePartManager } from "../parts/part-manager.js";
import { initializePartList } from "../parts/part-list.js?v=8000";
import { initializePartTransformUI } from "../parts/part-transform-ui.js?v=6000";
import { initializeColorAdjustmentUI } from "../parts/color-adjustment-ui.js";
import { initializeImageManager } from "../assets/image-manager.js";
import { initializeEditorEvents } from "./event-manager.js?v=6800";
import { initializeGrid } from "../canvas/canvas-grid.js";
import { initializeImageImportUI } from "./image-import-ui.js";
import { initializeEditorToolbar } from "./editor-toolbar.js";
import { initializeSegmentationUI } from "../ai/segmentation-ui.js?v=4";
import { initializeSeeThroughUI } from "../ai/see-through-ui.js";
import { initializeWorkspaceControls } from "./workspace-controls.js?v=2800";
import { renderCanvas } from "../canvas/canvas-renderer.js?v=6800";

import {
  initializePaintManager
} from "../painting/paint-manager.js";

import {
  initializePaintUI
} from "../painting/paint-ui.js";

import {
  initializePaintSettingsReset
} from "../painting/paint-settings-reset.js";

import {
  initializeBrushPresets
} from "../painting/brush-presets.js";

import {
  initializePaintLayerEffects
} from "../painting/paint-layer-effects.js";

import {
  initializePaintLayers
} from "../painting/paint-layer-manager.js";

import {
  initializeMaskManager
} from "../painting/mask-manager.js";

import {
  initializeMaskUI
} from "../painting/mask-ui.js";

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
