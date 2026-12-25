// =========================
// 完全スライダー式アニメーション (?v=5300)
// キーフレームやタイムラインを理解しなくても、
//   ① スライダーを動かす → その場でキャラが動く
//   ② プリセットボタン → 動きを自動で作って再生
//   ③ 「今の状態を記録」→ 今のポーズをその時刻に記録
// の3つだけでアニメーションが作れる。記録先は既存のアニメーション
// （パラメータトラック＋キーフレーム）なので、保存・書き出し・
// チャット再生・下のタイムラインでの微調整もそのまま使える。
// =========================

import { applyParameterBindings } from "../parameters/parameter-binding.js";
import { setParameterValue } from "../parameters/parameter-manager.js";
import {
  createAnimation, getSelectedAnimation, selectAnimation
} from "../animation/animation-manager.js";
import { createTrack } from "../animation/animation-track.js";
import { addKeyframe } from "../animation/keyframe-manager.js";
import {
  playAnimation, pauseAnimation, stopAnimation, seekAnimation
} from "../animation/animation-playback.js";
import { recordHistory } from "../core/history-manager.js";

// ---------- スライダー定義（純粋ロジック・テスト用に export） ----------

export const SLIDER_PARAMS = [
  { id: "ParamBreath", name: "呼吸", min: 0, max: 1, def: 0 },
  { id: "ParamEyeLOpen", name: "左目の開閉", min: 0, max: 1, def: 1 },
  { id: "ParamEyeROpen", name: "右目の開閉", min: 0, max: 1, def: 1 },
  { id: "ParamMouthOpenY", name: "口の開閉", min: 0, max: 1, def: 0 },
  { id: "ParamMouthForm", name: "口の形（笑い）", min: -1, max: 1, def: 0 },
  { id: "ParamEyeBallX", name: "視線 ←→", min: -1, max: 1, def: 0 },
  { id: "ParamEyeBallY", name: "視線 ↑↓", min: -1, max: 1, def: 0 },
  { id: "ParamAngleZ", name: "顔の傾き", min: -30, max: 30, def: 0 },
  { id: "ParamAngleY", name: "顔の上下（うなずき）", min: -30, max: 30, def: 0 },
  { id: "ParamAngleX", name: "顔の左右", min: -30, max: 30, def: 0 },
  { id: "ParamBrowLY", name: "左眉の上下", min: -1, max: 1, def: 0 },
  { id: "ParamBrowRY", name: "右眉の上下", min: -1, max: 1, def: 0 },
  { id: "ParamBodyAngleX", name: "体の左右", min: -10, max: 10, def: 0 },
  { id: "ParamHairSway", name: "髪ゆれ", min: -1, max: 1, def: 0 },
  { id: "ParamEar", name: "耳ぴく", min: -1, max: 1, def: 0 },
  { id: "ParamTail", name: "しっぽゆれ", min: -1, max: 1, def: 0 }
];

