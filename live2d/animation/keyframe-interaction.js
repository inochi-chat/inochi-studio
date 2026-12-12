
// live2d/animation/keyframe-interaction.js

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

// キーフレーム操作を初期化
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

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    if (interaction.dragging) return;

    const rect = canvas.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const hit = findKeyframeAtPosition(
      state,
      x,
      y
    );

    if (!hit) {
      if (y >= state.timeline.rulerHeight) {
        clearKeyframeSelection(state);
        state.requestTimelineRender?.();
      }

      return;
    }

    const selected = selectKeyframe(
      state,
      hit.animationId,
      hit.trackId,
      hit.keyframeId,
      event.shiftKey
    );

    if (!selected) return;

    interaction.dragging = true;
    interaction.selected = hit;
    interaction.pointerId = event.pointerId;
    interaction.historyStarted = false;
    interaction.moved = false;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer Capture が利用できない環境では通常操作を続ける
    }

    state.requestTimelineRender?.();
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
      item =>
        item.id === interaction.selected.keyframeId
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
    if (
      interaction.historyStarted &&
      interaction.moved
    ) {
      recordHistory(state);
    }

    interaction.dragging = false;
    interaction.selected = null;
    interaction.pointerId = null;
    interaction.historyStarted = false;
    interaction.moved = false;

    state.requestTimelineRender?.();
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

// クリック位置のキーフレームを探す
export function findKeyframeAtPosition(state, x, y) {
  const animation = state.animations?.find(
    item =>
      item.id ===
      state.animationManager?.selectedAnimationId
  );

  if (!animation) return null;

  const timeline = state.timeline;

  if (!timeline) return null;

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

  // 明示的に無効なトラックだけ操作不可
  if (!track || track.enabled === false) {
    return null;
  }

  const time = positionToTime(state, x);

  const hitRadius = 10;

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
