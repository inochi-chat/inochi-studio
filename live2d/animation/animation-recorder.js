
// live2d/animation/animation-recorder.js

import {
  createTrack,
  createPartTrack
} from "./animation-track.js?v=10100";

import {
  addKeyframe
} from "./keyframe-manager.js?v=10100";

import {
  getSelectedAnimation
} from "./animation-manager.js?v=10100";

import {
  recordHistory
} from "../core/history-manager.js?v=10100";

// 現在時刻を取得
function getCurrentTime(state) {
  return Number.isFinite(
    state.animationManager?.currentTime
  )
    ? state.animationManager.currentTime
    : 0;
}

// パラメータを履歴付きで記録
function recordParameterInternal(
  state,
  animation,
  parameter
) {
  const track = createTrack(
    state,
    animation.id,
    parameter.id
  );

  if (!track) return null;

  const time = getCurrentTime(state);

  const existing = track.keyframes.find(
    frame => Math.abs(frame.time - time) < 0.0001
  );

  if (
    existing &&
    existing.value === parameter.value
  ) {
    return null;
  }

  const keyframe = addKeyframe(
    state,
    animation.id,
    track.id,
    time,
    parameter.value
  );

  return keyframe;
}

// 選択パラメータを記録
export function recordParameter(state, parameterId) {
  const animation = getSelectedAnimation(state);

  if (!animation) return null;

  const parameter = state.parameters?.find(
    item => item.id === parameterId
  );

  if (!parameter || !Number.isFinite(parameter.value)) {
    return null;
  }

  recordHistory(state);

  const keyframe = recordParameterInternal(
    state,
    animation,
    parameter
  );

  if (keyframe) {
    recordHistory(state);
    state.requestTimelineRender?.();
  }

  return keyframe;
}

// すべてのパラメータを記録
export function recordAllParameters(state) {
  const animation = getSelectedAnimation(state);

  if (!animation) return [];

  const parameters = (state.parameters || []).filter(
    parameter => Number.isFinite(parameter.value)
  );

  if (parameters.length === 0) return [];

  recordHistory(state);

  const recorded = [];

  for (const parameter of parameters) {
    const keyframe = recordParameterInternal(
      state,
      animation,
      parameter
    );

    if (keyframe) recorded.push(keyframe);
  }

  if (recorded.length > 0) {
    recordHistory(state);
    state.requestTimelineRender?.();
  }

  return recorded;
}

// 選択中のパラメータを記録
export function recordSelectedParameter(state) {
  const parameterId = state.selectedParameterId;

  if (!parameterId) return null;

  return recordParameter(state, parameterId);
}

// パラメータを記録できるか確認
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

  const part = state.parts?.find(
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

  const validProperties = properties.filter(
    property => Number.isFinite(part[property])
  );

  if (validProperties.length === 0) return [];

  const time = getCurrentTime(state);

  recordHistory(state);

  const recorded = [];

  for (const property of validProperties) {
    const track = createPartTrack(
      state,
      animation.id,
      part.id,
      property,
      part.name
    );

    if (!track) continue;

    const keyframe = addKeyframe(
      state,
      animation.id,
      track.id,
      time,
      part[property]
    );

    if (keyframe) {
      recorded.push(keyframe);
    }
  }

  if (recorded.length > 0) {
    recordHistory(state);

    if (state.project) {
      state.project.modified = true;
    }

    state.requestTimelineRender?.();
  }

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
  const animation = getSelectedAnimation(state);

  if (!animation) return [];

  const parts = state.parts || [];

  if (parts.length === 0) return [];

  const validParts = parts.filter(part =>
    [
      "x",
      "y",
      "width",
      "height",
      "rotation",
      "scaleX",
      "scaleY",
      "opacity"
    ].some(property =>
      Number.isFinite(part[property])
    )
  );

  if (validParts.length === 0) return [];

  recordHistory(state);

  const recorded = [];

  for (const part of validParts) {
    const result = recordPartWithoutHistory(
      state,
      animation,
      part
    );

    recorded.push(...result);
  }

  if (recorded.length > 0) {
    recordHistory(state);

    if (state.project) {
      state.project.modified = true;
    }

    state.requestTimelineRender?.();
  }

  return recorded;
}

// 履歴記録なしでパーツを記録する内部処理
function recordPartWithoutHistory(
  state,
  animation,
  part
) {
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

  const time = getCurrentTime(state);
  const recorded = [];

  for (const property of properties) {
    if (!Number.isFinite(part[property])) {
      continue;
    }

    const track = createPartTrack(
      state,
      animation.id,
      part.id,
      property,
      part.name
    );

    if (!track) continue;

    const keyframe = addKeyframe(
      state,
      animation.id,
      track.id,
      time,
      part[property]
    );

    if (keyframe) {
      recorded.push(keyframe);
    }
  }

  return recorded;
}
