
// ========================================
// ツール切り替え管理
// ========================================

export function createToolManager(
  state,
  interaction,
  {
    finishPainting,
    finishMasking,
    finishHistoryGesture,
    render
  }
) {
  // ツール切り替え
  function selectTool(tool) {
    if (!tool) return;

    if (interaction.painting) {
      finishPainting();
    }

    if (interaction.masking) {
      finishMasking();
    }

    finishHistoryGesture();

    state.activeTool = tool;

    document
      .querySelectorAll(".tool-button")
      .forEach(button => {
        button.classList.toggle(
          "active",
          button.dataset.tool === tool
        );
      });

    if (
      tool !== "mesh" &&
      tool !== "deform" &&
      state.meshEditor
    ) {
      state.meshEditor.dragging = false;
    }

    state.refreshPaintUI?.();

    render();
  }

  // ツールボタンのイベント登録
  function initializeToolButtons() {
    document
      .querySelectorAll(".tool-button")
      .forEach(button => {
        button.addEventListener("click", () => {
          const tool = button.dataset.tool;

          if (!tool) return;

          selectTool(tool);
        });
      });
  }

  return {
    selectTool,
    initializeToolButtons
  };
}