// プリセット: [時刻(秒), {パラメータ: 値}] の並び。duration 秒でループ。
export const MOTION_PRESETS = {
  blink: { label: "👁 まばたき", duration: 2.4, keys: [
    [0, { ParamEyeLOpen: 1, ParamEyeROpen: 1 }],
    [1.0, { ParamEyeLOpen: 1, ParamEyeROpen: 1 }],
    [1.12, { ParamEyeLOpen: 0.05, ParamEyeROpen: 0.05 }],
    [1.28, { ParamEyeLOpen: 1, ParamEyeROpen: 1 }],
    [2.4, { ParamEyeLOpen: 1, ParamEyeROpen: 1 }]] },
  smile: { label: "😊 笑う", duration: 2.0, keys: [
    [0, { ParamMouthForm: 0, ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamAngleZ: 0 }],
    [0.5, { ParamMouthForm: 1, ParamEyeLOpen: 0.35, ParamEyeROpen: 0.35, ParamAngleZ: 4 }],
    [1.4, { ParamMouthForm: 1, ParamEyeLOpen: 0.35, ParamEyeROpen: 0.35, ParamAngleZ: 4 }],
    [2.0, { ParamMouthForm: 0, ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamAngleZ: 0 }]] },
  talk: { label: "🗣 話す", duration: 1.6, keys: [
    [0, { ParamMouthOpenY: 0.1 }], [0.2, { ParamMouthOpenY: 0.9 }],
    [0.4, { ParamMouthOpenY: 0.3 }], [0.6, { ParamMouthOpenY: 1 }],
    [0.8, { ParamMouthOpenY: 0.2 }], [1.0, { ParamMouthOpenY: 0.8 }],
    [1.2, { ParamMouthOpenY: 0.35 }], [1.4, { ParamMouthOpenY: 0.7 }],
    [1.6, { ParamMouthOpenY: 0.1 }]] },
  nod: { label: "🙂 うなずく", duration: 1.6, keys: [
    [0, { ParamAngleY: 0 }], [0.4, { ParamAngleY: 10 }],
    [0.8, { ParamAngleY: -2 }], [1.2, { ParamAngleY: 8 }],
    [1.6, { ParamAngleY: 0 }]] },
  tilt: { label: "🐱 首かしげ", duration: 2.4, keys: [
    [0, { ParamAngleZ: 0 }], [0.7, { ParamAngleZ: 10 }],
    [1.5, { ParamAngleZ: 10 }], [2.4, { ParamAngleZ: 0 }]] },
  breath: { label: "🌬 呼吸", duration: 3.2, keys: [
    [0, { ParamBreath: 0 }], [1.6, { ParamBreath: 1 }],
    [3.2, { ParamBreath: 0 }]] },
  ear: { label: "🐾 耳ぴく", duration: 2.0, keys: [
    [0, { ParamEar: 0 }], [0.8, { ParamEar: 0 }],
    [0.92, { ParamEar: 1 }], [1.05, { ParamEar: -0.4 }],
    [1.2, { ParamEar: 0 }], [2.0, { ParamEar: 0 }]] },
  tail: { label: "〰 しっぽゆれ", duration: 2.4, keys: [
    [0, { ParamTail: -0.7 }], [0.6, { ParamTail: 0.7 }],
    [1.2, { ParamTail: -0.7 }], [1.8, { ParamTail: 0.7 }],
    [2.4, { ParamTail: -0.7 }]] },
  hair: { label: "💇 髪ゆれ", duration: 2.8, keys: [
    [0, { ParamHairSway: -0.5 }], [0.7, { ParamHairSway: 0.5 }],
    [1.4, { ParamHairSway: -0.5 }], [2.1, { ParamHairSway: 0.5 }],
    [2.8, { ParamHairSway: -0.5 }]] },
  gaze: { label: "👀 きょろきょろ", duration: 3.2, keys: [
    [0, { ParamEyeBallX: 0, ParamEyeBallY: 0 }],
    [0.6, { ParamEyeBallX: -0.8, ParamEyeBallY: 0.2 }],
    [1.4, { ParamEyeBallX: 0.8, ParamEyeBallY: -0.2 }],
    [2.2, { ParamEyeBallX: 0.8, ParamEyeBallY: 0.4 }],
    [3.2, { ParamEyeBallX: 0, ParamEyeBallY: 0 }]] },
  idle: { label: "✨ 自然な待機（全部入り）", duration: 4.0, keys: [
    [0, { ParamBreath: 0, ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamAngleZ: 0, ParamHairSway: -0.3, ParamTail: -0.5 }],
    [1.0, { ParamBreath: 0.7, ParamAngleZ: 2, ParamHairSway: 0.3, ParamTail: 0.5 }],
    [1.8, { ParamEyeLOpen: 1, ParamEyeROpen: 1 }],
    [1.92, { ParamEyeLOpen: 0.05, ParamEyeROpen: 0.05 }],
    [2.08, { ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamBreath: 1 }],
    [3.0, { ParamBreath: 0.3, ParamAngleZ: -2, ParamHairSway: -0.3, ParamTail: -0.5 }],
    [4.0, { ParamBreath: 0, ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamAngleZ: 0, ParamHairSway: -0.3, ParamTail: -0.5 }]] }
};

