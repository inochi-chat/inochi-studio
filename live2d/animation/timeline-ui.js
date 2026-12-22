
import {
  initializeTimeline,
  setTimelineZoom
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
  initializeKeyframeSelection(state, timelineCanvas);
  initializeKeyframeInteraction(state, timelineCanvas);

  initializeTimelineZoomUI(state, timelineCanvas);

  state.requestTimelineRender();

  window.addEventListener("resize", () => {
    state.requestTimelineRender?.();
  });
}

function initializeTimelineZoomUI(state, canvas) {
  const parent = canvas.parentElement;

  if (!parent) return;

  const existing = document.getElementById(
    "timelineZoomControls"
  );

  existing?.remove();

  parent.style.position = "relative";

  const panel = document.createElement("div");
  panel.id = "timelineZoomControls";

  Object.assign(panel.style, {
    position: "absolute",
    top: "6px",
    right: "8px",
    zIndex: "20",
    display: "flex",
    alignItems: "center",
    gap: "5px",
    padding: "5px",
    borderRadius: "7px",
    background: "rgba(25, 28, 40, 0.92)",
    color: "#fff",
    fontSize: "12px"
  });

  const zoomLabel = document.createElement("span");

  Object.assign(zoomLabel.style, {
    minWidth: "42px",
    textAlign: "center",
    fontWeight: "bold"
  });

  function updateLabel() {
    const zoom = state.timeline.zoom;

    zoomLabel.textContent =
      `${Math.round(zoom * 100)}%`;
  }

  function makeButton(label, title, action) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;
    button.title = title;

    Object.assign(button.style, {
      minWidth: "30px",
      minHeight: "30px",
      padding: "4px 8px",
      border: "1px solid #646b85",
      borderRadius: "5px",
      background: "#34394e",
      color: "#fff",
      fontSize: "16px",
      cursor: "pointer",
      touchAction: "manipulation"
    });

    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      action();
    });

    return button;
  }

  function changeZoom(factor) {
    const rect = canvas.getBoundingClientRect();
    const center = rect.width / 2;

    setTimelineZoom(
      state,
      state.timeline.zoom * factor,
      center
    );

    updateLabel();
    state.requestTimelineRender?.();
  }

  const zoomOut = makeButton(
    "－",
    "タイムラインを縮小",
    () => changeZoom(0.8)
  );

  const zoomIn = makeButton(
    "＋",
    "タイムラインを拡大",
    () => changeZoom(1.25)
  );

  const reset = makeButton(
    "100%",
    "標準倍率に戻す",
    () => {
      const rect = canvas.getBoundingClientRect();

      setTimelineZoom(
        state,
        1,
        rect.width / 2
      );

      updateLabel();
      state.requestTimelineRender?.();
    }
  );

  reset.style.fontSize = "11px";

  panel.append(
    zoomOut,
    zoomLabel,
    zoomIn,
    reset
  );

  parent.appendChild(panel);

  updateLabel();

  state.refreshTimelineZoomUI = updateLabel;
}
