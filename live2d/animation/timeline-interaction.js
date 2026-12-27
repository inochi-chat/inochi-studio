// live2d/animation/timeline-interaction.js

import {
  positionToTime,
  setTimelineScroll,
  setTimelineZoom
} from "./timeline-manager.js?v=10100";

import {
  seekAnimation
} from "./animation-playback.js?v=10100";

import {
  findKeyframeAtPosition
} from "./keyframe-interaction.js?v=10100";

export function initializeTimelineInteraction(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  const interaction = {
    draggingPlayhead: false,
    draggingScroll: false,
    pointerId: null,
    lastX: 0,
    pinching: false,
    pointers: new Map(),
    pinchStartDistance: 0,
    pinchStartZoom: 1
  };

  state.timelineInteraction = interaction;
  canvas.style.touchAction = "none";

  function getCanvasX(clientX) {
    return clientX - canvas.getBoundingClientRect().left;
  }

  function getPinchData() {
    const points = [...interaction.pointers.values()];

    if (points.length < 2) return null;

    const a = points[0];
    const b = points[1];

    return {
      distance: Math.hypot(
        b.x - a.x,
        b.y - a.y
      ),
      centerX: getCanvasX((a.x + b.x) / 2)
    };
  }

  function cancelOtherInteractions() {
    interaction.draggingPlayhead = false;
    interaction.draggingScroll = false;
    interaction.pointerId = null;

    if (state.keyframeSelection) {
      state.keyframeSelection.active = false;
      state.keyframeSelection.pointerId = null;
      state.keyframeSelection.moved = false;
    }

    if (state.keyframeInteraction) {
      const keyframe = state.keyframeInteraction;

      if (keyframe.historyStarted && keyframe.moved) {
        keyframe.dragging = false;
        keyframe.selected = null;
        keyframe.pointerId = null;
        keyframe.historyStarted = false;
        keyframe.moved = false;
      }
    }

    state.requestTimelineRender?.();
  }

  function updatePinch() {
    const data = getPinchData();

    if (!data || !interaction.pinchStartDistance) {
      return;
    }

    const scale =
      data.distance / interaction.pinchStartDistance;

    const newZoom = Math.max(
      0.1,
      Math.min(10, interaction.pinchStartZoom * scale)
    );

    const timeline = state.timeline;

    timeline.zoom = newZoom;

    timeline.scrollX = Math.max(
      0,
      interaction.pinchCenterTime *
        timeline.pixelsPerSecond *
        newZoom -
        data.centerX
    );

    state.requestTimelineRender?.();
  }

  // 2本指操作を通常の編集操作より先に検出
  canvas.addEventListener("pointerdown", event => {
    interaction.pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (interaction.pointers.size < 2) return;

    const data = getPinchData();

    if (!data) return;

    interaction.pinching = true;
    interaction.pinchStartDistance = Math.max(
      1,
      data.distance
    );

    interaction.pinchStartZoom = state.timeline.zoom;

    interaction.pinchCenterTime = positionToTime(
      state,
      data.centerX
    );

    cancelOtherInteractions();

    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  canvas.addEventListener("pointermove", event => {
    if (!interaction.pointers.has(event.pointerId)) {
      return;
    }

    interaction.pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (!interaction.pinching) return;

    updatePinch();

    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  function finishPinchPointer(event) {
    interaction.pointers.delete(event.pointerId);

    if (!interaction.pinching) return;

    interaction.pinching = false;
    interaction.pinchStartDistance = 0;

    interaction.draggingPlayhead = false;
    interaction.draggingScroll = false;
    interaction.pointerId = null;

    state.requestTimelineRender?.();

    event.preventDefault();
    event.stopImmediatePropagation();
  }

  canvas.addEventListener("pointerup", finishPinchPointer, true);
  canvas.addEventListener("pointercancel", finishPinchPointer, true);

  canvas.addEventListener("lostpointercapture", event => {
    interaction.pointers.delete(event.pointerId);

    if (interaction.pinching) {
      interaction.pinching = false;
      interaction.pinchStartDistance = 0;
      interaction.draggingPlayhead = false;
      interaction.draggingScroll = false;
      interaction.pointerId = null;
      state.requestTimelineRender?.();
    }
  }, true);

  // 1本指操作
  canvas.addEventListener("pointerdown", event => {
    if (interaction.pinching) return;
    if (interaction.pointerId !== null) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (y <= state.timeline.rulerHeight) {
      interaction.draggingPlayhead = true;
      interaction.pointerId = event.pointerId;

      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {}

      movePlayhead(state, x);
      event.preventDefault();
      return;
    }

    const hit = findKeyframeAtPosition(state, x, y);

    if (hit) return;

    interaction.draggingScroll = true;
    interaction.pointerId = event.pointerId;
    interaction.lastX = event.clientX;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {}

    event.preventDefault();
  });

  canvas.addEventListener("pointermove", event => {
    if (interaction.pinching) return;

    if (interaction.pointerId !== event.pointerId) {
      return;
    }

    if (interaction.draggingPlayhead) {
      const x = getCanvasX(event.clientX);

      movePlayhead(state, x);
      event.preventDefault();
      return;
    }

    if (interaction.draggingScroll) {
      const deltaX = interaction.lastX - event.clientX;

      setTimelineScroll(
        state,
        state.timeline.scrollX + deltaX
      );

      interaction.lastX = event.clientX;

      state.requestTimelineRender?.();
      event.preventDefault();
    }
  });

  function finishInteraction(event) {
    if (
      interaction.pointerId !== null &&
      event.pointerId !== interaction.pointerId
    ) {
      return;
    }

    interaction.draggingPlayhead = false;
    interaction.draggingScroll = false;
    interaction.pointerId = null;

    state.requestTimelineRender?.();
  }

  canvas.addEventListener("pointerup", finishInteraction);
  canvas.addEventListener("pointercancel", finishInteraction);
  canvas.addEventListener("lostpointercapture", finishInteraction);

  console.log("Timeline Interaction: Ready");

  return interaction;
}

function movePlayhead(state, x) {
  let time = positionToTime(state, x);

  if (state.timeline.snapEnabled) {
    const interval = state.timeline.snapInterval;

    if (Number.isFinite(interval) && interval > 0) {
      time = Math.round(time / interval) * interval;
    }
  }

  seekAnimation(state, time);

  state.timeline.currentTime =
    state.animationManager.currentTime;

  state.requestTimelineRender?.();
}
