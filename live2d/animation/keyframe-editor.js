
// live2d/animation/keyframe-editor.js

import {
  getTrackById
} from "./animation-track.js";

import {
  recordHistory
} from "../core/history-manager.js";

import {
  updateKeyframe,
  addKeyframe,
  removeKeyframe
} from "./keyframe-manager.js";

// エディター初期化
export function initializeKeyframeEditor(state) {
  state.keyframeEditor = {
    selectedKeyframes: [],
    dragging: false,
    dragStartTime: 0,
    dragOriginalTimes: [],
    copiedKeyframes: [],
    clipboard: null,
    snapEnabled: true
  };

  console.log("Keyframe Editor: Ready");
}

// キーフレーム選択
export function selectKeyframe(
  state,
  animationId,
  trackId,
  keyframeId,
  additive = false
) {
  const editor = state.keyframeEditor;

  if (!editor) return false;

  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  const frame = track?.keyframes.find(
    item => item.id === keyframeId
  );

  if (!frame) return false;

  const selection = {
    animationId,
    trackId,
    keyframeId
  };

  if (!additive) {
    editor.selectedKeyframes = [selection];
  } else {
    const index = editor.selectedKeyframes.findIndex(
      item =>
        item.animationId === animationId &&
        item.trackId === trackId &&
        item.keyframeId === keyframeId
    );

    if (index >= 0) {
      editor.selectedKeyframes.splice(index, 1);
    } else {
      editor.selectedKeyframes.push(selection);
    }
  }

  return true;
}

// 選択解除
export function clearKeyframeSelection(state) {
  if (!state.keyframeEditor) return;

  state.keyframeEditor.selectedKeyframes = [];
}

// キーフレーム移動
export function moveKeyframe(
  state,
  animationId,
  trackId,
  keyframeId,
  newTime
) {
  if (!Number.isFinite(newTime)) return false;

  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track) return false;

  const frame = track.keyframes.find(
    item => item.id === keyframeId
  );

  if (!frame) return false;

  const animation = state.animations.find(
    item => item.id === animationId
  );

  if (!animation) return false;

  const targetTime = Math.max(
    0,
    Math.min(animation.duration, newTime)
  );

  const collision = track.keyframes.find(
    item =>
      item.id !== keyframeId &&
      Math.abs(item.time - targetTime) < 0.0001
  );

  if (collision) return false;

  return updateKeyframe(
    state,
    animationId,
    trackId,
    keyframeId,
    { time: targetTime }
  );
}

// キーフレーム複製
export function duplicateKeyframe(
  state,
  animationId,
  trackId,
  keyframeId,
  offset = 1 / 30
) {
  const track = getTrackById(
    state,
    animationId,
    trackId
  );

  if (!track) return null;

  const frame = track.keyframes.find(
    item => item.id === keyframeId
  );

  if (!frame) return null;

  const animation = state.animations.find(
    item => item.id === animationId
  );

  if (!animation) return null;

  const newTime = Math.min(
    animation.duration,
    frame.time + Math.max(0, offset)
  );

  const collision = track.keyframes.some(
    item =>
      Math.abs(item.time - newTime) < 0.0001
  );

  if (collision) return null;

  recordHistory(state);

  const duplicated = addKeyframe(
    state,
    animationId,
    trackId,
    newTime,
    frame.value
  );

  if (!duplicated) return null;

  duplicated.interpolation =
    frame.interpolation || "linear";

  recordHistory(state);

  state.requestTimelineRender?.();

  return duplicated;
}

// 選択中のキーフレームをコピー
export function copySelectedKeyframes(state) {
  const editor = state.keyframeEditor;

  if (!editor) return false;

  const copied = [];

  for (const selection of editor.selectedKeyframes) {
    const track = getTrackById(
      state,
      selection.animationId,
      selection.trackId
    );

    const frame = track?.keyframes.find(
      item => item.id === selection.keyframeId
    );

    if (!frame) continue;

    copied.push({
      trackId: selection.trackId,
      time: frame.time,
      value: frame.value,
      interpolation: frame.interpolation
    });
  }

  if (copied.length === 0) return false;

  editor.clipboard = copied;

  return true;
}

// キーフレーム貼り付け
export function pasteKeyframes(
  state,
  animationId,
  targetTime
) {
  const editor = state.keyframeEditor;

  if (
    !editor?.clipboard?.length ||
    !Number.isFinite(targetTime)
  ) {
    return [];
  }

  const animation = state.animations.find(
    item => item.id === animationId
  );

  if (!animation) return [];

  const firstTime = Math.min(
    ...editor.clipboard.map(frame => frame.time)
  );

  // 貼り付け可能なデータだけ先に確認
  const candidates = editor.clipboard.filter(frame => {
    const track = getTrackById(
      state,
      animationId,
      frame.trackId
    );

    if (!track || !Number.isFinite(frame.value)) {
      return false;
    }

    if (
      track.targetType !== "part" &&
      !state.parameters?.some(
        parameter => parameter.id === track.parameterId
      )
    ) {
      return false;
    }

    return true;
  });

  if (candidates.length === 0) return [];

  recordHistory(state);

  const pasted = [];

  for (const frame of candidates) {
    const newTime = Math.max(
      0,
      Math.min(
        animation.duration,
        targetTime + frame.time - firstTime
      )
    );

    const newFrame = addKeyframe(
      state,
      animationId,
      frame.trackId,
      newTime,
      frame.value
    );

    if (!newFrame) continue;

    newFrame.interpolation =
      frame.interpolation || "linear";

    pasted.push(newFrame);
  }

  if (pasted.length > 0) {
    recordHistory(state);
    state.requestTimelineRender?.();
  }

  return pasted;
}

// 選択中のキーフレームを削除
export function deleteSelectedKeyframes(state) {
  const editor = state.keyframeEditor;

  if (!editor) return 0;

  // 実在するキーフレームだけ対象にする
  const targets = editor.selectedKeyframes.filter(
    selection => {
      const track = getTrackById(
        state,
        selection.animationId,
        selection.trackId
      );

      return track?.keyframes.some(
        frame => frame.id === selection.keyframeId
      );
    }
  );

  if (targets.length === 0) {
    clearKeyframeSelection(state);
    return 0;
  }

  recordHistory(state);

  let deleted = 0;

  for (const selection of targets) {
    const success = removeKeyframe(
      state,
      selection.animationId,
      selection.trackId,
      selection.keyframeId
    );

    if (success) deleted++;
  }

  clearKeyframeSelection(state);

  if (deleted > 0) {
    recordHistory(state);
    state.requestTimelineRender?.();
  }

  return deleted;
}

// 選択中のキーフレーム一覧
export function getSelectedKeyframes(state) {
  return state.keyframeEditor
    ? [...state.keyframeEditor.selectedKeyframes]
    : [];
}
