
import {
  undo,
  redo
} from "./history-manager.js";

export function initializeHistoryControls(state) {
  const undoButton = document.getElementById("undoButton");
  const redoButton = document.getElementById("redoButton");

  undoButton?.addEventListener("click", () => {
    undo(state);
  });

  redoButton?.addEventListener("click", () => {
    redo(state);
  });
}
