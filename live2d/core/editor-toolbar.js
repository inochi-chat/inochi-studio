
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

  // 全体表示: 見えているパーツ全体が収まる倍率・位置にする
  function fitView() {
    const parts = (state.parts || []).filter(p => p && p.visible !== false);
    const viewW = state.canvasWidth || state.canvas?.clientWidth || 0;
    const viewH = state.canvasHeight || state.canvas?.clientHeight || 0;
    if (!parts.length || !viewW || !viewH) { resetView(); return; }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of parts) {
      const w = Math.abs((p.width || p.image?.naturalWidth || 0) * (p.scaleX ?? 1));
      const h = Math.abs((p.height || p.image?.naturalHeight || 0) * (p.scaleY ?? 1));
      if (!w || !h) continue;
      const x = p.x || 0, y = p.y || 0;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
    }
    if (!Number.isFinite(minX)) { resetView(); return; }
    const pad = 24;
    const zoom = Math.min(8, Math.max(0.05,
      Math.min((viewW - pad * 2) / (maxX - minX),
               (viewH - pad * 2) / (maxY - minY))));
    state.zoom = zoom;
    state.panX = (viewW - (maxX - minX) * zoom) / 2 - minX * zoom;
    state.panY = (viewH - (maxY - minY) * zoom) / 2 - minY * zoom;
    updateZoomLabel();
    state.requestRender?.();
  }
  state.fitCanvasView = fitView;

  // 100%に戻す
  function resetView() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;

    updateZoomLabel();
    state.requestRender?.();
  }

  fitCanvasButton?.addEventListener("click", fitView);

  let resetButton = document.getElementById("resetCameraButton");

  if (!resetButton && controls) {
    resetButton = document.createElement("button");
    resetButton.id = "resetCameraButton";
    resetButton.type = "button";
    resetButton.textContent = "表示リセット";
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
