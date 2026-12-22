
import {
  initializeAnimationManager,
  createAnimation,
  getSelectedAnimation,
  selectAnimation,
  removeAnimation,
  renameAnimation,
  setAnimationDuration,
  setAnimationLoop
} from "./animation-manager.js";

import {
  initializePlayback,
  playAnimation,
  stopAnimation,
  setPlaybackSpeed
} from "./animation-playback.js";

import {
  recordSelectedPart
} from "./animation-recorder.js";

import {
  duplicateKeyframe,
  copySelectedKeyframes,
  pasteKeyframes,
  deleteSelectedKeyframes,
  getSelectedKeyframes
} from "./keyframe-editor.js";

import {
  getTrackById
} from "./animation-track.js";

import {
  updateKeyframe
} from "./keyframe-manager.js";

import {
  initializeKeyframeMobileControls
} from "./keyframe-mobile-controls.js";

import {
  getInterpolationTypes
} from "./animation-interpolation.js";

import {
  initializeTrackUI
} from "./track-ui.js";

import {
  recordHistory
} from "../core/history-manager.js";

function createControlButton(parent, id, label, action) {
  const button = document.createElement("button");

  button.id = id;
  button.type = "button";
  button.textContent = label;

  button.addEventListener("click", action);
  parent.appendChild(button);

  return button;
}

function initializePlaybackSpeedUI(state, controls) {
  const wrapper = document.createElement("label");
  wrapper.textContent = "再生速度 ";

  const select = document.createElement("select");
  select.id = "playbackSpeedSelect";
  select.setAttribute("aria-label", "再生速度");

  const speeds = [
    { value: "0.25", label: "0.25倍" },
    { value: "0.5", label: "0.5倍" },
    { value: "0.75", label: "0.75倍" },
    { value: "1", label: "1倍（標準）" },
    { value: "1.25", label: "1.25倍" },
    { value: "1.5", label: "1.5倍" },
    { value: "2", label: "2倍" }
  ];

  for (const speed of speeds) {
    const option = document.createElement("option");
    option.value = speed.value;
    option.textContent = speed.label;
    select.appendChild(option);
  }

  select.value = "1";

  select.addEventListener("change", () => {
    const success = setPlaybackSpeed(
      state,
      Number(select.value)
    );

    if (!success) {
      select.value = String(
        state.playbackController?.speed || 1
      );
    }
  });

  wrapper.appendChild(select);
  controls.appendChild(wrapper);

  state.refreshPlaybackSpeedUI = () => {
    select.value = String(
      state.playbackController?.speed || 1
    );
  };
}

function initializeInterpolationUI(state, controls) {
  const wrapper = document.createElement("label");
  wrapper.textContent = "補間方式 ";

  const select = document.createElement("select");
  select.id = "keyframeInterpolationSelect";
  select.setAttribute("aria-label", "キーフレーム補間方式");

  for (const type of getInterpolationTypes()) {
    const option = document.createElement("option");
    option.value = type.id;
    option.textContent = type.name;
    select.appendChild(option);
  }

  wrapper.appendChild(select);
  controls.appendChild(wrapper);

  function refreshInterpolationUI() {
    const selected = getSelectedKeyframes(state);

    if (selected.length === 0) {
      select.value = "linear";
      select.disabled = true;
      return;
    }

    select.disabled = false;

    const first = selected[0];

    const track = getTrackById(
      state,
      first.animationId,
      first.trackId
    );

    const frame = track?.keyframes.find(
      item => item.id === first.keyframeId
    );

    select.value = frame?.interpolation || "linear";
  }

  select.addEventListener("change", () => {
    const selected = getSelectedKeyframes(state);

    if (selected.length === 0) {
      refreshInterpolationUI();
      return;
    }

    recordHistory(state);

    let changed = 0;

    for (const item of selected) {
      const success = updateKeyframe(
        state,
        item.animationId,
        item.trackId,
        item.keyframeId,
        { interpolation: select.value }
      );

      if (success) changed++;
    }

    if (changed > 0) {
      recordHistory(state);
      state.project.modified = true;
      state.requestTimelineRender?.();
    }

    refreshInterpolationUI();
  });

  state.refreshInterpolationUI = refreshInterpolationUI;
  refreshInterpolationUI();
}

