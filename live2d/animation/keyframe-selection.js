
import {
  selectKeyframe,
  clearKeyframeSelection
} from "./keyframe-editor.js";

import {
  timeToPosition
} from "./timeline-manager.js";

export function initializeKeyframeSelection(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  state.keyframeSelection = {
    active: false,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0
  };

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.altKey) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const selection = state.keyframeSelection;

    selection.active = true;
    selection.startX = x;
    selection.startY = y;
    selection.currentX = x;
    selection.currentY = y;

    canvas.setPointerCapture(event.pointerId);

    clearKeyframeSelection(state);
    state.requestTimelineRender?.();
  });

  canvas.addEventListener("pointermove", event => {
    const selection = state.keyframeSelection;

    if (!selection?.active) return;

    const rect = canvas.getBoundingClientRect();

    selection.currentX = event.clientX - rect.left;
    selection.currentY = event.clientY - rect.top;

    state.requestTimelineRender?.();
  });

  canvas.addEventListener("pointerup", () => {
    const selection = state.keyframeSelection;

    if (!selection?.active) return;

    selectKeyframesInRectangle(state);

    selection.active = false;

    state.requestTimelineRender?.();
  });

  canvas.addEventListener("pointercancel", () => {
    if (!state.keyframeSelection) return;

    state.keyframeSelection.active = false;
    state.requestTimelineRender?.();
  });

  console.log("Keyframe Selection: Ready");
}

export function selectKeyframesInRectangle(state) {
  const selection = state.keyframeSelection;

  if (!selection) return [];

  const left = Math.min(
    selection.startX,
    selection.currentX
  );

  const right = Math.max(
    selection.startX,
    selection.currentX
  );

  const top = Math.min(
    selection.startY,
    selection.currentY
  );

  const bottom = Math.max(
    selection.startY,
    selection.currentY
  );

  const animation = state.animations.find(
    item =>
      item.id === state.animationManager.selectedAnimationId
  );

  if (!animation) return [];

  const selected = [];
  const timeline = state.timeline;

  animation.tracks.forEach((track, trackIndex) => {
    if (!track.enabled) return;

    const trackTop =
      timeline.rulerHeight +
      trackIndex * timeline.trackHeight;

    const trackBottom =
      trackTop + timeline.trackHeight;

    if (trackBottom < top || trackTop > bottom) {
      return;
    }

    for (const frame of track.keyframes) {
      const x = timeToPosition(state, frame.time);
      const y = trackTop + timeline.trackHeight / 2;

      if (
        x >= left &&
        x <= right &&
        y >= top &&
        y <= bottom
      ) {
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

  if (!selection?.active) return null;

  return {
    x: Math.min(selection.startX, selection.currentX),
    y: Math.min(selection.startY, selection.currentY),
    width: Math.abs(selection.currentX - selection.startX),
    height: Math.abs(selection.currentY - selection.startY)
  };
}
