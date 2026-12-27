
import {
  selectKeyframe,
  clearKeyframeSelection
} from "./keyframe-editor.js?v=10100";

import {
  timeToPosition
} from "./timeline-manager.js?v=10100";

import {
  findKeyframeAtPosition
} from "./keyframe-interaction.js?v=10100";

export function initializeKeyframeSelection(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  state.keyframeSelection = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
    moved: false
  };

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (y < state.timeline.rulerHeight) return;

    // キーフレーム上では通常の移動操作を優先する
    if (findKeyframeAtPosition(state, x, y)) return;

    const selection = state.keyframeSelection;

    selection.active = true;
    selection.pointerId = event.pointerId;
    selection.startX = x;
    selection.startY = y;
    selection.currentX = x;
    selection.currentY = y;
    selection.moved = false;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 非対応環境では通常操作を続ける
    }
  });

  canvas.addEventListener("pointermove", event => {
    const selection = state.keyframeSelection;

    if (
      !selection?.active ||
      selection.pointerId !== event.pointerId
    ) {
      return;
    }

    const rect = canvas.getBoundingClientRect();

    selection.currentX = event.clientX - rect.left;
    selection.currentY = event.clientY - rect.top;

    const distance = Math.hypot(
      selection.currentX - selection.startX,
      selection.currentY - selection.startY
    );

    if (distance > 8) {
      selection.moved = true;
    }

    if (selection.moved) {
      state.requestTimelineRender?.();
    }
  });

  function finishSelection(event) {
    const selection = state.keyframeSelection;

    if (
      !selection?.active ||
      (
        event?.pointerId !== undefined &&
        selection.pointerId !== event.pointerId
      )
    ) {
      return;
    }

    if (selection.moved) {
      selectKeyframesInRectangle(state);
    }

    selection.active = false;
    selection.pointerId = null;
    selection.moved = false;

    state.refreshInterpolationUI?.();
    state.refreshKeyframeControlsUI?.();
    state.requestTimelineRender?.();
  }

  canvas.addEventListener("pointerup", finishSelection);
  canvas.addEventListener("pointercancel", finishSelection);
  canvas.addEventListener("lostpointercapture", finishSelection);

  console.log("Keyframe Selection: Ready");
}

export function selectKeyframeAtPosition(state, x, y) {
  const animation = state.animations?.find(
    item =>
      item.id === state.animationManager?.selectedAnimationId
  );

  if (!animation || !state.timeline) return false;

  const timeline = state.timeline;

  const trackIndex = Math.floor(
    (y - timeline.rulerHeight) / timeline.trackHeight
  );

  const track = animation.tracks?.[trackIndex];

  if (!track || track.enabled === false) return false;

  const hitRadius = 14;

  let closest = null;
  let closestDistance = Infinity;

  for (const frame of track.keyframes || []) {
    const frameX = timeToPosition(state, frame.time);

    const centerY =
      timeline.rulerHeight +
      trackIndex * timeline.trackHeight +
      timeline.trackHeight / 2;

    const distance = Math.hypot(
      frameX - x,
      centerY - y
    );

    if (
      distance <= hitRadius &&
      distance < closestDistance
    ) {
      closest = frame;
      closestDistance = distance;
    }
  }

  if (!closest) {
    clearKeyframeSelection(state);
    return false;
  }

  return selectKeyframe(
    state,
    animation.id,
    track.id,
    closest.id
  );
}

export function selectKeyframesInRectangle(state) {
  const selection = state.keyframeSelection;

  if (!selection) return [];

  const left = Math.min(selection.startX, selection.currentX);
  const right = Math.max(selection.startX, selection.currentX);
  const top = Math.min(selection.startY, selection.currentY);
  const bottom = Math.max(selection.startY, selection.currentY);

  const animation = state.animations?.find(
    item =>
      item.id === state.animationManager?.selectedAnimationId
  );

  if (!animation || !state.timeline) return [];

  clearKeyframeSelection(state);

  const selected = [];
  const timeline = state.timeline;

  animation.tracks.forEach((track, index) => {
    if (track.enabled === false) return;

    const trackTop =
      timeline.rulerHeight +
      index * timeline.trackHeight;

    const trackBottom = trackTop + timeline.trackHeight;

    if (trackBottom < top || trackTop > bottom) return;

    for (const frame of track.keyframes || []) {
      const x = timeToPosition(state, frame.time);

      if (x >= left && x <= right) {
        selectKeyframe(
          state,
          animation.id,
          track.id,
          frame.id,
          true
        );

        selected.push(frame.id);
      }
    }
  });

  return selected;
}

export function getSelectionRectangle(state) {
  const selection = state.keyframeSelection;

  if (!selection?.active || !selection.moved) {
    return null;
  }

  return {
    x: Math.min(selection.startX, selection.currentX),
    y: Math.min(selection.startY, selection.currentY),
    width: Math.abs(selection.currentX - selection.startX),
    height: Math.abs(selection.currentY - selection.startY)
  };
}
