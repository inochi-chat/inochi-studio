
import { initializeCanvas } from "../canvas/canvas-manager.js";
import { initializePartManager } from "../parts/part-manager.js";
import { initializeImageManager } from "../assets/image-manager.js";
import { initializeEditorEvents } from "./event-manager.js";
import { initializeGrid } from "../canvas/canvas-grid.js";
import { initializeImageImportUI } from "./image-import-ui.js";
import { initializeEditorToolbar } from "./editor-toolbar.js";
import { initializeSegmentationUI } from "../ai/segmentation-ui.js?v=3";
import { renderCanvas } from "../canvas/canvas-renderer.js";

export function initializeEditor(state) {
  if (state.initialized) return state;

  console.log("Inochi Live2D Editor: Initializing...");

  initializeCanvas(state);
  initializeImageManager(state);
  initializePartManager(state);
  initializeGrid(state);

  state.requestRender = () => {
    renderCanvas(state);
  };

  initializeImageImportUI(state);
  initializeEditorToolbar(state);
  initializeEditorEvents(state);

  // AIパーツ切り抜き機能
  initializeSegmentationUI(state);

  state.initialized = true;

  renderCanvas(state);

  console.log("Inochi Live2D Editor: Ready");

  return state;
}
