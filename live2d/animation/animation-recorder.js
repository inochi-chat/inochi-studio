
import { createTrack } from "./animation-track.js";
import { addKeyframe } from "./keyframe-manager.js";
import { getSelectedAnimation } from "./animation-manager.js";

export function recordParameter(state, parameterId) {
  const animation = getSelectedAnimation(state);

  if (!animation) return null;

  const parameter = state.parameters.find(
    item => item.id === parameterId
  );

  if (!parameter) return null;

  const track = createTrack(
    state,
    animation.id,
    parameter.id
  );

  if (!track) return null;

  const keyframe = addKeyframe(
    state,
    animation.id,
    track.id,
    state.animationManager.currentTime || 0,
    parameter.value
  );

  state.requestTimelineRender?.();

  return keyframe;
}

export function recordAllParameters(state) {
  const animation = getSelectedAnimation(state);

  if (!animation) return [];

  const recorded = [];

  for (const parameter of state.parameters) {
    const keyframe = recordParameter(
      state,
      parameter.id
    );

    if (keyframe) {
      recorded.push(keyframe);
    }
  }

  return recorded;
}

export function recordSelectedParameter(state) {
  const parameterId = state.selectedParameterId;

  if (!parameterId) return null;

  return recordParameter(state, parameterId);
}

export function canRecordParameters(state) {
  const animation = getSelectedAnimation(state);

  return Boolean(
    animation &&
    Array.isArray(state.parameters) &&
    state.parameters.length > 0
  );
}
