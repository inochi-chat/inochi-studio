
// live2d/animation/timeline-interaction.js

import {
  positionToTime,
  setTimelineScroll
} from "./timeline-manager.js";

import {
  seekAnimation
} from "./animation-playback.js";

import {
  findKeyframeAtPosition
} from "./keyframe-interaction.js";

// スマホ向けタイムライン操作
export function initializeTimelineInteraction(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  const interaction = {
    draggingPlayhead: false,
    draggingScroll: false,
    pointerId: null,
    lastX: 0
  };

  state.timelineInteraction = interaction;

  // ブラウザのスクロール操作と編集操作の競合を防ぐ
  canvas.style.touchAction = "none";

  canvas.addEventListener("pointerdown", event => {
    if (interaction.pointerId !== null) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // 上部の目盛りは再生位置の移動
    if (y <= state.timeline.rulerHeight) {
      interaction.draggingPlayhead = true;
      interaction.pointerId = event.pointerId;

      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer Capture 非対応時も操作を続ける
      }

      movePlayhead(state, x);
      event.preventDefault();
      return;
    }

    // キーフレーム上ならスクロールせず、
    // キーフレーム側の操作に任せる
    const hit = findKeyframeAtPosition(state, x, y);

    if (hit) return;

    // 空白部分は横スクロール
    interaction.draggingScroll = true;
    interaction.pointerId = event.pointerId;
    interaction.lastX = event.clientX;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer Capture 非対応時も操作を続ける
    }

    event.preventDefault();
  });

  canvas.addEventListener("pointermove", event => {
    if (interaction.pointerId !== event.pointerId) {
      return;
    }

    if (interaction.draggingPlayhead) {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;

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

  console.log("Mobile Timeline Interaction: Ready");

  return interaction;
}

// 再生位置を移動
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
