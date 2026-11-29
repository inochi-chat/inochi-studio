
import {
  positionToTime,
  setTimelineScroll,
  setTimelineZoom
} from "./timeline-manager.js";

import {
  seekAnimation
} from "./animation-playback.js";

export function initializeTimelineInteraction(state, canvas) {
  if (!canvas) {
    throw new Error("Timeline canvas was not found.");
  }

  const interaction = {
    draggingPlayhead: false,
    draggingScroll: false,
    lastX: 0,
    pointerDown: false
  };

  state.timelineInteraction = interaction;

  canvas.addEventListener("pointerdown", event => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    interaction.pointerDown = true;
    interaction.lastX = event.clientX;

    if (y <= state.timeline.rulerHeight) {
      interaction.draggingPlayhead = true;
      movePlayhead(state, x);
      canvas.setPointerCapture(event.pointerId);
      return;
    }

    if (event.button === 1 || event.shiftKey) {
      interaction.draggingScroll = true;
      canvas.setPointerCapture(event.pointerId);
    }
  });

  canvas.addEventListener("pointermove", event => {
    if (!interaction.pointerDown) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;

    if (interaction.draggingPlayhead) {
      movePlayhead(state, x);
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
    }
  });

  canvas.addEventListener("pointerup", () => {
    interaction.pointerDown = false;
    interaction.draggingPlayhead = false;
    interaction.draggingScroll = false;
  });

  canvas.addEventListener("pointercancel", () => {
    interaction.pointerDown = false;
    interaction.draggingPlayhead = false;
    interaction.draggingScroll = false;
  });

  canvas.addEventListener("wheel", event => {
    event.preventDefault();

    if (event.ctrlKey || event.metaKey) {
      const rect = canvas.getBoundingClientRect();
      const centerX = event.clientX - rect.left;

      const zoomFactor = event.deltaY < 0 ? 1.1 : 0.9;

      setTimelineZoom(
        state,
        state.timeline.zoom * zoomFactor,
        centerX
      );
    } else {
      setTimelineScroll(
        state,
        state.timeline.scrollX + event.deltaY + event.deltaX
      );
    }

    state.requestTimelineRender?.();
  }, { passive: false });

  console.log("Timeline Interaction: Ready");

  return interaction;
}

function movePlayhead(state, x) {
  let time = positionToTime(state, x);

  if (state.timeline.snapEnabled) {
    const interval = state.timeline.snapInterval;

    time = Math.round(time / interval) * interval;
  }

  seekAnimation(state, time);

  state.timeline.currentTime =
    state.animationManager.currentTime;

  state.requestTimelineRender?.();
}
