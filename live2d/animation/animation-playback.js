
import { getSelectedAnimation } from "./animation-manager.js?v=10100";
import { calculateTrackValue } from "./animation-interpolation.js?v=10100";
import { setParameterValue } from "../parameters/parameter-manager.js?v=10100";
import { applyParameterBindings } from "../parameters/parameter-binding.js?v=11700";

const PART_PROPERTIES = [
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "scaleX",
  "scaleY",
  "opacity"
];

function refreshPlayback(state) {
  state.requestRender?.();
  state.requestTimelineRender?.();
  state.syncPlayButton?.();
}

// 再生ヘッドが画面外に出たら追いかけてスクロールする
function followPlayhead(state, time) {
  const timeline = state.timeline;
  if (!timeline) return;
  const pps = timeline.pixelsPerSecond * timeline.zoom;
  const width = timeline.viewportWidth || 0;
  if (!width || !pps) return;
  const x = time * pps - timeline.scrollX;
  if (x > width - 40 || x < 0) {
    timeline.scrollX = Math.max(0, time * pps - 40);
  }
}

export function initializePlayback(state) {
  if (state.playbackController?.animationFrameId != null) {
    cancelAnimationFrame(state.playbackController.animationFrameId);
  }

  state.playbackController = {
    playing: false,
    currentTime: 0,
    lastTimestamp: null,
    animationFrameId: null,
    speed: 1
  };

  state.playback = false;

  if (state.animationManager) {
    state.animationManager.playing = false;
    state.animationManager.currentTime = 0;
  }

  state.currentFrame = 0;

  console.log("Animation Playback: Ready");
}

export function playAnimation(state) {
  const controller = state.playbackController;
  const animation = getSelectedAnimation(state);

  if (!controller || !animation) return false;
  if (controller.playing) return true;

  if (
    !Number.isFinite(animation.duration) ||
    animation.duration <= 0
  ) {
    return false;
  }

  if (controller.currentTime >= animation.duration) {
    controller.currentTime = 0;
    applyAnimationAtTime(state, animation, 0);
    updatePlaybackPosition(state, animation, 0);
  }

  controller.playing = true;
  controller.lastTimestamp = null;

  state.playback = true;

  if (state.animationManager) {
    state.animationManager.playing = true;
  }

  refreshPlayback(state);

  controller.animationFrameId = requestAnimationFrame(
    timestamp => playbackLoop(state, timestamp)
  );

  return true;
}

function updatePlaybackPosition(state, animation, time) {
  const controller = state.playbackController;

  controller.currentTime = time;

  if (state.animationManager) {
    state.animationManager.currentTime = time;
  }

  if (state.timeline) {
    state.timeline.currentTime = time;
  }

  state.currentFrame = Math.round(
    time * animation.frameRate
  );
}

function playbackLoop(state, timestamp) {
  const controller = state.playbackController;

  if (!controller || !controller.playing) {
    return;
  }

  const animation = getSelectedAnimation(state);

  if (!animation) {
    pauseAnimation(state);
    return;
  }

  if (controller.lastTimestamp === null) {
    controller.lastTimestamp = timestamp;
  }

  const deltaTime = Math.max(
    0,
    (timestamp - controller.lastTimestamp) / 1000
  );

  controller.lastTimestamp = timestamp;

  controller.currentTime +=
    deltaTime * controller.speed;

  if (controller.currentTime >= animation.duration) {
    if (animation.loop) {
      controller.currentTime %= animation.duration;
    } else {
      controller.currentTime = animation.duration;

      applyAnimationAtTime(
        state,
        animation,
        controller.currentTime
      );

      updatePlaybackPosition(
        state,
        animation,
        controller.currentTime
      );

      pauseAnimation(state);
      refreshPlayback(state);
      return;
    }
  }

  applyAnimationAtTime(
    state,
    animation,
    controller.currentTime
  );

  updatePlaybackPosition(
    state,
    animation,
    controller.currentTime
  );

  followPlayhead(state, controller.currentTime);
  refreshPlayback(state);

  controller.animationFrameId = requestAnimationFrame(
    nextTimestamp => playbackLoop(state, nextTimestamp)
  );
}

export function pauseAnimation(state) {
  const controller = state.playbackController;

  if (!controller) return;

  controller.playing = false;
  controller.lastTimestamp = null;

  if (controller.animationFrameId !== null) {
    cancelAnimationFrame(controller.animationFrameId);
    controller.animationFrameId = null;
  }

  state.playback = false;

  if (state.animationManager) {
    state.animationManager.playing = false;
  }

  refreshPlayback(state);
}

export function stopAnimation(state) {
  pauseAnimation(state);

  const controller = state.playbackController;

  if (!controller) return;

  controller.currentTime = 0;
  controller.lastTimestamp = null;

  if (state.animationManager) {
    state.animationManager.currentTime = 0;
  }

  if (state.timeline) {
    state.timeline.currentTime = 0;
  }

  state.currentFrame = 0;

  const animation = getSelectedAnimation(state);

  if (animation) {
    applyAnimationAtTime(state, animation, 0);
  }

  refreshPlayback(state);
}

export function seekAnimation(state, time) {
  const controller = state.playbackController;
  const animation = getSelectedAnimation(state);

  if (
    !controller ||
    !animation ||
    !Number.isFinite(time)
  ) {
    return false;
  }

  controller.currentTime = Math.max(
    0,
    Math.min(animation.duration, time)
  );

  controller.lastTimestamp = null;

  updatePlaybackPosition(
    state,
    animation,
    controller.currentTime
  );

  applyAnimationAtTime(
    state,
    animation,
    controller.currentTime
  );

  refreshPlayback(state);

  return true;
}

export function setPlaybackSpeed(state, speed) {
  if (
    !state.playbackController ||
    !Number.isFinite(speed) ||
    speed <= 0
  ) {
    return false;
  }

  state.playbackController.speed = Math.max(
    0.1,
    Math.min(4, speed)
  );

  return true;
}

export function applyAnimationAtTime(state, animation, time) {
  if (
    !animation ||
    !Array.isArray(animation.tracks) ||
    !Number.isFinite(time)
  ) {
    return;
  }

  for (const track of animation.tracks) {
    if (track.enabled === false) continue;

    if (track.targetType === "part") {
      if (!PART_PROPERTIES.includes(track.property)) {
        continue;
      }

      const part = state.parts?.find(
        item => item.id === track.partId
      );

      if (!part) continue;

      const value = calculateTrackValue(
        track,
        time,
        part[track.property]
      );

      if (Number.isFinite(value)) {
        part[track.property] = value;
      }

      continue;
    }

    const parameter = state.parameters?.find(
      item => item.id === track.parameterId
    );

    if (!parameter) continue;

    const value = calculateTrackValue(
      track,
      time,
      parameter.defaultValue ?? 0
    );

    if (!Number.isFinite(value)) continue;

    const changed = setParameterValue(
      state,
      parameter.id,
      value
    );

    if (changed) {
      applyParameterBindings(
        state,
        parameter.id
      );
    }
  }
}
