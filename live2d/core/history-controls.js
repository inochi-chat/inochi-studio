
import {
  undo,
  redo
} from "./history-manager.js?v=11700";

// ========================================
// 編集履歴ボタン・キーボードショートカット
// ========================================

export function initializeHistoryControls(state) {
  const undoButton = document.getElementById("undoButton");
  const redoButton = document.getElementById("redoButton");

  undoButton?.addEventListener("click", () => {
    undo(state);
  });

  redoButton?.addEventListener("click", () => {
    redo(state);
  });

  // ツール切り替え
  const toolShortcuts = {
    v: "select",
    w: "move",
    m: "mesh",
    d: "deform",
    r: "rotate",
    s: "scale",
    b: "brush",
    g: "fill",
    i: "eyedropper"
  };

  function isTextEditing(target) {
    if (!target) return false;

    const tagName = target.tagName?.toLowerCase();

    return (
      tagName === "input" ||
      tagName === "textarea" ||
      tagName === "select" ||
      target.isContentEditable === true
    );
  }

  function handleShortcut(event) {
    if (event.defaultPrevented) return;

    // 入力欄の操作を優先する
    if (isTextEditing(event.target)) return;

    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;

    // ------------------------------------
    // 元に戻す
    // Ctrl + Z / Command + Z
    // ------------------------------------

    if (modifier && key === "z" && !event.shiftKey) {
      event.preventDefault();

      if (!event.repeat) {
        undo(state);
      }

      return;
    }

    // ------------------------------------
    // やり直す
    // Ctrl + Y
    // Ctrl + Shift + Z
    // ------------------------------------

    if (
      modifier &&
      (
        key === "y" ||
        (key === "z" && event.shiftKey)
      )
    ) {
      event.preventDefault();

      if (!event.repeat) {
        redo(state);
      }

      return;
    }

    // ------------------------------------
    // 保存
    // Ctrl + S / Command + S
    // ------------------------------------

    if (modifier && key === "s") {
      event.preventDefault();

      if (!event.repeat) {
        document.getElementById("saveButton")?.click();
      }

      return;
    }

    // ------------------------------------
    // ツール切り替え
    // ------------------------------------

    if (modifier || event.altKey || event.shiftKey) {
      return;
    }

    const tool = toolShortcuts[key];

    if (!tool) return;

    const button = document.querySelector(
      `.tool-button[data-tool="${tool}"]`
    );

    if (!button || button.disabled) return;

    event.preventDefault();
    button.click();
  }

  // 二重登録を防ぐ
  if (state.keyboardShortcutHandler) {
    document.removeEventListener(
      "keydown",
      state.keyboardShortcutHandler
    );
  }

  state.keyboardShortcutHandler = handleShortcut;

  document.addEventListener(
    "keydown",
    state.keyboardShortcutHandler
  );

  console.log("Keyboard shortcuts initialized");
}
