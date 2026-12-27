
import {
  initializeAnimationManager,
  createAnimation,
  getSelectedAnimation,
  selectAnimation,
  removeAnimation,
  renameAnimation,
  setAnimationDuration,
  setAnimationLoop
} from "./animation-manager.js?v=10100";

import {
  initializePlayback,
  playAnimation,
  pauseAnimation,
  stopAnimation,
  setPlaybackSpeed
} from "./animation-playback.js?v=10100";

import {
  recordSelectedPart
} from "./animation-recorder.js?v=10100";

import {
  duplicateSelectedKeyframes,
  copySelectedKeyframes,
  pasteKeyframes,
  deleteSelectedKeyframes,
  getSelectedKeyframes
} from "./keyframe-editor.js?v=10100";

import {
  getTrackById
} from "./animation-track.js?v=10100";

import {
  updateKeyframe
} from "./keyframe-manager.js?v=10100";

import {
  initializeKeyframeMobileControls
} from "./keyframe-mobile-controls.js?v=10100";

import {
  getInterpolationTypes
} from "./animation-interpolation.js?v=10100";

import {
  initializeTrackUI
} from "./track-ui.js?v=10100";

import {
  recordHistory
} from "../core/history-manager.js?v=10100";

// ボタン作成
function createControlButton(parent, id, label, action) {
  const oldButton = document.getElementById(id);
  oldButton?.remove();

  const button = document.createElement("button");

  button.id = id;
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);

  Object.assign(button.style, {
    minHeight: "40px",
    padding: "7px 11px",
    margin: "2px",
    borderRadius: "7px",
    touchAction: "manipulation",
    whiteSpace: "nowrap"
  });

  parent.appendChild(button);

  return button;
}

// 再生速度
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

// 補間方式
function initializeInterpolationUI(state, controls) {
  const wrapper = document.createElement("label");
  wrapper.textContent = "補間方式 ";

  const select = document.createElement("select");
  select.id = "keyframeInterpolationSelect";
  select.setAttribute(
    "aria-label",
    "キーフレーム補間方式"
  );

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

      if (state.project) {
        state.project.modified = true;
      }

      state.requestTimelineRender?.();
    }

    refreshInterpolationUI();
  });

  state.refreshInterpolationUI = refreshInterpolationUI;
  refreshInterpolationUI();
}

// アニメーション管理
function initializeAnimationManagement(state, controls) {
  const select = document.createElement("select");

  select.id = "animationSelect";
  select.setAttribute(
    "aria-label",
    "アニメーション選択"
  );

  select.style.maxWidth = "100%"; select.style.flex = "1 1 140px"; select.style.minWidth = "0";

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

      if (state.project) {
        state.project.modified = true;
      }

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

      if (state.project) {
        state.project.modified = true;
      }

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

      if (state.project) {
        state.project.modified = true;
      }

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

      if (state.project) {
        state.project.modified = true;
      }

      alert(
        nextValue
          ? "ループ再生 ON"
          : "ループ再生 OFF"
      );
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

      const success = removeAnimation(
        state,
        animation.id
      );

      if (!success) return;

      const nextId =
        state.animationManager.selectedAnimationId;

      if (nextId) {
        selectAnimation(state, nextId);
      }

      recordHistory(state);

      if (state.project) {
        state.project.modified = true;
      }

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

// タイムライン編集パネル
function createTimelineEditPanel() {
  const timeline = document.querySelector(".timeline-panel");
  const header = timeline?.querySelector(".timeline-header");

  if (!timeline || !header) {
    console.warn("タイムライン編集領域が見つかりません");
    return null;
  }

  document.getElementById("timelineEditTools")?.remove();

  const panel = document.createElement("div");
  panel.id = "timelineEditTools";

  Object.assign(panel.style, {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
    padding: "9px 10px",
    background: "#fff7f9",
    borderBottom: "1px solid #f3cdd8",
    overflowX: "hidden"
  });

  const toolbar = document.createElement("div");
  toolbar.id = "timelineEditToolbar";

  Object.assign(toolbar.style, {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "6px",
    width: "100%",
    minWidth: "0"
  });

  const trackDetails = document.createElement("details");
  trackDetails.id = "timelineTrackDetails";

  Object.assign(trackDetails.style, {
    width: "100%",
    minWidth: "0",
    color: "#3a2b32"
  });

  const summary = document.createElement("summary");
  summary.textContent = "トラック管理を開く";

  Object.assign(summary.style, {
    cursor: "pointer",
    padding: "8px",
    borderRadius: "6px",
    background: "#fff0f4",
    fontSize: "13px",
    touchAction: "manipulation"
  });

  const trackContent = document.createElement("div");
  trackContent.id = "timelineTrackContent";

  Object.assign(trackContent.style, {
    width: "100%",
    minWidth: "0",
    maxHeight: "220px",
    overflowY: "auto",
    overflowX: "hidden",
    marginTop: "8px"
  });

  trackDetails.append(summary, trackContent);
  panel.append(toolbar, trackDetails);

  header.insertAdjacentElement("afterend", panel);

  return {
    panel,
    toolbar,
    trackContent
  };
}

// メイン初期化
export function initializeAnimationControls(state) {
  initializeAnimationManager(state);

  if (
    !Array.isArray(state.animations) ||
    state.animations.length === 0
  ) {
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

  if (playButton && !playButton.dataset.animationBound) {
    playButton.dataset.animationBound = "true";

    const syncPlayButton = () => {
      const playing = Boolean(state.playbackController?.playing);
      playButton.textContent = playing ? "⏸" : "▶";
      playButton.classList.toggle("active", playing);
      playButton.setAttribute("aria-label", playing ? "一時停止" : "再生");
    };
    state.syncPlayButton = syncPlayButton;
    playButton.addEventListener("click", () => {
      if (state.playbackController?.playing) pauseAnimation(state);
      else playAnimation(state);
      syncPlayButton();
    });
  }

  if (stopButton && !stopButton.dataset.animationBound) {
    stopButton.dataset.animationBound = "true";

    stopButton.addEventListener("click", () => {
      stopAnimation(state);
      state.syncPlayButton?.();
      state.requestTimelineRender?.();
    });
  }

  if (keyframeButton && !keyframeButton.dataset.animationBound) {
    keyframeButton.dataset.animationBound = "true";

    keyframeButton.addEventListener("click", () => {
      const recorded = recordSelectedPart(state);

      if (recorded.length === 0) {
        alert("先にパーツを選択してね！");
        return;
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();

      console.log("キーフレームを記録したよ！", recorded);
    });
  }

  const layout = createTimelineEditPanel();

  if (!layout) return;

  const controls = layout.toolbar;

  // 複製
  createControlButton(
    controls,
    "duplicateKeyframeButton",
    "複製",
    () => {
      const duplicated = duplicateSelectedKeyframes(state);

      if (duplicated.length === 0) {
        alert("複製できなかったよ！");
      }

      state.requestTimelineRender?.();
      state.refreshTrackUI?.();
      state.refreshInterpolationUI?.();
      state.refreshKeyframeControlsUI?.();
    }
  );

  // コピー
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

  // 貼り付け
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

  // 削除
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

  // 複数選択
  initializeKeyframeMobileControls(state, controls);

  // トラック管理は折りたたみ領域に分離
  initializeTrackUI(state, layout.trackContent);
}
