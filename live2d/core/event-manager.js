
import { renderCanvas } from "../canvas/canvas-renderer.js";
import { selectPart } from "../parts/part-manager.js";

export function initializeEditorEvents(state) {
  const canvas = state.canvas;

  if (!canvas) {
    console.warn("Canvasが見つかりません");
    return;
  }

  state.canvasInteraction = {
    pointerId: null,
    dragging: false,
    draggingPart: false,
    lastX: 0,
    lastY: 0
  };

  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const interaction = state.canvasInteraction;
    const rect = canvas.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const zoom = state.zoom || 1;

    let hitPart = null;

    // 手前にあるパーツから順番に調べる
    for (let i = state.parts.length - 1; i >= 0; i--) {
      const part = state.parts[i];

      if (!part.visible || !part.image) continue;

      const partX = (part.x || 0) * zoom + state.panX;
      const partY = (part.y || 0) * zoom + state.panY;
      const width = part.image.width * zoom;
      const height = part.image.height * zoom;

      if (
        x >= partX &&
        x <= partX + width &&
        y >= partY &&
        y <= partY + height
      ) {
        hitPart = part;
        break;
      }
    }

    interaction.pointerId = event.pointerId;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    if (hitPart) {
      selectPart(state, hitPart.id);
      interaction.draggingPart = true;
      interaction.dragging = !hitPart.locked;

      state.refreshPartList?.();

      if (typeof state.onPartSelected === "function") {
        state.onPartSelected(hitPart);
      }
    } else {
      interaction.draggingPart = false;
      interaction.dragging = true;
    }

    canvas.setPointerCapture(event.pointerId);
    renderCanvas(state);
  });

  canvas.addEventListener("pointermove", event => {
    const interaction = state.canvasInteraction;

    if (interaction.pointerId !== event.pointerId) return;
    if (!interaction.dragging) return;

    const deltaX = event.clientX - interaction.lastX;
    const deltaY = event.clientY - interaction.lastY;

    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    if (interaction.draggingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked) return;

      const zoom = state.zoom || 1;

      part.x = (part.x || 0) + deltaX / zoom;
      part.y = (part.y || 0) + deltaY / zoom;

    } else {
      state.panX = (state.panX || 0) + deltaX;
      state.panY = (state.panY || 0) + deltaY;
    }

    renderCanvas(state);
  });

  function stopDragging(event) {
    const interaction = state.canvasInteraction;

    if (interaction.pointerId !== event.pointerId) return;

    interaction.dragging = false;
    interaction.draggingPart = false;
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
