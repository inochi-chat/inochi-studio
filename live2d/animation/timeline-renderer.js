
import {
  timeToPosition
} from "./timeline-manager.js?v=10100";

import {
  drawKeyframeSelection,
  drawSelectionRectangle
} from "./keyframe-renderer.js?v=10100";

export function renderTimeline(state, canvas) {
  if (!canvas) return;

  const context = canvas.getContext("2d");

  if (!context) return;

  const timeline = state.timeline;

  const animation = state.animations?.find(
    item =>
      item.id === state.animationManager?.selectedAnimationId
  );

  if (!timeline || !animation) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  const rect = canvas.getBoundingClientRect();
  if (timeline) timeline.viewportWidth = rect.width;
  const width = rect.width;
  const height = rect.height;
  const pixelRatio = window.devicePixelRatio || 1;

  canvas.width = Math.max(1, Math.round(width * pixelRatio));
  canvas.height = Math.max(1, Math.round(height * pixelRatio));

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);

  drawBackground(context, width, height);
  drawRuler(context, state, width);
  drawTracks(context, state, animation, width, height);

  // 選択中のキーフレームを描画
  drawKeyframeSelection(state, context);

  // ドラッグ中の範囲選択を描画
  drawSelectionRectangle(state, context);

  drawPlayhead(context, state, width, height);
}

function drawBackground(context, width, height) {
  context.fillStyle = "#fff7f9";
  context.fillRect(0, 0, width, height);
}

function drawRuler(context, state, width) {
  const timeline = state.timeline;
  const rulerHeight = timeline.rulerHeight;

  context.fillStyle = "#ffe3ec";
  context.fillRect(0, 0, width, rulerHeight);

  context.strokeStyle = "rgba(244,91,140,0.35)";
  context.beginPath();
  context.moveTo(0, rulerHeight);
  context.lineTo(width, rulerHeight);
  context.stroke();

  const pixelsPerSecond =
    timeline.pixelsPerSecond * timeline.zoom;

  const interval = getRulerInterval(pixelsPerSecond);

  const startTime = Math.max(
    0,
    timeline.scrollX / pixelsPerSecond
  );

  const endTime =
    (width + timeline.scrollX) / pixelsPerSecond;

  const firstMark = Math.floor(startTime / interval);

  for (
    let i = firstMark;
    i <= Math.ceil(endTime / interval);
    i++
  ) {
    const time = i * interval;
    const x = timeToPosition(state, time);

    if (x < 0 || x > width) continue;

    context.strokeStyle = "rgba(244,91,140,0.45)";
    context.beginPath();
    context.moveTo(x, rulerHeight - 8);
    context.lineTo(x, rulerHeight);
    context.stroke();

    context.fillStyle = "#7a4a5c";
    context.font = "11px sans-serif";
    context.fillText(`${time.toFixed(2)}s`, x + 3, 13);
  }
}

function getRulerInterval(pixelsPerSecond) {
  const intervals = [
    0.01, 0.02, 0.05,
    0.1, 0.2, 0.5,
    1, 2, 5, 10, 30
  ];

  for (const interval of intervals) {
    if (interval * pixelsPerSecond >= 60) {
      return interval;
    }
  }

  return 60;
}

function drawTracks(context, state, animation, width, height) {
  const timeline = state.timeline;
  const tracks = Array.isArray(animation.tracks)
    ? animation.tracks
    : [];

  const rulerHeight = timeline.rulerHeight;
  const trackHeight = timeline.trackHeight;

  context.save();

  context.beginPath();
  context.rect(0, rulerHeight, width, height - rulerHeight);
  context.clip();

  tracks.forEach((track, index) => {
    const y = rulerHeight + index * trackHeight;
    const disabled = track.enabled === false;

    context.fillStyle =
      index % 2 === 0 ? "#ffffff" : "#fff0f4";

    context.fillRect(0, y, width, trackHeight);

    context.strokeStyle = "rgba(244,91,140,0.16)";
    context.beginPath();
    context.moveTo(0, y + trackHeight);
    context.lineTo(width, y + trackHeight);
    context.stroke();

    const keyframes = Array.isArray(track.keyframes)
      ? track.keyframes
      : [];

    keyframes.forEach(frame => {
      if (!Number.isFinite(frame.time)) return;

      const x = timeToPosition(state, frame.time);

      if (x < -10 || x > width + 10) return;

      drawKeyframe(
        context,
        x,
        y + trackHeight / 2,
        disabled
      );
    });
  });

  context.restore();
}

function drawKeyframe(context, x, y, disabled = false) {
  const size = 6;

  context.save();

  context.translate(x, y);
  context.rotate(Math.PI / 4);

  context.fillStyle = disabled
    ? "rgba(244,91,140,0.3)"
    : "#f45b8c";

  context.fillRect(
    -size / 2,
    -size / 2,
    size,
    size
  );

  context.restore();
}

function drawPlayhead(context, state, width, height) {
  const time = state.animationManager?.currentTime || 0;
  const x = timeToPosition(state, time);

  if (x < 0 || x > width) return;

  context.save();

  context.strokeStyle = "#ff6b8a";
  context.lineWidth = 2;

  context.beginPath();
  context.moveTo(x, 0);
  context.lineTo(x, height);
  context.stroke();

  context.fillStyle = "#ff6b8a";
  context.beginPath();
  context.moveTo(x - 6, 0);
  context.lineTo(x + 6, 0);
  context.lineTo(x, 9);
  context.closePath();
  context.fill();

  context.restore();
}
