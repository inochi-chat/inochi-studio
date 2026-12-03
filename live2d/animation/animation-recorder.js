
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

    if (keyframe) recorded.push(keyframe);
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

// パーツの現在の状態を記録
export function recordPart(state, partId) {
  const animation = getSelectedAnimation(state);

  if (!animation) return [];

  const part = state.parts.find(
    item => item.id === partId
  );

  if (!part) return [];

  const properties = [
    "x",
    "y",
    "width",
    "height",
    "rotation",
    "scaleX",
    "scaleY",
    "opacity"
  ];

  const time = state.animationManager.currentTime || 0;
  const recorded = [];

  for (const property of properties) {
    let track = animation.tracks.find(
      item =>
        item.targetType === "part" &&
        item.partId === part.id &&
        item.property === property
    );

    if (!track) {
      track = {
        id: `part_track_${Date.now()}_${property}`,
        name: `${part.name} / ${property}`,
        targetType: "part",
        partId: part.id,
        property,
        keyframes: [],
        enabled: true,
        createdAt: Date.now()
      };

      animation.tracks.push(track);
    }

    let keyframe = track.keyframes.find(
      item => Math.abs(item.time - time) < 0.0001
    );

    if (keyframe) {
      keyframe.value = part[property];
    } else {
      keyframe = {
        id: `keyframe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        time,
        value: part[property],
        interpolation: "linear"
      };

      track.keyframes.push(keyframe);
    }

    track.keyframes.sort(
      (a, b) => a.time - b.time
    );

    recorded.push(keyframe);
  }

  state.project.modified = true;
  state.requestTimelineRender?.();

  return recorded;
}

// 選択中のパーツを記録
export function recordSelectedPart(state) {
  const partId =
    state.selectedPartId ||
    state.partManager?.selectedPartId;

  if (!partId) return [];

  return recordPart(state, partId);
}

// すべてのパーツを記録
export function recordAllParts(state) {
  const recorded = [];

  for (const part of state.parts) {
    recorded.push(...recordPart(state, part.id));
  }

  return recorded;
}
