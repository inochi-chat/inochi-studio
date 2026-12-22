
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

export function initializeKeyframeEditor(state) {
  state.keyframeEditor = {
    selectedKeyframes: [],
    dragging: false,
    dragStartTime: 0,
    dragOriginalTimes: [],
    copiedKeyframes: [],
    clipboard: null,
    snapEnabled: true,
    multiSelectMode: false
  };

  console.log("Keyframe Editor: Ready");
}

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

export function clearKeyframeSelection(state) {
  if (!state.keyframeEditor) return;

  state.keyframeEditor.selectedKeyframes = [];
}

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

// 選択中のキーフレームをまとめて移動
export function moveSelectedKeyframes(
  state,
  deltaTime
) {
  const editor = state.keyframeEditor;

  if (
    !editor ||
    !Array.isArray(editor.selectedKeyframes) ||
    editor.selectedKeyframes.length === 0 ||
    !Number.isFinite(deltaTime)
  ) {
    return false;
  }

  const selected = editor.selectedKeyframes;
  const groups = new Map();

  for (const selection of selected) {
    const animation = state.animations?.find(
      item => item.id === selection.animationId
    );

    const track = getTrackById(
      state,
      selection.animationId,
      selection.trackId
    );

    const frame = track?.keyframes.find(
      item => item.id === selection.keyframeId
    );

    if (!animation || !track || !frame) {
      return false;
    }

    const key = `${selection.animationId}:${selection.trackId}`;

    if (!groups.has(key)) {
      groups.set(key, {
        animation,
        track,
        frames: []
      });
    }

    groups.get(key).frames.push(frame);
  }

  // 全選択キーフレームに共通の移動量を適用
  let actualDelta = deltaTime;

  for (const group of groups.values()) {
    for (const frame of group.frames) {
      actualDelta = Math.max(
        actualDelta,
        -frame.time
      );

      actualDelta = Math.min(
        actualDelta,
        group.animation.duration - frame.time
      );
    }
  }

  if (Math.abs(actualDelta) < 0.000001) {
    return false;
  }

  // 移動先の衝突を事前確認
  for (const group of groups.values()) {
    const selectedIds = new Set(
      group.frames.map(frame => frame.id)
    );

    for (const frame of group.frames) {
      const targetTime = frame.time + actualDelta;

      const collision = group.track.keyframes.find(
        other =>
          !selectedIds.has(other.id) &&
          Math.abs(other.time - targetTime) < 0.0001
      );

      if (collision) {
        return false;
      }
    }
  }

  // 全件の確認が終わってから一括移動
  for (const group of groups.values()) {
    for (const frame of group.frames) {
      frame.time += actualDelta;
    }

    group.track.keyframes.sort(
      (a, b) => a.time - b.time
    );
  }

  state.project.modified = true;
  state.requestTimelineRender?.();

  return true;
}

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

export function deleteSelectedKeyframes(state) {
  const editor = state.keyframeEditor;

  if (!editor) return 0;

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

export function getSelectedKeyframes(state) {
  return state.keyframeEditor
    ? [...state.keyframeEditor.selectedKeyframes]
    : [];
}
