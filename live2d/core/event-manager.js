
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
    resizingPart: false,
    resizeAnchorX: 0,
    resizeAnchorY: 0,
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

    const selectedPart = state.parts.find(
      item => item.id === state.selectedPartId
    );

    let resizeCorner = -1;

    // 選択中パーツの四隅を確認
    if (selectedPart && selectedPart.visible && selectedPart.image) {
      const partX = (selectedPart.x || 0) * zoom + state.panX;
      const partY = (selectedPart.y || 0) * zoom + state.panY;
      const width = (selectedPart.width || selectedPart.image.width) * zoom;
      const height = (selectedPart.height || selectedPart.image.height) * zoom;

      const corners = [
        [partX, partY],
        [partX + width, partY],
        [partX, partY + height],
        [partX + width, partY + height]
      ];

      for (let i = 0; i < corners.length; i++) {
        const [cx, cy] = corners[i];

        if (
          Math.abs(x - cx) <= 18 &&
          Math.abs(y - cy) <= 18
        ) {
          resizeCorner = i;
          break;
        }
      }

      // 四隅のハンドルをつかんだ場合
      if (resizeCorner !== -1 && !selectedPart.locked) {
        interaction.pointerId = event.pointerId;
        interaction.dragging = true;
        interaction.draggingPart = true;
        interaction.resizingPart = true;

        const partWidth = selectedPart.width || selectedPart.image.width;
        const partHeight = selectedPart.height || selectedPart.image.height;

        // ドラッグする角の反対側を固定する
        interaction.resizeAnchorX =
          selectedPart.x + (resizeCorner % 2 === 0 ? partWidth : 0);

        interaction.resizeAnchorY =
          selectedPart.y + (resizeCorner < 2 ? partHeight : 0);

        interaction.resizeCorner = resizeCorner;
        interaction.lastX = event.clientX;
        interaction.lastY = event.clientY;

        canvas.setPointerCapture(event.pointerId);
        return;
      }
    }

    let hitPart = null;

    // 手前にあるパーツから順番に調べる
    for (let i = state.parts.length - 1; i >= 0; i--) {
      const part = state.parts[i];

      if (!part.visible || !part.image) continue;

      const partX = (part.x || 0) * zoom + state.panX;
      const partY = (part.y || 0) * zoom + state.panY;
      const width = (part.width || part.image.width) * zoom;
      const height = (part.height || part.image.height) * zoom;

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
    interaction.resizingPart = false;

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

    if (interaction.resizingPart) {
      const part = state.parts.find(
        item => item.id === state.selectedPartId
      );

      if (!part || part.locked || !part.image) return;

      const rect = canvas.getBoundingClientRect();
      const zoom = state.zoom || 1;

      const pointerX =
        (event.clientX - rect.left - state.panX) / zoom;

      const pointerY =
        (event.clientY - rect.top - state.panY) / zoom;

      const anchorX = interaction.resizeAnchorX;
      const anchorY = interaction.resizeAnchorY;

      part.x = Math.min(pointerX, anchorX);
      part.y = Math.min(pointerY, anchorY);

      part.width = Math.max(10, Math.abs(pointerX - anchorX));
      part.height = Math.max(10, Math.abs(pointerY - anchorY));

    } else if (interaction.draggingPart) {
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
    interaction.resizingPart = false;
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
