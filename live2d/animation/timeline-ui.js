
import {
  initializeTimeline
} from "./timeline-manager.js";

import {
  renderTimeline
} from "./timeline-renderer.js";

import {
  initializeTimelineInteraction
} from "./timeline-interaction.js";

import {
  initializeKeyframeSelection
} from "./keyframe-selection.js";

import {
  initializeKeyframeInteraction
} from "./keyframe-interaction.js";

export function initializeTimelineUI(state) {
  const timelineCanvas = document.getElementById("timelineCanvas");

  if (!timelineCanvas) {
    console.warn("タイムラインキャンバスが見つかりません");
    return;
  }

  Object.assign(timelineCanvas.style, {
    display: "block",
    width: "100%",
    height: "100%",
    touchAction: "none"
  });

  initializeTimeline(state);

  state.requestTimelineRender = () => {
    renderTimeline(state, timelineCanvas);
  };

  initializeTimelineInteraction(state, timelineCanvas);

  // 空白部分のドラッグによる範囲選択
  initializeKeyframeSelection(state, timelineCanvas);

  // キーフレームの選択・移動
  initializeKeyframeInteraction(state, timelineCanvas);

  state.requestTimelineRender();

  window.addEventListener("resize", () => {
    state.requestTimelineRender?.();
  });
}
