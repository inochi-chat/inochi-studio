// 自動まばたき（?v=4700 で作り直し）
// 旧版の不具合: 起動直後（プロジェクト復元前）は目のパラメータが無く、
// その時点でスイッチを永久に無効化して終了していたため、
// あとから復元・読み込みしても二度と動かなかった。
// 新版: パラメータ／目のパーツを毎回引き直し、無ければ自動で用意する。
// パラメータ連動が無いモデルでは目のパーツの scaleY を直接動かす。

import {
  createParameter,
  setParameterValue
} from "../parameters/parameter-manager.js?v=10100";

import {
  applyParameterBindings
} from "../parameters/parameter-binding.js?v=10100";

import {
  updateParameterUI
} from "../parameters/parameter-ui.js?v=10100";
import { applyRigAnchors } from "../parameters/rig-anchors.js?v=10400";

const EYE_PATTERN = /eye|目|瞳|虹彩|白目|まつ毛|eyelash|iris/i;
const NOT_EYE_PATTERN = /眉|brow|expression:|region:|まばたき|blink/i;

export function detectEyeParts(state) {
  return (state.parts || []).filter(part =>
    part.image
    && part.visible !== false
    && !NOT_EYE_PATTERN.test(String(part.name || ""))
    && (EYE_PATTERN.test(String(part.name || ""))
      || ["目", "虹彩", "まつ毛", "白目"].includes(part.category)));
}

function findEyeParameters(state) {
  const params = state.parameters || [];
  const pick = (id, names) =>
    params.find(p => p.id === id)
    || params.find(p => names.includes(p.name));
  return {
    left: pick("ParamEyeLOpen", ["左目の開閉", "左目開閉", "目L開閉"]),
    right: pick("ParamEyeROpen", ["右目の開閉", "右目開閉", "目R開閉"])
  };
}

function ensureEyeParameters(state) {
  let { left, right } = findEyeParameters(state);
  try {
    if (!left) {
      left = createParameter(state, {
        id: "ParamEyeLOpen", name: "左目の開閉",
        min: 0, max: 1, step: 0.01, value: 1, defaultValue: 1
      });
    }
    if (!right) {
      right = createParameter(state, {
        id: "ParamEyeROpen", name: "右目の開閉",
        min: 0, max: 1, step: 0.01, value: 1, defaultValue: 1
      });
    }
  } catch (error) {
    console.warn("目のパラメータを用意できませんでした", error);
  }
  return { left, right };
}