function initializeAnimationManagement(state, controls) {
  const select = document.createElement("select");

  select.id = "animationSelect";
  select.setAttribute("aria-label", "アニメーション選択");
  select.style.maxWidth = "150px";

  controls.appendChild(select);

  function refreshAnimationSelect() {
    select.replaceChildren();

    state.animations.forEach(animation => {
      const option = document.createElement("option");
      option.value = animation.id;
      option.textContent = animation.name;
      select.appendChild(option);
    });

    select.value =
      state.animationManager.selectedAnimationId || "";
  }

  select.addEventListener("change", () => {
    stopAnimation(state);
    selectAnimation(state, select.value);

    state.requestTimelineRender?.();
    state.requestRender?.();
    state.refreshTrackUI?.();
    state.refreshInterpolationUI?.();
  });

  createControlButton(
    controls,
    "newAnimationButton",
    "＋ アニメ作成",
    () => {
      const name = prompt(
        "アニメーション名を入力してね",
        "新しいアニメーション"
      );

      if (name === null || !name.trim()) return;

      recordHistory(state);

      createAnimation(state, {
        name: name.trim(),
        duration: 5,
        frameRate: 30
      });

      recordHistory(state);
      state.project.modified = true;

      refreshAnimationSelect();
      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
      state.refreshInterpolationUI?.();
    }
  );

  createControlButton(
    controls,
    "renameAnimationButton",
    "名前変更",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      const name = prompt(
        "新しい名前を入力してね",
        animation.name
      );

      if (name === null) return;

      if (!name.trim()) {
        alert("名前を入力してね！");
        return;
      }

      recordHistory(state);

      const success = renameAnimation(
        state,
        animation.id,
        name
      );

      if (!success) return;

      recordHistory(state);
      state.project.modified = true;
      refreshAnimationSelect();
    }
  );

  createControlButton(
    controls,
    "durationAnimationButton",
    "長さ変更",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      const value = prompt(
        "長さを秒で入力してね",
        String(animation.duration)
      );

      if (value === null) return;

      const duration = Number(value);

      if (!Number.isFinite(duration) || duration <= 0) {
        alert("0より大きい数字を入力してね！");
        return;
      }

      recordHistory(state);

      const success = setAnimationDuration(
        state,
        animation.id,
        duration
      );

      if (!success) return;

      recordHistory(state);
      state.project.modified = true;
      state.requestTimelineRender?.();
    }
  );

  createControlButton(
    controls,
    "loopAnimationButton",
    "ループ切替",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      const nextValue = !animation.loop;

      recordHistory(state);

      const success = setAnimationLoop(
        state,
        animation.id,
        nextValue
      );

      if (!success) return;

      recordHistory(state);
      state.project.modified = true;

      alert(nextValue ? "ループ再生 ON" : "ループ再生 OFF");
    }
  );

  createControlButton(
    controls,
    "deleteAnimationButton",
    "アニメ削除",
    () => {
      const animation = getSelectedAnimation(state);

      if (!animation) {
        alert("アニメーションを選択してね！");
        return;
      }

      if (state.animations.length <= 1) {
        alert("最後のアニメーションは削除できないよ！");
        return;
      }

      if (!confirm(`「${animation.name}」を削除する？`)) {
        return;
      }

      stopAnimation(state);
      recordHistory(state);

      const success = removeAnimation(state, animation.id);

      if (!success) return;

      const nextId = state.animationManager.selectedAnimationId;

      if (nextId) {
        selectAnimation(state, nextId);
      }

      recordHistory(state);
      state.project.modified = true;

      refreshAnimationSelect();
      state.requestTimelineRender?.();
      state.requestRender?.();
      state.refreshTrackUI?.();
      state.refreshInterpolationUI?.();
    }
  );

  refreshAnimationSelect();
  state.refreshAnimationSelect = refreshAnimationSelect;
}

export function initializeAnimationControls(state) {
  initializeAnimationManager(state);

  if (!Array.isArray(state.animations) || state.animations.length === 0) {
    createAnimation(state, {
      name: "新しいアニメーション",
      duration: 5,
      frameRate: 30
    });
  }

  initializePlayback(state);

  const playButton = document.getElementById("playButton");
  const stopButton = document.getElementById("stopButton");
  const keyframeButton = document.getElementById("addKeyframeButton");

  playButton?.addEventListener("click", () => {
    playAnimation(state);
  });

  stopButton?.addEventListener("click", () => {
    stopAnimation(state);
    state.requestTimelineRender?.();
  });

  keyframeButton?.addEventListener("click", () => {
    const recorded = recordSelectedPart(state);

    if (recorded.length === 0) {
      alert("先にパーツを選択してね！");
      return;
    }

    state.requestTimelineRender?.();
    state.refreshTrackUI?.();

    console.log("キーフレームを記録したよ！", recorded);
  });

  const controls = keyframeButton?.parentElement;
  if (!controls) return;

  createControlButton(
    controls,
    "duplicateKeyframeButton",
    "複製",
    () => {
      const selected = getSelectedKeyframes(state);

      if (selected.length === 0) {
        alert("複製するキーフレームを選択してね！");
        return;
      }

      let duplicated = 0;

      for (const item of selected) {
        const result = duplicateKeyframe(
          state,
          item.animationId,
          item.trackId,
          item.keyframeId
        );

        if (result) duplicated++;
      }

      if (duplicated === 0) {
        alert("複製できなかったよ！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
    }
  );

  createControlButton(
    controls,
    "copyKeyframeButton",
    "コピー",
    () => {
      if (!copySelectedKeyframes(state)) {
        alert("コピーするキーフレームを選択してね！");
      }
    }
  );

  createControlButton(
    controls,
    "pasteKeyframeButton",
    "貼り付け",
    () => {
      const animationId =
        state.animationManager.selectedAnimationId;

      const pasted = pasteKeyframes(
        state,
        animationId,
        state.animationManager.currentTime
      );

      if (pasted.length === 0) {
        alert("貼り付けできなかったよ！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
    }
  );

  createControlButton(
    controls,
    "deleteKeyframeButton",
    "削除",
    () => {
      const deleted = deleteSelectedKeyframes(state);

      if (deleted === 0) {
        alert("削除するキーフレームを選択してね！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
      state.refreshInterpolationUI?.();
    }
  );

  initializePlaybackSpeedUI(state, controls);
  initializeInterpolationUI(state, controls);
  initializeAnimationManagement(state, controls);
  initializeTrackUI(state, controls);
  initializeKeyframeMobileControls(state, controls);
}
