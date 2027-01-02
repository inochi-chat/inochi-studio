
import {
  getTrackById
} from "./animation-track.js?v=10100";

import {
  recordHistory
} from "../core/history-manager.js?v=11700";

import {
  updateKeyframe,
  addKeyframe,
  removeKeyframe
} from "./keyframe-manager.js?v=10100";

// 時刻の重複を判定
function hasTimeCollision(track, time, ignoredIds = []) {
  const ignored = new Set(ignoredIds);

  return track.keyframes.some(frame =>
    !ignored.has(frame.id) &&
    Math.abs(frame.time - time) < 0.0001
  );
}

// 画面更新
function refreshEditorUI(state) {
  state.requestTimelineRender?.();
  state.refreshTrackUI?.();
  state.refreshInterpolationUI?.();
  state.refreshKeyframeControlsUI?.();
}

// エディター初期化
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

  state.refreshInterpolationUI?.();
  state.refreshKeyframeControlsUI?.();
}

// 単一キーフレーム移動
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

  if (
    hasTimeCollision(
      track,
      targetTime,
      [keyframeId]
    )
  ) {
    return false;
  }

  const success = updateKeyframe(
    state,
    animationId,
    trackId,
    keyframeId,
    { time: targetTime }
  );

  if (success) {
    state.project && (state.project.modified = true);
  }

  return success;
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

  const groups = new Map();

  for (const selection of editor.selectedKeyframes) {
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

    const key =
      `${selection.animationId}:${selection.trackId}`;

    if (!groups.has(key)) {
      groups.set(key, {
        animation,
        track,
        frames: []
      });
    }

    groups.get(key).frames.push(frame);
  }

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

  for (const group of groups.values()) {
    const selectedIds = new Set(
      group.frames.map(frame => frame.id)
    );

    for (const frame of group.frames) {
      const targetTime = frame.time + actualDelta;

      if (
        hasTimeCollision(
          group.track,
          targetTime,
          [...selectedIds]
        )
      ) {
        return false;
      }
    }
  }

  for (const group of groups.values()) {
    for (const frame of group.frames) {
      frame.time += actualDelta;
    }

    group.track.keyframes.sort(
      (a, b) => a.time - b.time
    );
  }

  if (state.project) {
    state.project.modified = true;
  }

  state.requestTimelineRender?.();

  return true;
}

// 選択中のキーフレームをまとめて複製
export function duplicateSelectedKeyframes(
  state,
  offset = 1 / 30
) {
  const editor = state.keyframeEditor;

  if (
    !editor ||
    !editor.selectedKeyframes?.length ||
    !Number.isFinite(offset) ||
    offset <= 0
  ) {
    return [];
  }

  const targets = [];
  const reserved = new Map();

  for (const selection of editor.selectedKeyframes) {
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

    if (!animation || !track || !frame) continue;

    const newTime = Math.min(
      animation.duration,
      frame.time + offset
    );

    const trackKey =
      `${selection.animationId}:${selection.trackId}`;

    const reservedTimes = reserved.get(trackKey) || [];

    const collision =
      hasTimeCollision(track, newTime) ||
      reservedTimes.some(
        time => Math.abs(time - newTime) < 0.0001
      );

    if (collision) continue;

    reservedTimes.push(newTime);
    reserved.set(trackKey, reservedTimes);

    targets.push({
      animationId: selection.animationId,
      trackId: selection.trackId,
      source: frame,
      time: newTime
    });
  }

  if (targets.length === 0) return [];

  recordHistory(state);

  const duplicated = [];

  for (const target of targets) {
    const frame = addKeyframe(
      state,
      target.animationId,
      target.trackId,
      target.time,
      target.source.value
    );

    if (!frame) continue;

    frame.interpolation =
      target.source.interpolation || "linear";

    duplicated.push({
      animationId: target.animationId,
      trackId: target.trackId,
      keyframeId: frame.id
    });
  }

  if (duplicated.length > 0) {
    editor.selectedKeyframes = duplicated;

    recordHistory(state);
    refreshEditorUI(state);
  }

  return duplicated;
}

// 単一キーフレーム複製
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

  const safeOffset = Number.isFinite(offset)
    ? Math.max(0, offset)
    : 0;

  const newTime = Math.min(
    animation.duration,
    frame.time + safeOffset
  );

  if (hasTimeCollision(track, newTime)) {
    return null;
  }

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

  refreshEditorUI(state);

  return duplicated;
}

// 選択中のキーフレームをコピー
export function copySelectedKeyframes(state) {
  const editor = state.keyframeEditor;

  if (!editor) return false;

  const copied = [];

  for (const selection of editor.selectedKeyframes || []) {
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
      animationId: selection.animationId,
      trackId: selection.trackId,
      time: frame.time,
      value: frame.value,
      interpolation: frame.interpolation
    });
  }

  if (copied.length === 0) return false;

  editor.clipboard = copied;

  state.refreshKeyframeControlsUI?.();

  return true;
}

// キーフレームを貼り付け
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

  const animation = state.animations?.find(
    item => item.id === animationId
  );

  if (!animation) return [];

  const firstTime = Math.min(
    ...editor.clipboard.map(frame => frame.time)
  );

  const candidates = [];
  const reserved = new Map();

  for (const frame of editor.clipboard) {
    const track = getTrackById(
      state,
      animationId,
      frame.trackId
    );

    if (!track || !Number.isFinite(frame.value)) {
      continue;
    }

    if (
      track.targetType !== "part" &&
      !state.parameters?.some(
        parameter => parameter.id === track.parameterId
      )
    ) {
      continue;
    }

    const newTime = Math.max(
      0,
      Math.min(
        animation.duration,
        targetTime + frame.time - firstTime
      )
    );

    const reservedTimes =
      reserved.get(frame.trackId) || [];

    const collision =
      hasTimeCollision(track, newTime) ||
      reservedTimes.some(
        time => Math.abs(time - newTime) < 0.0001
      );

    if (collision) continue;

    reservedTimes.push(newTime);
    reserved.set(frame.trackId, reservedTimes);

    candidates.push({
      trackId: frame.trackId,
      time: newTime,
      value: frame.value,
      interpolation: frame.interpolation
    });
  }

  if (candidates.length === 0) return [];

  recordHistory(state);

  const pasted = [];

  for (const frame of candidates) {
    const newFrame = addKeyframe(
      state,
      animationId,
      frame.trackId,
      frame.time,
      frame.value
    );

    if (!newFrame) continue;

    newFrame.interpolation =
      frame.interpolation || "linear";

    pasted.push({
      animationId,
      trackId: frame.trackId,
      keyframeId: newFrame.id
    });
  }

  if (pasted.length > 0) {
    editor.selectedKeyframes = pasted;

    recordHistory(state);
    refreshEditorUI(state);
  }

  return pasted;
}

// 選択中のキーフレームを削除
export function deleteSelectedKeyframes(state) {
  const editor = state.keyframeEditor;

  if (!editor) return 0;

  const targets = (editor.selectedKeyframes || []).filter(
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
    refreshEditorUI(state);
  }

  return deleted;
}

// 選択中のキーフレームを取得
export function getSelectedKeyframes(state) {
  return state.keyframeEditor
    ? [...state.keyframeEditor.selectedKeyframes]
    : [];
}
