
import {
  selectKeyframe,
  moveKeyframe,
  clearKeyframeSelection
} from "./keyframe-editor.js";

import {
  positionToTime
} from "./timeline-manager.js";

import {
  getTrackById
} from "./animation-track.js";

import {
  recordHistory
} from "../core/history-manager.js";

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
    moved: false
  };

  state.keyframeInteraction = interaction;

  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    if (interaction.dragging) return;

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

    if (!selectKeyframe(
      state,
      hit.animationId,
      hit.trackId,
      hit.keyframeId,
      multiSelect
    )) {
      return;
    }

    refreshSelectionUI(state);

    // 複数選択モードでは移動せず、選択だけ行う
    if (multiSelect) return;

    interaction.dragging = true;
    interaction.selected = hit;
    interaction.pointerId = event.pointerId;
    interaction.historyStarted = false;
    interaction.moved = false;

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

  function finishDrag() {
    if (interaction.historyStarted && interaction.moved) {
      recordHistory(state);
      state.project.modified = true;
    }

    interaction.dragging = false;
    interaction.selected = null;
    interaction.pointerId = null;
    interaction.historyStarted = false;
    interaction.moved = false;

    refreshSelectionUI(state);
  }

  canvas.addEventListener("pointerup", event => {
    if (
      interaction.pointerId !== null &&
      interaction.pointerId !== event.pointerId
    ) {
      return;
    }

    finishDrag();
  });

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

  const time = positionToTime(state, x);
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
    time
  };
}