export function initializeAutoBlink(state) {
  const container = document.getElementById("parameterList");
  if (!container) return false;
  if (container.querySelector(".auto-blink-panel")) return true;

  const panel = document.createElement("section");
  panel.className = "auto-blink-panel";

  const title = document.createElement("h3");
  title.textContent = "👁 自動まばたき";

  const toggleButton = document.createElement("button");
  toggleButton.type = "button";
  toggleButton.className = "auto-blink-toggle";
  toggleButton.style.cssText =
    "min-height:48px;width:100%;font-size:16px;border-radius:12px;";

  const intervalLabel = document.createElement("label");
  intervalLabel.textContent = "まばたき間隔";

  const interval = document.createElement("input");
  interval.type = "range";
  interval.min = "2";
  interval.max = "8";
  interval.step = "0.5";
  interval.value = "4";
  interval.style.width = "100%";

  const intervalValue = document.createElement("span");
  intervalValue.textContent = "4秒";
  interval.addEventListener("input", () => {
    intervalValue.textContent = `${interval.value}秒`;
  });

  const status = document.createElement("p");
  status.className = "auto-blink-status";

  panel.append(title, toggleButton, intervalLabel,
    interval, intervalValue, status);
  container.prepend(panel);

  let enabled = false;
  let nextBlink = 0;
  let blinkStart = 0;
  let blinking = false;
  let doubleBlink = false;
  let animationFrame = null;
  // 直接モード用: パーツごとの元の scaleY（開いた状態）
  let baselines = new Map();
  let baselineKey = "";

  function setStatus(text) {
    if (status.textContent !== text) status.textContent = text;
  }

  function syncButton() {
    toggleButton.textContent = enabled
      ? "👁 自動まばたき：ON（タップで止める）"
      : "👁 自動まばたき：OFF（タップで動かす）";
    toggleButton.setAttribute("aria-pressed", String(enabled));
    document.dispatchEvent(new CustomEvent("inochi:auto-blink", {
      detail: { enabled }
    }));
  }

  // パラメータ連動で目が動くか（scaleY 連動があるか）
  function parameterMode() {
    const { left, right } = findEyeParameters(state);
    if (!left || !right) return null;
    const bound = [left, right].every(param =>
      (state.bindings || []).some(b =>
        b.parameterId === param.id && b.enabled !== false
        && b.property === "scaleY"));
    return bound ? { left, right } : null;
  }

  function refreshBaselines(parts) {
    const key = parts.map(p => p.id).join(",");
    if (key === baselineKey) return;
    baselineKey = key;
    baselines = new Map(parts.map(p => [
      p.id, Number.isFinite(p.scaleY) && p.scaleY !== 0 ? p.scaleY : 1
    ]));
    // D-1: 書き出し時に目の基準 scaleY へ戻せるよう公開する
    state.autoBlinkBaselines = Object.fromEntries(baselines);
  }

  // factor: 1=開いた状態, 0=閉じた状態
  function setEyes(factor) {
    // 下まぶた側を固定して閉じる (真っ直ぐ潰れない)
    applyRigAnchors(state);
    const mode = parameterMode();
    if (mode) {
      for (const param of [mode.left, mode.right]) {
        // 手動スライダーの基準値を基準に閉じる（ON/OFFで急に開かない）
        const baseValue = Number.isFinite(state.sliderAnimBase?.[param.id])
          ? state.sliderAnimBase[param.id] : 1;
        setParameterValue(state, param.id, baseValue * factor);
        applyParameterBindings(state, param.id);
        updateParameterUI(state, param.id);
      }
    } else {
      const parts = detectEyeParts(state);
      refreshBaselines(parts);
      for (const part of parts) {
        const base = baselines.get(part.id) ?? 1;
        // 符号（反転）を保ったまま縦につぶす
        part.scaleY = base * (0.05 + 0.95 * factor);
      }
    }
    state.requestRender?.();
  }

  function availability() {
    if (parameterMode()) return "パラメータ連動で動きます";
    const parts = detectEyeParts(state);
    if (parts.length) {
      return `目のパーツ${parts.length}個を直接動かします`;
    }
    return null;
  }

  function refreshStatus() {
    if (enabled) return;
    const how = availability();
    setStatus(how
      ? `停止中（${how}）`
      : "停止中（目のパーツが見つかりません。名前に「目」や eye があると拾えます）");
  }

  function hasEyeAnimationTrack() {
    const { left, right } = findEyeParameters(state);
    if (!left || !right) return false;
    const animation = state.animations?.find(
      item => item.id === state.animationManager?.selectedAnimationId);
    if (!animation) return false;
    return animation.tracks?.some(track =>
      track.enabled !== false
      && track.targetType !== "part"
      && (track.parameterId === left.id
        || track.parameterId === right.id)
      && track.keyframes?.length > 0) || false;
  }

  function scheduleBlink(now) {
    const seconds =
      Number(interval.value) * (0.7 + Math.random() * 0.6);
    nextBlink = now + seconds * 1000;
  }

  function update(now) {
    if (!enabled) return;
    if (state.sliderAnimEyeOwner?.()) {
      // スライダー側のまばたき/笑うが目を駆動中。二重駆動しない
      blinking = false;
      scheduleBlink(now);
      setStatus("スライダーの動き優先で一時停止中");
      animationFrame = requestAnimationFrame(update);
      return;
    }
    if (state.playbackController?.playing && hasEyeAnimationTrack()) {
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
      doubleBlink = Math.random() < 0.18;
    }
    if (blinking) {
      const duration = doubleBlink ? 380 : 180;
      const elapsed = now - blinkStart;
      if (elapsed < duration) {
        const progress = elapsed / duration;
        const wave = doubleBlink
          ? Math.abs(Math.sin(progress * Math.PI * 2))
          : Math.sin(progress * Math.PI);
        setEyes(Math.max(0, 1 - wave));
      } else {
        setEyes(1);
        blinking = false;
        scheduleBlink(now);
      }
    }
    animationFrame = requestAnimationFrame(update);
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (enabled) {
      // パラメータが無ければ用意しておく（書き出し・チャット連携用）
      ensureEyeParameters(state);
      baselineKey = ""; // 開いた状態を取り直す
      if (!state.sliderAnimEyeOwner?.()) setEyes(1);
      blinking = false;
      scheduleBlink(performance.now());
      // すぐ1回まばたきして、動いたことが分かるようにする
      nextBlink = Math.min(nextBlink, performance.now() + 600);
      setStatus("自動まばたき中");
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(update);
    } else {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
      blinking = false;
      if (!hasEyeAnimationTrack() && !state.sliderAnimEyeOwner?.()) {
        setEyes(1);
      }
      refreshStatus();
    }
    syncButton();
    return enabled;
  }

  toggleButton.addEventListener("click", () => setEnabled(!enabled));

  // 復元・読み込みでパーツが差し替わっても状態表示を追随させる
  setInterval(() => { if (!enabled) refreshStatus(); }, 1500);
  refreshStatus();
  syncButton();

  state.autoBlink = {
    setEnabled,
    toggle: () => setEnabled(!enabled),
    isEnabled: () => enabled,
    detectEyeParts: () => detectEyeParts(state),
    baselines: () => Object.fromEntries(baselines),
    refresh: refreshStatus
  };
  return true;
}
