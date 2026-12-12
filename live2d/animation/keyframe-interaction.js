
import {
  selectKeyframe,
  moveKeyframe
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

export function initializeKeyframeInteraction(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  const interaction = {
    dragging: false,
    selected: null,
    dragOffset: 0,
    historyStarted: false,
    moved: false
  };

  state.keyframeInteraction = interaction;

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const hit = findKeyframeAtPosition(state, x, y);

    if (!hit) return;

    selectKeyframe(
      state,
      hit.animationId,
      hit.trackId,
      hit.keyframeId,
      event.shiftKey
    );

    interaction.dragging = true;
    interaction.selected = hit;
    interaction.dragOffset = 0;
    interaction.historyStarted = false;
    interaction.moved = false;

    canvas.setPointerCapture(event.pointerId);

    state.requestTimelineRender?.();
  });

  canvas.addEventListener("pointermove", event => {
    if (!interaction.dragging || !interaction.selected) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;

    let time = positionToTime(state, x);

    if (state.timeline.snapEnabled) {
      const interval = state.timeline.snapInterval;

      time = Math.round(time / interval) * interval;
    }

    const track = getTrackById(
      state,
      interaction.selected.animationId,
      interaction.selected.trackId
    );

    const frame = track?.keyframes.find(
      item => item.id === interaction.selected.keyframeId
    );

    if (!frame) return;

    if (Math.abs(frame.time - time) < 0.0001) {
      return;
    }

    // 最初に実際に移動するときだけ履歴を保存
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
    }

    interaction.dragging = false;
    interaction.selected = null;
    interaction.historyStarted = false;
    interaction.moved = false;
  }

  canvas.addEventListener("pointerup", finishDrag);
  canvas.addEventListener("pointercancel", finishDrag);

  console.log("Keyframe Interaction: Ready");

  return interaction;
}

export function findKeyframeAtPosition(state, x, y) {
  const animation = state.animations.find(
    item =>
      item.id === state.animationManager.selectedAnimationId
  );

  if (!animation) return null;

  const timeline = state.timeline;

  const trackHeight = timeline.trackHeight;
  const rulerHeight = timeline.rulerHeight;

  if (y < rulerHeight) return null;

  const trackIndex = Math.floor(
    (y - rulerHeight) / trackHeight
  );

  const track = animation.tracks[trackIndex];

  if (!track || !track.enabled) return null;

  const time = positionToTime(state, x);

  const hitRadius = 10;

  let closest = null;
  let closestDistance = Infinity;

  for (const frame of track.keyframes) {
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
