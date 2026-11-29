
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

    const selection = state.keyframeSelection;

    selection.active = true;
    selection.pointerId = event.pointerId;
    selection.startX = x;
    selection.startY = y;
    selection.currentX = x;
    selection.currentY = y;
    selection.moved = false;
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

  canvas.addEventListener("pointerup", event => {
    const selection = state.keyframeSelection;

    if (
      !selection?.active ||
      selection.pointerId !== event.pointerId
    ) {
      return;
    }

    if (selection.moved) {
      selectKeyframesInRectangle(state);
    } else {
      selectSingleKeyframeAtPosition(
        state,
        selection.currentX,
        selection.currentY
      );
    }

    selection.active = false;
    selection.pointerId = null;

    state.requestTimelineRender?.();
  });

  canvas.addEventListener("pointercancel", () => {
    state.keyframeSelection.active = false;
    state.keyframeSelection.pointerId = null;
    state.requestTimelineRender?.();
  });

  console.log("Keyframe Selection: Ready");
}

export function selectSingleKeyframeAtPosition(state, x, y) {
  const animation = state.animations.find(
    item =>
      item.id === state.animationManager.selectedAnimationId
  );

  if (!animation) return false;

  const timeline = state.timeline;

  const trackIndex = Math.floor(
    (y - timeline.rulerHeight) / timeline.trackHeight
  );

  const track = animation.tracks[trackIndex];

  if (!track || !track.enabled) return false;

  const hitRadius = 14;

  let closest = null;
  let closestDistance = Infinity;

  for (const frame of track.keyframes) {
    const frameX = timeToPosition(state, frame.time);
    const distance = Math.hypot(frameX - x, distanceY(y, trackIndex, timeline));

    if (distance <= hitRadius && distance < closestDistance) {
      closest = frame;
      closestDistance = distance;
    }
  }

  if (!closest) {
    clearKeyframeSelection(state);
    return false;
  }

  selectKeyframe(
    state,
    animation.id,
    track.id,
    closest.id
  );

  return true;
}

function distanceY(y, trackIndex, timeline) {
  const centerY =
    timeline.rulerHeight +
    trackIndex * timeline.trackHeight +
    timeline.trackHeight / 2;

  return y - centerY;
}

export function selectKeyframesInRectangle(state) {
  const selection = state.keyframeSelection;

  if (!selection) return [];

  const left = Math.min(selection.startX, selection.currentX);
  const right = Math.max(selection.startX, selection.currentX);
  const top = Math.min(selection.startY, selection.currentY);
  const bottom = Math.max(selection.startY, selection.currentY);

  const animation = state.animations.find(
    item =>
      item.id === state.animationManager.selectedAnimationId
  );

  if (!animation) return [];

  clearKeyframeSelection(state);

  const selected = [];
  const timeline = state.timeline;

  animation.tracks.forEach((track, index) => {
    if (!track.enabled) return;

    const trackTop =
      timeline.rulerHeight +
      index * timeline.trackHeight;

    const trackBottom = trackTop + timeline.trackHeight;

    if (trackBottom < top || trackTop > bottom) return;

    for (const frame of track.keyframes) {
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
