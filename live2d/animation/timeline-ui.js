
import {
  initializeTimeline,
  setTimelineZoom,
  setTimelineSnap,
  setSnapInterval
} from "./timeline-manager.js?v=10100";

import {
  renderTimeline
} from "./timeline-renderer.js?v=10100";

import {
  initializeTimelineInteraction
} from "./timeline-interaction.js?v=10100";

import {
  initializeKeyframeSelection
} from "./keyframe-selection.js?v=10100";

import {
  initializeKeyframeInteraction
} from "./keyframe-interaction.js?v=10100";

export function initializeTimelineUI(state) {
  if (state.timelineUIInitialized) return;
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

  state.timelineUIInitialized = true;
  initializeTimeline(state);

  // 連続呼び出しは1フレームにまとめる（ドラッグ中の再描画負荷を抑える）
  let timelineRenderQueued = false;
  state.requestTimelineRender = () => {
    if (timelineRenderQueued) return;
    timelineRenderQueued = true;
    requestAnimationFrame(() => {
      timelineRenderQueued = false;
      renderTimeline(state, timelineCanvas);
    });
  };

  initializeTimelineInteraction(state, timelineCanvas);
  initializeKeyframeSelection(state, timelineCanvas);
  initializeKeyframeInteraction(state, timelineCanvas);

  initializeTimelineZoomUI(state, timelineCanvas);
  initializeTimelineSnapUI(state, timelineCanvas);

  state.requestTimelineRender();

  window.addEventListener("resize", () => {
    state.requestTimelineRender?.();
  });
}

function createTimelineButton(label, title, action) {
  const button = document.createElement("button");

  button.type = "button";
  button.textContent = label;
  button.title = title;

  Object.assign(button.style, {
    minWidth: "30px",
    minHeight: "30px",
    padding: "4px 8px",
    border: "1px solid #f3cdd8",
    borderRadius: "5px",
    background: "#fff",
    color: "#3a2b32",
    fontSize: "13px",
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

function createTimelinePanel(id, canvas, top) {
  const parent = canvas.parentElement;

  if (!parent) return null;

  document.getElementById(id)?.remove();

  parent.style.position = "relative";

  const panel = document.createElement("div");
  panel.id = id;

  Object.assign(panel.style, {
    position: "absolute",
    bottom: top,
    right: "8px",
    zIndex: "20",
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "5px",
    padding: "5px",
    borderRadius: "7px",
    background: "rgba(255,255,255,0.96)",
    color: "#3a2b32",
    fontSize: "12px"
  });

  parent.appendChild(panel);

  return panel;
}

function initializeTimelineZoomUI(state, canvas) {
  const panel = createTimelinePanel(
    "timelineZoomControls",
    canvas,
    "46px"
  );

  if (!panel) return;

  const zoomLabel = document.createElement("span");

  Object.assign(zoomLabel.style, {
    minWidth: "42px",
    textAlign: "center",
    fontWeight: "bold"
  });

  function updateLabel() {
    zoomLabel.textContent =
      `${Math.round(state.timeline.zoom * 100)}%`;
  }

  function changeZoom(factor) {
    const rect = canvas.getBoundingClientRect();

    setTimelineZoom(
      state,
      state.timeline.zoom * factor,
      rect.width / 2
    );

    updateLabel();
    state.requestTimelineRender?.();
  }

  const zoomOut = createTimelineButton(
    "－",
    "タイムラインを縮小",
    () => changeZoom(0.8)
  );

  const zoomIn = createTimelineButton(
    "＋",
    "タイムラインを拡大",
    () => changeZoom(1.25)
  );

  const reset = createTimelineButton(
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

  panel.append(zoomOut, zoomLabel, zoomIn, reset);

  updateLabel();

  state.refreshTimelineZoomUI = updateLabel;
}

function initializeTimelineSnapUI(state, canvas) {
  const panel = createTimelinePanel(
    "timelineSnapControls",
    canvas,
    "6px"
  );

  if (!panel) return;

  const snapButton = createTimelineButton(
    "",
    "スナップの ON / OFF",
    () => {
      setTimelineSnap(
        state,
        !state.timeline.snapEnabled
      );

      updateSnapUI();
    }
  );

  const intervalSelect = document.createElement("select");

  const intervals = [
    { label: "1/60秒", value: 1 / 60 },
    { label: "1/30秒", value: 1 / 30 },
    { label: "1/15秒", value: 1 / 15 },
    { label: "1/10秒", value: 1 / 10 },
    { label: "0.1秒", value: 0.1 },
    { label: "0.5秒", value: 0.5 },
    { label: "1秒", value: 1 }
  ];

  intervals.forEach(item => {
    const option = document.createElement("option");

    option.value = String(item.value);
    option.textContent = item.label;

    intervalSelect.appendChild(option);
  });

  intervalSelect.value = String(
    state.timeline.snapInterval
  );

  Object.assign(intervalSelect.style, {
    minHeight: "30px",
    maxWidth: "100px",
    padding: "4px",
    border: "1px solid #f3cdd8",
    borderRadius: "5px",
    background: "#fff",
    color: "#3a2b32",
    fontSize: "12px"
  });

  intervalSelect.addEventListener("change", () => {
    setSnapInterval(
      state,
      Number(intervalSelect.value)
    );
  });

  function updateSnapUI() {
    const enabled = state.timeline.snapEnabled;

    snapButton.textContent = enabled
      ? "吸着 ON"
      : "吸着 OFF";

    snapButton.style.background = enabled
      ? "#ffd3e0"
      : "#fff";

    intervalSelect.disabled = !enabled;
    intervalSelect.style.opacity = enabled
      ? "1"
      : "0.45";
  }

  panel.append(snapButton, intervalSelect);

  updateSnapUI();

  state.refreshTimelineSnapUI = updateSnapUI;
}
