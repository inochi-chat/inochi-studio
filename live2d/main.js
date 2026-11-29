
import { createEditorState } from "./core/editor-state.js";
import { initializeEditor } from "./core/editor-init.js";
import { renderCanvas } from "./canvas/canvas-renderer.js";

const state = createEditorState();

window.inochiLive2D = state;

function startEditor() {
  initializeEditor(state);

  state.requestRender = () => {
    renderCanvas(state);
  };

  renderCanvas(state);

  console.log("Inochi Live2D Studio 起動完了");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startEditor);
} else {
  startEditor();
}
