
import { renderCanvas } from "../canvas/canvas-renderer.js";

export function initializeEditorEvents(state) {
  const canvas = state.canvas;

  if (!canvas) {
    console.warn("Canvasが見つかりません");
    return;
  }

  state.canvasInteraction = {
    pointerId: null,
    dragging: false,
    lastX: 0,
    lastY: 0
  };

  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const interaction = state.canvasInteraction;

    interaction.pointerId = event.pointerId;
    interaction.dragging = true;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", event => {
    const interaction = state.canvasInteraction;

    if (!interaction.dragging) return;
    if (interaction.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - interaction.lastX;
    const deltaY = event.clientY - interaction.lastY;

    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    state.panX = (state.panX || 0) + deltaX;
    state.panY = (state.panY || 0) + deltaY;

    renderCanvas(state);
  });

  function stopDragging(event) {
    const interaction = state.canvasInteraction;

    if (interaction.pointerId !== event.pointerId) return;

    interaction.dragging = false;
    interaction.pointerId = null;
  }

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
  canvas.addEventListener("lostpointercapture", stopDragging);

  state.requestRender = () => {
    renderCanvas(state);
  };

  console.log("Editor events initialized");
}
