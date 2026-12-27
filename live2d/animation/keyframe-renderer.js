
import {
  getSelectedKeyframes
} from "./keyframe-editor.js?v=10100";

import {
  timeToPosition
} from "./timeline-manager.js?v=10100";

export function drawKeyframeSelection(state, context) {
  if (!context) return;

  const selected = getSelectedKeyframes(state);

  for (const selection of selected) {
    const track = state.animations
      .find(animation => animation.id === selection.animationId)
      ?.tracks.find(item => item.id === selection.trackId);

    if (!track) continue;

    const frame = track.keyframes.find(
      item => item.id === selection.keyframeId
    );

    if (!frame) continue;

    const trackIndex = state.animations
      .find(animation => animation.id === selection.animationId)
      .tracks.indexOf(track);

    const timeline = state.timeline;

    const x = timeToPosition(state, frame.time);

    const y =
      timeline.rulerHeight +
      trackIndex * timeline.trackHeight +
      timeline.trackHeight / 2;

    drawSelectedDiamond(context, x, y);
  }
}

function drawSelectedDiamond(context, x, y) {
  const size = 13;

  context.save();

  context.translate(x, y);
  context.rotate(Math.PI / 4);

  context.fillStyle = "#ffffff";
  context.strokeStyle = "#a78bfa";
  context.lineWidth = 3;

  context.fillRect(
    -size / 2,
    -size / 2,
    size,
    size
  );

  context.strokeRect(
    -size / 2,
    -size / 2,
    size,
    size
  );

  context.restore();
}

export function drawSelectionRectangle(state, context) {
  if (!context) return;

  const selection = state.keyframeSelection;

  if (!selection?.active || !selection.moved) {
    return;
  }

  const left = Math.min(
    selection.startX,
    selection.currentX
  );

  const top = Math.min(
    selection.startY,
    selection.currentY
  );

  const width = Math.abs(
    selection.currentX - selection.startX
  );

  const height = Math.abs(
    selection.currentY - selection.startY
  );

  context.save();

  context.fillStyle = "rgba(167,139,250,0.15)";
  context.strokeStyle = "#a78bfa";
  context.lineWidth = 1;

  context.fillRect(left, top, width, height);
  context.strokeRect(left, top, width, height);

  context.restore();
}
