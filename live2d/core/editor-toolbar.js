
export function initializeEditorToolbar(state) {
  const importButton = document.getElementById("importImageButton");
  const canvasImportButton = document.getElementById("canvasImportButton");
  const controls = document.querySelector(".canvas-controls");

  function openImagePicker() {
    state.openImagePicker?.();
  }

  importButton?.addEventListener("click", openImagePicker);
  canvasImportButton?.addEventListener("click", openImagePicker);

  let resetButton = document.getElementById("resetCameraButton");

  if (!resetButton && controls) {
    resetButton = document.createElement("button");
    resetButton.id = "resetCameraButton";
    resetButton.type = "button";
    resetButton.textContent = "表示リセット";
    controls.appendChild(resetButton);
  }

  resetButton?.addEventListener("click", () => {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.requestRender?.();
  });

  return {
    importButton,
    canvasImportButton,
    resetButton
  };
}
