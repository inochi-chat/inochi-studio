
import {
  getTrackById
} from "./animation-track.js?v=10100";

const INTERPOLATION_TYPES = [
  "linear",
  "hold",
  "bezier",
  "ease-in",
  "ease-out",
  "ease-in-out"
];

function getAnimation(state, animationId) {
  return state.animations?.find(
    item => item.id === animationId
  ) || null;
}

function normalizeValue(state, track, value) {
  if (!Number.isFinite(value)) {
    return null;
  }

  if (track.targetType === "part") {
    return value;
  }

  const parameter = state.parameters?.find(
    item => item.id === track.parameterId
  );

  if (!parameter) return null;

  const min = Number.isFinite(parameter.min)
    ? parameter.min
    : value;

  const max = Number.isFinite(parameter.max)
    ? parameter.max
    : value;

  return Math.max(min, Math.min(max, value));
}

export function addKeyframe(
  state,
  animationId,
  trackId,
  time,
  value
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  const animation = getAnimation(
    state,
    animationId
  );

  if (
    !track ||
    !animation ||
    !Number.isFinite(time)
  ) {
    return null;
  }

  const normalizedValue = normalizeValue(
    state,
    track,
    value
  );

  if (normalizedValue === null) {
    return null;
  }

  const duration = Number.isFinite(animation.duration)
    ? Math.max(0, animation.duration)
    : 0;

  const clampedTime = Math.max(
    0,
    Math.min(duration, time)
  );

  const existing = track.keyframes.find(
    frame =>
      Math.abs(frame.time - clampedTime) < 0.0001
  );

  if (existing) {
    existing.value = normalizedValue;
    return existing;
  }

  const keyframe = {
    id: `keyframe_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 8)}`,
    time: clampedTime,
    value: normalizedValue,
    interpolation: "linear"
  };

  track.keyframes.push(keyframe);

  track.keyframes.sort(
    (a, b) => a.time - b.time
  );

  return keyframe;
}

export function getKeyframeById(
  state,
  animationId,
  trackId,
  keyframeId
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track) return null;

  return track.keyframes.find(
    frame => frame.id === keyframeId
  ) || null;
}

export function getAllKeyframes(
  state,
  animationId,
  trackId
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  return track ? [...track.keyframes] : [];
}

export function removeKeyframe(
  state,
  animationId,
  trackId,
  keyframeId
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track) return false;

  const index = track.keyframes.findIndex(
    frame => frame.id === keyframeId
  );

  if (index === -1) return false;

  track.keyframes.splice(index, 1);

  return true;
}

export function updateKeyframe(
  state,
  animationId,
  trackId,
  keyframeId,
  updates
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track || !updates) return false;

  const keyframe = track.keyframes.find(
    frame => frame.id === keyframeId
  );

  if (!keyframe) return false;

  const animation = getAnimation(
    state,
    animationId
  );

  if (!animation) return false;

  let nextTime = keyframe.time;
  let nextValue = keyframe.value;
  let nextInterpolation = keyframe.interpolation || "linear";

  if (updates.time !== undefined) {
    if (!Number.isFinite(updates.time)) {
      return false;
    }

    nextTime = Math.max(
      0,
      Math.min(animation.duration, updates.time)
    );
  }

  if (updates.value !== undefined) {
    const normalizedValue = normalizeValue(
      state,
      track,
      updates.value
    );

    if (normalizedValue === null) {
      return false;
    }

    nextValue = normalizedValue;
  }

  if (updates.interpolation !== undefined) {
    if (!INTERPOLATION_TYPES.includes(
      updates.interpolation
    )) {
      return false;
    }

    nextInterpolation = updates.interpolation;
  }

  keyframe.time = nextTime;
  keyframe.value = nextValue;
  keyframe.interpolation = nextInterpolation;

  track.keyframes.sort(
    (a, b) => a.time - b.time
  );

  return true;
}

export function findKeyframeAtTime(
  state,
  animationId,
  trackId,
  time,
  tolerance = 0.05
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track || !Number.isFinite(time)) {
    return null;
  }

  return track.keyframes.find(
    frame =>
      Math.abs(frame.time - time) <= tolerance
  ) || null;
}