function clamp(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

// 不足しているパラメータだけ追加する（既存は壊さない）
export function ensureSliderParams(state) {
  if (!Array.isArray(state.parameters)) state.parameters = [];
  let added = 0;
  for (const def of SLIDER_PARAMS) {
    if (state.parameters.some(p => p.id === def.id)) continue;
    state.parameters.push({
      id: def.id, name: def.name, value: def.def,
      defaultValue: def.def, min: def.min, max: def.max,
      step: 0.01, visible: true, locked: false,
      createdAt: Date.now()
    });
    added++;
  }
  return added;
}

function sideOf(part) {
  const text = `${part.name || ""} ${part.category || ""}`.toLowerCase();
  if (/(^|[-_\s])l($|[-_\s])|left|左/.test(text)) return "l";
  if (/(^|[-_\s])r($|[-_\s])|right|右/.test(text)) return "r";
  return "";
}

// カテゴリ→連動。出力は「今の値＋ずれ」で作るので位置が跳ばない。
// [カテゴリ, パラメータ, プロパティ, ずれmin, ずれmax, 倍率か]
const BIND_RULES = [
  ["体", "ParamBreath", "y", 0, -6, false],
  ["上半身の服", "ParamBreath", "y", 0, -6, false],
  ["顔", "ParamAngleZ", "rotation", -4, 4, false],
  ["顔", "ParamAngleY", "y", -5, 7, false],
  ["顔", "ParamAngleX", "x", -6, 6, false],
  ["前髪", "ParamAngleZ", "rotation", -5, 5, false],
  ["前髪", "ParamHairSway", "rotation", -3, 3, false],
  ["横髪", "ParamHairSway", "rotation", -4, 4, false],
  ["後ろ髪", "ParamHairSway", "rotation", -2.5, 2.5, false],
  ["後ろ髪", "ParamAngleZ", "rotation", -3, 3, false],
  ["虹彩", "ParamEyeBallX", "x", -4, 4, false],
  ["虹彩", "ParamEyeBallY", "y", -3, 3, false],
  ["口", "ParamMouthOpenY", "scaleY", 0.25, 1.3, true],
  ["口", "ParamMouthForm", "scaleX", 0.85, 1.15, true],
  ["耳", "ParamEar", "rotation", -7, 7, false],
  ["耳", "ParamAngleZ", "rotation", -5, 5, false],
  ["しっぽ", "ParamTail", "rotation", -9, 9, false],
  ["しっぽ", "ParamBreath", "rotation", -3, 3, false],
  ["体", "ParamBodyAngleX", "rotation", -3, 3, false]
];

export function ensureSliderBindings(state) {
  ensureSliderParams(state);
  if (!Array.isArray(state.bindings)) state.bindings = [];
  let nextId = Math.max(0, ...state.bindings.map(
    b => Number(String(b.id).match(/binding_(\d+)/)?.[1] || 0))) + 1;
  let added = 0;
  const add = (part, parameterId, property, dMin, dMax, ratio) => {
    if (state.bindings.some(b => b.targetId === part.id
      && b.parameterId === parameterId && b.property === property)) return;
    const parameter = state.parameters.find(p => p.id === parameterId);
    if (!parameter) return;
    const base = Number.isFinite(part[property])
      ? part[property] : (property.startsWith("scale") ? 1 : 0);
    state.bindings.push({
      id: `binding_${nextId++}`, parameterId,
      targetType: "part", targetId: part.id, property,
      inputMin: parameter.min, inputMax: parameter.max,
      outputMin: ratio ? base * dMin : base + dMin,
      outputMax: ratio ? base * dMax : base + dMax,
      enabled: true, createdAt: Date.now()
    });
    added++;
  };
  for (const part of state.parts || []) {
    if (String(part.name || "").startsWith("region:")) continue;
    if (String(part.name || "").startsWith("expression:")) continue;
    for (const [category, pid, prop, dMin, dMax, ratio] of BIND_RULES) {
      if (part.category === category) add(part, pid, prop, dMin, dMax, ratio);
    }
    // 目・眉は左右で分ける（名前で分からなければ両方に付ける）
    const side = sideOf(part);
    if (["まつ毛", "虹彩", "白目"].includes(part.category)
        || /eye|目|瞳/.test(`${part.name} ${part.category}`)) {
      if (side !== "r") add(part, "ParamEyeLOpen", "scaleY", 0.08, 1, true);
      if (side !== "l") add(part, "ParamEyeROpen", "scaleY", 0.08, 1, true);
    }
    if (part.category === "眉" || /brow|眉/.test(part.name || "")) {
      if (side !== "r") add(part, "ParamBrowLY", "y", 4, -4, false);
      if (side !== "l") add(part, "ParamBrowRY", "y", 4, -4, false);
    }
  }
  return added;
}

// スライダー1本を動かす（パラメータ→連動→再描画）
export function applySliderValue(state, parameterId, value) {
  ensureSliderParams(state);
  const parameter = state.parameters.find(p => p.id === parameterId);
  if (!parameter) return false;
  const next = clamp(value, parameter.min, parameter.max);
  setParameterValue(state, parameterId, next);
  parameter.value = next;
  applyParameterBindings(state, parameterId);
  state.requestRender?.();
  return true;
}

export function resetSliders(state) {
  for (const def of SLIDER_PARAMS) applySliderValue(state, def.id, def.def);
}

// 記録先アニメーション（無ければ作る。名前で再利用）
export function ensureSliderAnimation(state, duration = 4) {
  if (!Array.isArray(state.animations)) state.animations = [];
  if (!state.animationManager) {
    state.animationManager = {
      nextId: 1, selectedAnimationId: null,
      currentTime: 0, duration: duration, playing: false, loop: true
    };
  }
  let animation = getSelectedAnimation(state)
    || state.animations.find(a => a.name === "スライダー動き");
  if (!animation) {
    animation = createAnimation(state, {
      name: "スライダー動き", duration, loop: true
    });
  }
  if (animation.duration < duration) animation.duration = duration;
  selectAnimation(state, animation.id);
  return animation;
}

// プリセットをキーフレームとして書き込む（同じパラメータの古い記録は置き換え）
export function applyPreset(state, presetId) {
  const preset = MOTION_PRESETS[presetId];
  if (!preset) return null;
  ensureSliderBindings(state);
  recordHistory(state);
  const animation = ensureSliderAnimation(state, preset.duration);
  animation.duration = preset.duration;
  animation.loop = true;
  const touched = new Set();
  for (const [, values] of preset.keys) {
    for (const pid of Object.keys(values)) touched.add(pid);
  }
  for (const pid of touched) {
    const track = createTrack(state, animation.id, pid);
    if (track) track.keyframes = [];
  }
  let count = 0;
  for (const [time, values] of preset.keys) {
    for (const [pid, value] of Object.entries(values)) {
      const track = createTrack(state, animation.id, pid);
      if (track && addKeyframe(state, animation.id, track.id, time, value)) {
        count++;
      }
    }
  }
  recordHistory(state);
  state.requestTimelineRender?.();
  return { animation, keyframes: count, preset };
}

// 今のスライダー状態を、指定時刻にそのまま記録する
export function recordCurrentPose(state, time) {
  ensureSliderParams(state);
  const animation = ensureSliderAnimation(state, Math.max(4, time + 0.5));
  const at = clamp(time, 0, animation.duration);
  recordHistory(state);
  let count = 0;
  for (const def of SLIDER_PARAMS) {
    const parameter = state.parameters.find(p => p.id === def.id);
    if (!parameter) continue;
    const track = createTrack(state, animation.id, def.id);
    if (track && addKeyframe(
      state, animation.id, track.id, at, parameter.value)) count++;
  }
  recordHistory(state);
  state.requestTimelineRender?.();
  return { animation, time: at, keyframes: count };
}

// ---------- UI ----------

function toast(message) {
  let el = document.getElementById("sliderAnimToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "sliderAnimToast";
    el.style.cssText =
      "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);" +
      "background:rgba(40,20,35,.92);color:#fff;padding:10px 16px;" +
      "border-radius:999px;font-size:14px;z-index:12500;" +
      "opacity:0;transition:opacity .25s;pointer-events:none;" +
      "max-width:90vw;text-align:center";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.opacity = "1";
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.opacity = "0"; }, 3200);
}

