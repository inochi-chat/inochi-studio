
export function initializeEditorToolbar(state) {
  const importButton = document.getElementById("importImageButton");
  const canvasImportButton = document.getElementById("canvasImportButton");
  const controls = document.querySelector(".canvas-controls");

  const zoomOutButton = document.getElementById("zoomOutButton");
  const zoomInButton = document.getElementById("zoomInButton");
  const zoomValue = document.getElementById("zoomValue");
  const fitCanvasButton = document.getElementById("fitCanvasButton");

  function openImagePicker() {
    state.openImagePicker?.();
  }

  importButton?.addEventListener("click", openImagePicker);
  canvasImportButton?.addEventListener("click", openImagePicker);

  // ズーム率を画面に表示
  function updateZoomLabel() {
    if (zoomValue) {
      zoomValue.textContent = `${Math.round((state.zoom || 1) * 100)}%`;
    }
  }

  // キャンバスの中央を基準に拡大・縮小
  function changeZoom(multiplier) {
    const oldZoom = state.zoom || 1;
    const newZoom = Math.min(8, Math.max(0.1, oldZoom * multiplier));

    if (newZoom === oldZoom) return;

    const centerX = (state.canvasWidth || 0) / 2;
    const centerY = (state.canvasHeight || 0) / 2;

    state.panX = centerX - (centerX - (state.panX || 0)) * (newZoom / oldZoom);
    state.panY = centerY - (centerY - (state.panY || 0)) * (newZoom / oldZoom);

    state.zoom = newZoom;

    updateZoomLabel();
    state.requestRender?.();
  }

  // ＋ボタン
  zoomInButton?.addEventListener("click", () => {
    changeZoom(1.2);
  });

  // －ボタン
  zoomOutButton?.addEventListener("click", () => {
    changeZoom(1 / 1.2);
  });

  // 100%に戻す
  function resetView() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;

    updateZoomLabel();
    state.requestRender?.();
  }

  fitCanvasButton?.addEventListener("click", resetView);

  let resetButton = document.getElementById("resetCameraButton");

  if (!resetButton && controls) {
    resetButton = document.createElement("button");
    resetButton.id = "resetCameraButton";
    resetButton.type = "button";
    resetButton.textContent = "戻す";
    resetButton.title = "表示リセット";
    controls.appendChild(resetButton);
  }

  resetButton?.addEventListener("click", resetView);

  updateZoomLabel();

  return {
    importButton,
    canvasImportButton,
    zoomOutButton,
    zoomInButton,
    fitCanvasButton,
    resetButton
  };
}
