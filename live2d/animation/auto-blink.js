
import {
  setParameterValue
} from "../parameters/parameter-manager.js";

import {
  applyParameterBindings
} from "../parameters/parameter-binding.js";

import {
  updateParameterUI
} from "../parameters/parameter-ui.js";

export function initializeAutoBlink(state) {
  const container = document.getElementById("parameterList");
  if (!container) return false;

  const panel = document.createElement("section");
  panel.className = "auto-blink-panel";

  const title = document.createElement("h3");
  title.textContent = "自動まばたき";

  const toggleLabel = document.createElement("label");
  const toggle = document.createElement("input");

  toggle.type = "checkbox";
  toggleLabel.append(toggle, " 自動まばたきを有効にする");

  const intervalLabel = document.createElement("label");
  intervalLabel.textContent = "まばたき間隔";

  const interval = document.createElement("input");
  interval.type = "range";
  interval.min = "2";
  interval.max = "8";
  interval.step = "0.5";
  interval.value = "4";

  const intervalValue = document.createElement("span");
  intervalValue.textContent = "4秒";

  interval.addEventListener("input", () => {
    intervalValue.textContent = `${interval.value}秒`;
  });

  const status = document.createElement("p");
  setStatus("停止中");

  panel.append(
    title,
    toggleLabel,
    intervalLabel,
    interval,
    intervalValue,
    status
  );

  container.prepend(panel);

  // プロジェクト復元でパラメータ配列が差し替わるため、都度引き直す
  const findEyes = () => ({
    leftEye: state.parameters?.find(p => p.name === "左目の開閉"),
    rightEye: state.parameters?.find(p => p.name === "右目の開閉")
  });

  if (!findEyes().leftEye || !findEyes().rightEye) {
    status.textContent = "目のパラメータがありません";
    toggle.disabled = true;
    return false;
  }

  let enabled = false;
  let nextBlink = 0;
  let blinkStart = 0;
  let blinking = false;
  let animationFrame = null;

  function setStatus(text) {
    if (status.textContent !== text) status.textContent = text;
  }

  function hasEyeAnimationTrack() {
    const { leftEye, rightEye } = findEyes();
    if (!leftEye || !rightEye) return false;
    const animation = state.animations?.find(
      item =>
        item.id === state.animationManager?.selectedAnimationId
    );

    if (!animation) return false;

    return animation.tracks?.some(track =>
      track.enabled !== false &&
      track.targetType !== "part" &&
      (
        track.parameterId === leftEye.id ||
        track.parameterId === rightEye.id
      ) &&
      track.keyframes?.length > 0
    ) || false;
  }

  function isAnimationControllingEyes() {
    return Boolean(
      state.playbackController?.playing &&
      hasEyeAnimationTrack()
    );
  }

  function setEyes(value) {
    const { leftEye, rightEye } = findEyes();
    if (!leftEye || !rightEye) return;
    setParameterValue(state, leftEye.id, value);
    setParameterValue(state, rightEye.id, value);

    applyParameterBindings(state, leftEye.id);
    applyParameterBindings(state, rightEye.id);

    updateParameterUI(state, leftEye.id);
    updateParameterUI(state, rightEye.id);

    state.requestRender?.();
  }

  function scheduleBlink(now) {
    const seconds =
      Number(interval.value) * (0.7 + Math.random() * 0.6);

    nextBlink = now + seconds * 1000;
  }

  function update(now) {
    if (!enabled) return;

    // アニメーションが目を制御している間は休止
    if (isAnimationControllingEyes()) {
      blinking = false;
      scheduleBlink(now);
      setStatus("アニメーション優先で一時停止中");

      animationFrame = requestAnimationFrame(update);
      return;
    }

    setStatus("自動まばたき中");

    if (!blinking && now >= nextBlink) {
      blinking = true;
      blinkStart = now;
    }

    if (blinking) {
      const elapsed = now - blinkStart;
      const duration = 180;

      if (elapsed < duration) {
        const progress = elapsed / duration;
        const value = 1 - Math.sin(progress * Math.PI);

        setEyes(Math.max(0, value));
      } else {
        setEyes(1);
        blinking = false;
        scheduleBlink(now);
      }
    }

    animationFrame = requestAnimationFrame(update);
  }

  toggle.addEventListener("change", () => {
    enabled = toggle.checked;

    if (enabled) {
      blinking = false;

      // 目のアニメーションがある場合は値を上書きしない
      if (!hasEyeAnimationTrack()) {
        setEyes(1);
      }

      scheduleBlink(performance.now());

      setStatus("自動まばたき中");
      animationFrame = requestAnimationFrame(update);
    } else {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
      blinking = false;

      // アニメーションの目の値を勝手にリセットしない
      if (!hasEyeAnimationTrack()) {
        setEyes(1);
      }

      setStatus("停止中");
    }
  });

  return true;
}