export function initializeSliderAnim(state) {
  if (document.getElementById("sliderAnimPanel")) return;

  const section = document.createElement("section");
  section.className = "panel-section slider-anim";
  section.id = "sliderAnimPanel";

  const sliderRows = SLIDER_PARAMS.map(def => `
    <label style="display:grid;grid-template-columns:104px 1fr 44px;
      align-items:center;gap:8px;min-height:44px;font-size:13px">
      <span>${def.name}</span>
      <input type="range" data-param="${def.id}"
        min="${def.min}" max="${def.max}" step="0.01" value="${def.def}"
        aria-label="${def.name}" style="width:100%;height:36px">
      <output data-out="${def.id}"></output>
    </label>`).join("");

  const presetButtons = Object.entries(MOTION_PRESETS).map(
    ([id, preset]) => `
      <button type="button" data-preset="${id}"
        style="min-height:44px;padding:0 10px">${preset.label}</button>`
  ).join("");

  section.innerHTML = `
    <div class="panel-title">🎚️ スライダーで動き作り</div>
    <p style="font-size:12px;opacity:.85;margin:6px 0">
      タイムラインは触らなくて大丈夫。スライダーを動かすとその場で動き、
      プリセットを押すと動きが自動でできて再生されます。</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      ${presetButtons}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      <button type="button" data-play
        style="min-height:48px;padding:0 16px;font-weight:700">▶ 再生</button>
      <button type="button" data-stop
        style="min-height:48px;padding:0 16px">■ 止める</button>
      <button type="button" data-reset
        style="min-height:48px;padding:0 16px">↺ ポーズを戻す</button>
    </div>
    <div data-sliders>${sliderRows}</div>
    <div style="border-top:1px solid #e5c3d4;margin-top:10px;padding-top:10px">
      <strong style="font-size:13px">自分で動きを作る（3ステップ）</strong>
      <p style="font-size:12px;opacity:.85;margin:6px 0">
        ①下の「時刻」を決める ②上のスライダーでポーズを作る
        ③「今の状態を記録」を押す。これを繰り返すだけです。</p>
      <label style="display:grid;grid-template-columns:104px 1fr 44px;
        align-items:center;gap:8px;min-height:44px;font-size:13px">
        <span>時刻</span>
        <input type="range" data-time min="0" max="4" step="0.1" value="0"
          aria-label="記録する時刻" style="width:100%;height:36px">
        <output data-time-out>0.0秒</output>
      </label>
      <label style="display:grid;grid-template-columns:104px 1fr 44px;
        align-items:center;gap:8px;min-height:44px;font-size:13px">
        <span>長さ</span>
        <input type="range" data-duration min="1" max="10" step="0.5" value="4"
          aria-label="アニメーションの長さ" style="width:100%;height:36px">
        <output data-duration-out>4.0秒</output>
      </label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
        <button type="button" data-record
          style="min-height:52px;padding:0 18px;font-weight:700">
          ● 今の状態を記録</button>
        <button type="button" data-next
          style="min-height:52px;padding:0 14px">次のコマへ（+0.5秒）</button>
      </div>
      <p style="font-size:12px;opacity:.75;margin:6px 0">
        細かく直したいときだけ、下のタイムラインを使ってください。
        パーツごとの大きさ・位置は「調整」のパーツスライダーで。</p>
    </div>`;

  // 左パネルへ（サイドパネルが「動き」ドロワーへ運ぶ）
  const host = document.querySelector(".left-panel");
  if (host) host.appendChild(section);
  else document.body.appendChild(section);

  const timeInput = section.querySelector("[data-time]");
  const timeOut = section.querySelector("[data-time-out]");
  const durationInput = section.querySelector("[data-duration]");
  const durationOut = section.querySelector("[data-duration-out]");

  function syncSliders() {
    ensureSliderParams(state);
    for (const def of SLIDER_PARAMS) {
      const input = section.querySelector(`[data-param="${def.id}"]`);
      const out = section.querySelector(`[data-out="${def.id}"]`);
      const parameter = state.parameters.find(p => p.id === def.id);
      if (input && parameter) input.value = parameter.value;
      if (out && parameter) {
        out.textContent = Math.round(
          (parameter.value - def.min) / (def.max - def.min) * 100) + "%";
      }
    }
  }

  section.addEventListener("input", event => {
    const input = event.target;
    if (input.matches("[data-param]")) {
      ensureSliderBindings(state);
      applySliderValue(state, input.dataset.param, Number(input.value));
      syncSliders();
    } else if (input === timeInput) {
      timeOut.textContent = Number(input.value).toFixed(1) + "秒";
      const animation = ensureSliderAnimation(
        state, Number(durationInput.value));
      if (state.animationManager) {
        state.animationManager.currentTime = Number(input.value);
      }
      seekAnimation(state, Number(input.value));
      void animation;
    } else if (input === durationInput) {
      durationOut.textContent = Number(input.value).toFixed(1) + "秒";
      timeInput.max = input.value;
      const animation = ensureSliderAnimation(state, Number(input.value));
      animation.duration = Number(input.value);
    }
  });

  // スライダーのダブルタップで初期値へ
  section.addEventListener("dblclick", event => {
    const input = event.target.closest?.("[data-param]");
    if (!input) return;
    const def = SLIDER_PARAMS.find(d => d.id === input.dataset.param);
    if (def) {
      applySliderValue(state, def.id, def.def);
      syncSliders();
    }
  });

  section.addEventListener("click", event => {
    const presetButton = event.target.closest("[data-preset]");
    if (presetButton) {
      const result = applyPreset(state, presetButton.dataset.preset);
      if (result) {
        durationInput.value = result.preset.duration;
        durationOut.textContent = result.preset.duration.toFixed(1) + "秒";
        timeInput.max = result.preset.duration;
        playAnimation(state);
        toast(`${result.preset.label}を作って再生中`);
      }
      return;
    }
    if (event.target.closest("[data-play]")) {
      ensureSliderAnimation(state, Number(durationInput.value));
      playAnimation(state);
      toast("再生中");
    } else if (event.target.closest("[data-stop]")) {
      pauseAnimation(state);
      stopAnimation(state);
      syncSliders();
      toast("止めました");
    } else if (event.target.closest("[data-reset]")) {
      resetSliders(state);
      syncSliders();
      toast("ポーズを戻しました");
    } else if (event.target.closest("[data-record]")) {
      ensureSliderBindings(state);
      const result = recordCurrentPose(state, Number(timeInput.value));
      toast(`${result.time.toFixed(1)}秒に今の状態を記録しました`);
    } else if (event.target.closest("[data-next]")) {
      const next = Math.min(
        Number(durationInput.value), Number(timeInput.value) + 0.5);
      timeInput.value = next;
      timeOut.textContent = next.toFixed(1) + "秒";
      seekAnimation(state, next);
    }
  });

  // パーツが読み込まれた後でも連動が付くよう、開くたびに不足分を補う
  section.addEventListener("pointerdown", () => {
    ensureSliderBindings(state);
  }, { once: false });

  syncSliders();
}
