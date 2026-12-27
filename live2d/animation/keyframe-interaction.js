
import {
  selectKeyframe,
  moveKeyframe,
  moveSelectedKeyframes,
  clearKeyframeSelection,
  getSelectedKeyframes
} from "./keyframe-editor.js?v=10100";

import {
  positionToTime
} from "./timeline-manager.js?v=10100";

import {
  getTrackById
} from "./animation-track.js?v=10100";

import {
  recordHistory
} from "../core/history-manager.js?v=10100";

function refreshSelectionUI(state) {
  state.refreshInterpolationUI?.();
  state.refreshKeyframeControlsUI?.();
  state.requestTimelineRender?.();
}

export function initializeKeyframeInteraction(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  const interaction = {
    dragging: false,
    selected: null,
    pointerId: null,
    historyStarted: false,
    moved: false,
    multiDragging: false,
    startX: 0,
    lastX: 0,
    pendingDeltaTime: 0,
    deselectOnTap: false
  };

  state.keyframeInteraction = interaction;
  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    if (interaction.dragging) return;
    if (event.button !== 0) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const hit = findKeyframeAtPosition(state, x, y);

    if (!hit) {
      if (y >= state.timeline.rulerHeight) {
        clearKeyframeSelection(state);
        refreshSelectionUI(state);
      }
      return;
    }

    const multiSelect =
      state.keyframeEditor?.multiSelectMode === true;

    if (multiSelect) {
      const selected = getSelectedKeyframes(state);

      const alreadySelected = selected.some(
        item =>
          item.animationId === hit.animationId &&
          item.trackId === hit.trackId &&
          item.keyframeId === hit.keyframeId
      );

      if (!alreadySelected) {
        selectKeyframe(
          state,
          hit.animationId,
          hit.trackId,
          hit.keyframeId,
          true
        );
      }

      interaction.deselectOnTap = alreadySelected;
      interaction.multiDragging = true;
    } else {
      if (!selectKeyframe(
        state,
        hit.animationId,
        hit.trackId,
        hit.keyframeId
      )) {
        return;
      }

      interaction.deselectOnTap = false;
      interaction.multiDragging = false;
    }

    refreshSelectionUI(state);

    interaction.dragging = true;
    interaction.selected = hit;
    interaction.pointerId = event.pointerId;
    interaction.historyStarted = false;
    interaction.moved = false;
    interaction.startX = x;
    interaction.lastX = x;
    interaction.pendingDeltaTime = 0;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // ポインターキャプチャ非対応環境
    }
  });

  canvas.addEventListener("pointermove", event => {
    if (
      !interaction.dragging ||
      !interaction.selected ||
      interaction.pointerId !== event.pointerId
    ) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;

    if (interaction.multiDragging) {
      const totalDistance = Math.abs(
        x - interaction.startX
      );

      if (totalDistance < 3) return;

      const scale =
        state.timeline.pixelsPerSecond *
        state.timeline.zoom;

      if (!Number.isFinite(scale) || scale <= 0) {
        return;
      }

      const pixelDelta = x - interaction.lastX;
      interaction.lastX = x;

      interaction.pendingDeltaTime +=
        pixelDelta / scale;

      let deltaTime = interaction.pendingDeltaTime;

      if (state.timeline.snapEnabled) {
        const interval = state.timeline.snapInterval;

        if (Number.isFinite(interval) && interval > 0) {
          deltaTime =
            Math.round(deltaTime / interval) * interval;
        }
      }

      if (Math.abs(deltaTime) < 0.000001) {
        return;
      }

      if (!interaction.historyStarted) {
        recordHistory(state);
        interaction.historyStarted = true;
      }

      const moved = moveSelectedKeyframes(
        state,
        deltaTime
      );

      if (moved) {
        interaction.moved = true;
        interaction.pendingDeltaTime -= deltaTime;
        state.requestTimelineRender?.();
      } else {
        interaction.pendingDeltaTime = 0;
      }

      return;
    }

    let time = positionToTime(state, x);

    if (state.timeline.snapEnabled) {
      const interval = state.timeline.snapInterval;

      if (Number.isFinite(interval) && interval > 0) {
        time = Math.round(time / interval) * interval;
      }
    }

    const track = getTrackById(
      state,
      interaction.selected.animationId,
      interaction.selected.trackId
    );

    const frame = track?.keyframes.find(
      item => item.id === interaction.selected.keyframeId
    );

    if (!frame) {
      finishDrag();
      return;
    }

    if (Math.abs(frame.time - time) < 0.0001) {
      return;
    }

    if (!interaction.historyStarted) {
      recordHistory(state);
      interaction.historyStarted = true;
    }

    const moved = moveKeyframe(
      state,
      interaction.selected.animationId,
      interaction.selected.trackId,
      interaction.selected.keyframeId,
      time
    );

    if (moved) {
      interaction.moved = true;
      state.requestTimelineRender?.();
    }
  });

  function finishDrag(event) {
    if (!interaction.dragging) return;

    if (
      event?.pointerId !== undefined &&
      interaction.pointerId !== event.pointerId
    ) {
      return;
    }

    if (
      interaction.multiDragging &&
      !interaction.moved &&
      interaction.deselectOnTap
    ) {
      const hit = interaction.selected;

      selectKeyframe(
        state,
        hit.animationId,
        hit.trackId,
        hit.keyframeId,
        true
      );
    }

    if (interaction.historyStarted && interaction.moved) {
      recordHistory(state);

      if (state.project) {
        state.project.modified = true;
      }
    }

    interaction.dragging = false;
    interaction.selected = null;
    interaction.pointerId = null;
    interaction.historyStarted = false;
    interaction.moved = false;
    interaction.multiDragging = false;
    interaction.pendingDeltaTime = 0;
    interaction.deselectOnTap = false;

    refreshSelectionUI(state);
  }

  canvas.addEventListener("pointerup", finishDrag);
  canvas.addEventListener("pointercancel", finishDrag);
  canvas.addEventListener("lostpointercapture", finishDrag);

  console.log("Keyframe Interaction: Ready");

  return interaction;
}

export function findKeyframeAtPosition(state, x, y) {
  const animation = state.animations?.find(
    item =>
      item.id === state.animationManager?.selectedAnimationId
  );

  if (!animation || !state.timeline) return null;

  const timeline = state.timeline;
  const trackHeight = timeline.trackHeight;
  const rulerHeight = timeline.rulerHeight;

  if (
    !Number.isFinite(trackHeight) ||
    trackHeight <= 0 ||
    y < rulerHeight
  ) {
    return null;
  }

  const trackIndex = Math.floor(
    (y - rulerHeight) / trackHeight
  );

  const track = animation.tracks?.[trackIndex];

  if (!track || track.enabled === false) {
    return null;
  }

  const hitRadius = 20;

  let closest = null;
  let closestDistance = Infinity;

  for (const frame of track.keyframes || []) {
    const frameX =
      frame.time *
      timeline.pixelsPerSecond *
      timeline.zoom -
      timeline.scrollX;

    const distance = Math.abs(frameX - x);

    if (
      distance <= hitRadius &&
      distance < closestDistance
    ) {
      closest = frame;
      closestDistance = distance;
    }
  }

  if (!closest) return null;

  return {
    animationId: animation.id,
    trackId: track.id,
    keyframeId: closest.id,
    time: positionToTime(state, x)
  };
}
