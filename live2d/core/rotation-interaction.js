
import { recordHistory } from "./history-manager.js?v=10100";

function getCanvasPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();

  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
}

function getSelectedRotationDeformer(state) {
  return (state.deformers || []).find(
    item =>
      item.id === state.deformerManager?.selectedDeformerId &&
      item.type === "rotation" &&
      item.visible !== false
  ) || null;
}

function getRotationControlPoints(state, deformer) {
  const zoom = state.zoom || 1;

  const center = {
    x: (deformer.x || 0) * zoom + (state.panX || 0),
    y: (deformer.y || 0) * zoom + (state.panY || 0)
  };

  const part = state.parts?.find(
    item => item.id === deformer.partId
  );

  const width =
    part?.width ||
    part?.image?.naturalWidth ||
    part?.image?.width ||
    200;

  const height =
    part?.height ||
    part?.image?.naturalHeight ||
    part?.image?.height ||
    200;

  const radius = Math.max(
    35,
    Math.min(width, height) * zoom * 0.35
  );

  const angle =
    (deformer.rotation || 0) * Math.PI / 180 -
    Math.PI / 2;

  const handle = {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius
  };

  return { center, handle };
}

function clampRotation(deformer, rotation) {
  const min = Number(deformer.minRotation ?? -180);
  const max = Number(deformer.maxRotation ?? 180);

  return Math.max(min, Math.min(max, rotation));
}

export function initializeRotationInteraction(
  state,
  canvas,
  beginHistoryGesture,
  finishHistoryGesture,
  render
) {
  if (!canvas || canvas.rotationInteractionInitialized) {
    return;
  }

  canvas.rotationInteractionInitialized = true;

  let active = null;

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const activeButton = document.querySelector(
      ".tool-button.active"
    );

    const tool =
      activeButton?.dataset.tool ||
      state.activeTool ||
      "select";

    if (tool !== "deform") return;

    const deformer = getSelectedRotationDeformer(state);

    if (!deformer || deformer.locked) return;

    const part = state.parts?.find(
      item => item.id === deformer.partId
    );

    if (!part || !part.visible || part.locked) return;

    const point = getCanvasPoint(event, canvas);
    const controls = getRotationControlPoints(
      state,
      deformer
    );

    const centerDistance = Math.hypot(
      point.x - controls.center.x,
      point.y - controls.center.y
    );

    const handleDistance = Math.hypot(
      point.x - controls.handle.x,
      point.y - controls.handle.y
    );

    let mode = null;

    if (centerDistance <= 17) {
      mode = "center";
    } else if (handleDistance <= 18) {
      mode = "rotation";
    }

    if (!mode) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {}

    beginHistoryGesture();

    const zoom = Math.max(0.0001, state.zoom || 1);

    const worldX =
      (point.x - (state.panX || 0)) / zoom;

    const worldY =
      (point.y - (state.panY || 0)) / zoom;

    active = {
      pointerId: event.pointerId,
      mode,
      deformerId: deformer.id,
      startX: deformer.x || 0,
      startY: deformer.y || 0,
      startRotation: deformer.rotation || 0,
      startAngle: Math.atan2(
        worldY - (deformer.y || 0),
        worldX - (deformer.x || 0)
      )
    };

    state.rotationInteraction = active;

    render();
  }, true);

  canvas.addEventListener("pointermove", event => {
    if (!active || active.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    const deformer = (state.deformers || []).find(
      item => item.id === active.deformerId
    );

    if (!deformer) return;

    const point = getCanvasPoint(event, canvas);
    const zoom = Math.max(0.0001, state.zoom || 1);

    const worldX =
      (point.x - (state.panX || 0)) / zoom;

    const worldY =
      (point.y - (state.panY || 0)) / zoom;

    if (active.mode === "center") {
      deformer.x = worldX;
      deformer.y = worldY;
    } else {
      const currentAngle = Math.atan2(
        worldY - (deformer.y || 0),
        worldX - (deformer.x || 0)
      );

      const difference =
        (currentAngle - active.startAngle) *
        180 / Math.PI;

      deformer.rotation = clampRotation(
        deformer,
        active.startRotation + difference
      );
    }

    if (state.project) {
      state.project.modified = true;
    }

    state.refreshDeformerList?.();
    render();
  }, true);

  function finish(event) {
    if (!active || active.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    active = null;
    state.rotationInteraction = null;

    finishHistoryGesture();

    state.refreshDeformerList?.();
    render();
  }

  canvas.addEventListener("pointerup", finish, true);
  canvas.addEventListener("pointercancel", finish, true);
  canvas.addEventListener("lostpointercapture", finish, true);

  console.log("Rotation interaction: Ready");
}
