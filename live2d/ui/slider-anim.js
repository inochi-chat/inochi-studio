// =========================
// ライブスライダー式の動き (?v=5500、記録なし・タイムラインなし)
//   ① スライダーを動かす → その場でキャラが動く（記録ボタンなし）
//   ② 「自動で動く」をON → まばたき・呼吸などが勝手に動き続ける
//      量と速さもスライダーで調整できる
//   ③ パーツごとのスライダーも同じ画面でその場で動く
// 一から作れるよう、パラメータや連動が無いモデルでも、
// スライダーを触った時点で必要なものを自動で用意する。
// 自動の動きとスライダーの値は保存・書き出しにも入るので、
// チャットでもそのまま再生される。スマホではタイムライン自体を表示しない。
// =========================

import { applyParameterBindings } from "../parameters/parameter-binding.js?v=10100";
import { setParameterValue } from "../parameters/parameter-manager.js?v=10100";
import {
  createAnimation, selectAnimation
} from "../animation/animation-manager.js?v=10100";
import { createTrack } from "../animation/animation-track.js?v=10100";
import { addKeyframe } from "../animation/keyframe-manager.js?v=10100";
import {
  openRatioToScaleY, scaleYToOpenPercent
} from "./part-sliders.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";
import { alignGuidesToFace } from "./guide-align.js?v=10200";
import {
  repairRig, isHeadPart, isBodyPart,
  mouthRole, mouthGroupAnchor, MOUTH_OPEN_SCALE, isMouthPart,
  clampMouthExpressionBindings
} from "../parameters/rig-anchors.js?v=10400";

export const SLIDER_PARAMS = [
  { id: "ParamBreath", name: "呼吸", min: 0, max: 1, def: 0 },
  { id: "ParamEyeLOpen", name: "左目の開閉", min: 0, max: 1, def: 1 },
  { id: "ParamEyeROpen", name: "右目の開閉", min: 0, max: 1, def: 1 },
  { id: "ParamMouthOpenY", name: "口の開閉", min: 0, max: 1, def: 0 },
  { id: "ParamMouthForm", name: "口の形（笑い）", min: -1, max: 1, def: 0 },
  { id: "ParamEyeSmile", name: "笑い目", min: 0, max: 1, def: 0 },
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

// ---------- 自動で動く（ON/OFF＋量スライダー） ----------
// offset(t): 時刻 t 秒での「スライダーの値からのずれ」。

const TAU = Math.PI * 2;

function bump(t, period, center, width) {
  let d = ((t - center) % period + period) % period;
  if (d > period / 2) d -= period;
  return Math.exp(-(d * d) / (2 * width * width));
}

export const AUTO_MOTIONS = {
  breath: { label: "🌬 呼吸", offset: t => ({
    ParamBreath: (0.5 - 0.5 * Math.cos(TAU * t / 3.2)) * 0.9 }) },
  blink: { label: "👁 まばたき", offset: t => {
    const p = bump(t, 2.8, 1.4, 0.055);
    return { ParamEyeLOpen: -0.95 * p, ParamEyeROpen: -0.95 * p };
  } },
  smile: { label: "😊 笑う", offset: t => {
    const s = 0.5 - 0.5 * Math.cos(TAU * t / 4);
    // 笑い目素材があれば ParamEyeSmile のクロスフェードが主役。
    // 目の縦潰しは補助程度に弱める (素材なしでも破壊的にならない)。
    return { ParamMouthForm: 1.0 * s, ParamEyeSmile: s,
      ParamEyeLOpen: -0.35 * s,
      ParamEyeROpen: -0.35 * s, ParamAngleZ: 3 * s };
  } },
  talk: { label: "🗣 話す（口パク）", offset: t => ({
    ParamMouthOpenY: Math.min(1, Math.max(0,
      0.55 + 0.45 * Math.sin(TAU * t / 0.45)
      + 0.28 * Math.sin(TAU * t / 0.19 + 0.7))) }) },
  nod: { label: "🙂 うなずく", offset: t => ({
    ParamAngleY: Math.sin(TAU * t / 1.6) * 6 }) },
  tilt: { label: "🐱 首かしげ", offset: t => ({
    ParamAngleZ: Math.sin(TAU * t / 2.4) * 30 }) },
  ear: { label: "🐾 耳ぴく", offset: t => ({
    ParamEar: bump(t, 2, 1, 0.06) - 0.35 * bump(t, 2, 1.16, 0.07) }) },
  tail: { label: "〰 しっぽゆれ", offset: t => ({
    ParamTail: Math.sin(TAU * t / 2.4) * 0.7 }) },
  hair: { label: "💇 髪ゆれ", offset: t => ({
    ParamHairSway: Math.sin(TAU * t / 2.8) * 0.5 }) },
  gaze: { label: "👀 きょろきょろ", offset: t => ({
    ParamEyeBallX: Math.sin(TAU * t / 3.2) * 0.7,
    ParamEyeBallY: Math.sin(TAU * t / 3.2 + 1.3) * 0.3 }) }
};

export function defaultAutoSettings() {
  const enabled = {};
  const amount = {};
  for (const id of Object.keys(AUTO_MOTIONS)) {
    enabled[id] = false;
    amount[id] = 1;
  }
  return { enabled, amount, speed: 1 };
}

export function smoothstep(x) {
  const v = Math.min(1, Math.max(0, x));
  return v * v * (3 - 2 * v);
}

export function autoOffsetsAt(settings, t, weights = null) {
  const out = {};
  if (!settings) return out;
  for (const [id, motion] of Object.entries(AUTO_MOTIONS)) {
    const weight = weights
      ? (weights[id] ?? 0)
      : (settings.enabled?.[id] ? 1 : 0);
    if (weight <= 0) continue;
    const amount = Number.isFinite(settings.amount?.[id])
      ? settings.amount[id] : 1;
    for (const [pid, value] of Object.entries(motion.offset(t))) {
      out[pid] = (out[pid] || 0) + value * amount * smoothstep(weight);
    }
  }
  return out;
}

// 保存ループ用: 周期が4秒で割り切れない動きでも継ぎ目で跳ばないよう、
// 終端0.6秒で「周期の頭の値」へ滑らかに寄せる。開始値=終了値になる。
export const AUTO_LOOP_BLEND = 0.6;
export function autoOffsetsLoopAt(settings, t, cycle = 4) {
  const now = autoOffsetsAt(settings, t);
  const start = cycle - AUTO_LOOP_BLEND;
  if (t <= start) return now;
  const w = smoothstep((t - start) / AUTO_LOOP_BLEND);
  const head = autoOffsetsAt(settings, t - cycle);
  const out = {};
  for (const pid of new Set([...Object.keys(now), ...Object.keys(head)])) {
    out[pid] = (now[pid] || 0) * (1 - w) + (head[pid] || 0) * w;
  }
  return out;
}

function clamp(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

// 一から作るモデルでもスライダーが全部使えるよう、不足分だけ追加する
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

// カテゴリ／名前 → 連動。出力は「今の値＋ずれ」で作るので位置が跳ばない。
// カテゴリが付いていない一からのモデルでも、名前から拾って連動を作る。
const BIND_RULES = [
  [/(^|\s)体(\s|$)|body|胴/, "ParamBreath", "y", 0, -6, false],
  [/服|着物|kimono|dress|上半身/, "ParamBreath", "y", 0, -6, false],
  [/袖|sleeve/, "ParamBreath", "y", 0, -4, false],
  [/(^|\s)顔(\s|$)|face|頭|head/, "ParamAngleZ", "rotation", -4, 4, false],
  [/(^|\s)顔(\s|$)|face|頭|head/, "ParamAngleY", "y", -5, 7, false],
  [/(^|\s)顔(\s|$)|face|頭|head/, "ParamAngleX", "x", -6, 6, false],
  [/前髪|front.?hair|bangs/, "ParamAngleZ", "rotation", -5, 5, false],
  // 目・眉・鼻・口・頭飾りも頭と一緒に (首軸で) 傾く。体には付けない
  [/目|瞳|虹彩|まつ毛|白目|eye|iris|lash|眉|brow|鼻|nose|口|mouth|帽子|headwear|花飾り/, "ParamAngleZ", "rotation", -4, 4, false],
  [/目|瞳|虹彩|まつ毛|白目|eye|iris|lash|眉|brow|鼻|nose|口|mouth|帽子|headwear|花飾り/, "ParamAngleX", "x", -5, 5, false],
  [/目|瞳|虹彩|まつ毛|白目|eye|iris|lash|眉|brow|鼻|nose|口|mouth|帽子|headwear|花飾り/, "ParamAngleY", "y", -4, 5, false],
  [/前髪|front.?hair|bangs/, "ParamHairSway", "rotation", -3, 3, false],
  [/横髪|side.?hair/, "ParamHairSway", "rotation", -4, 4, false],
  [/後ろ髪|back.?hair/, "ParamHairSway", "rotation", -2.5, 2.5, false],
  [/後ろ髪|back.?hair/, "ParamAngleZ", "rotation", -3, 3, false],
  [/髪|hair/, "ParamHairSway", "rotation", -3, 3, false],
  [/虹彩|irides|iris|瞳/, "ParamEyeBallX", "x", -4, 4, false],
  [/虹彩|irides|iris|瞳/, "ParamEyeBallY", "y", -3, 3, false],
  [/耳|ear/, "ParamEar", "rotation", -7, 7, false],
  [/耳|ear/, "ParamAngleZ", "rotation", -5, 5, false],
  [/しっぽ|尻尾|tail/, "ParamTail", "rotation", -9, 9, false],
  [/しっぽ|尻尾|tail/, "ParamBreath", "rotation", -3, 3, false],
  [/(^|\s)体(\s|$)|body|胴/, "ParamBodyAngleX", "x", -4, 4, false]
];

export function isSmileEyePart(part) {
  const name = String(part?.name || "");
  return /^expression:smile[-_ ]?eye/.test(name) || /笑い目/.test(name);
}
export function isExpressionMouthPart(part, kind) {
  const name = String(part?.name || "");
  if (kind === "open") {
    return /^expression:open[-_ ]?mouth/.test(name) || /開き口/.test(name);
  }
  return /^expression:smile[-_ ]?mouth/.test(name) || /笑い口/.test(name);
}

// ---- 口パーツも表情差分の口も無いモデルへの自動生成 (?v=6900) ----
// 口が顔画像に焼き付いていると話す/笑うの駆動先が無く無反応になる。
// 話す/笑うをONにした時点で、不足している開き口・笑い口だけを
// 薄ピンクで自動生成する。既存パーツの削除・上書きはしない。
// 生成物は autoGenerated 印付き・普段は不透明度0で、
// ensureSliderBindings のクロスフェード連動で出す (OFFで元の顔に戻る)。

export function hasNormalMouthPart(state) {
  return (state.parts || []).some(part =>
    isMouthPart(part)
    && !String(part.name || "").startsWith("expression:")
    && !String(part.name || "").startsWith("region:"));
}

// 口の推定位置 (?v=7000 で精度改善):
// ガイド矩形 → 顔画像から焼き付き口の線を検出 → 両目の中央の下 →
// 最大パーツの顔下部目安。顔が横を向いていると両目中央は口より
// 横にずれるため、画像検出を優先する。

function eyeGeometry(state) {
  const parts = state.parts || [];
  const eyes = parts.filter(part => {
    const name = String(part.name || "");
    if (name.startsWith("region:") || name.startsWith("expression:")) {
      return false;
    }
    if (part.autoGenerated) return false;
    const text = `${part.category || ""} ${name}`.toLowerCase();
    return /まつ毛|虹彩|白目|eye|目|瞳|iris|lash/.test(text)
      && part.width > 0 && part.height > 0;
  }).sort((a, b) => b.width * b.height - a.width * a.height);
  const picked = [];
  for (const part of eyes) {
    const cx = part.x + part.width / 2;
    if (picked.some(q => Math.abs(q.x + q.width / 2 - cx)
        < Math.max(part.width, q.width) * 0.6)) continue;
    picked.push(part);
    if (picked.length >= 2) break;
  }
  if (!picked.length) return null;
  return {
    picked,
    cx: picked.reduce((s, p) => s + p.x + p.width / 2, 0) / picked.length,
    eyeBottom: Math.max(...picked.map(p => p.y + p.height)),
    eyeW: picked.reduce((s, p) => s + p.width, 0) / picked.length,
    eyeH: picked.reduce((s, p) => s + p.height, 0) / picked.length
  };
}

// 切り取った探索範囲の画素から、焼き付き口らしい
// 「小さく横長の暗い/赤みのある線」を探す (純粋関数・テスト可能)。
// 戻り値は範囲内の座標 {x,y,w,h,cx,cy} か null。
export function detectMouthLineInPixels(data, w, h) {
  if (!data || w < 8 || h < 8) return null;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    if (a < 180) continue;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    // 肌 (明るい) と黒髪 (暗くて無彩色) は口ではない
    if (lum > 190) continue;
    if (lum < 55 && sat < 0.25) continue;
    // 口の線は茶・赤茶・ピンク寄り (青緑寄りは除外)
    if (b > r + 12) continue;
    mask[i] = 1;
  }
  const seen = new Uint8Array(w * h);
  let best = null;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || seen[start]) continue;
    // 連結成分 (4方向)
    const stack = [start];
    seen[start] = 1;
    let count = 0, minX = w, maxX = 0, minY = h, maxY = 0;
    while (stack.length) {
      const idx = stack.pop();
      const px = idx % w, py = (idx / w) | 0;
      count++;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      const nb = [idx - 1, idx + 1, idx - w, idx + w];
      for (const n of nb) {
        if (n < 0 || n >= w * h || seen[n] || !mask[n]) continue;
        if (Math.abs((n % w) - px) > 1) continue; // 行の折り返し防止
        seen[n] = 1;
        stack.push(n);
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (bw < 4 || bw > w * 0.8) continue;
    if (bh > Math.max(8, bw * 0.6)) continue;
    if (bw / Math.max(1, bh) < 1.4) continue;
    if (count < bw * 0.35) continue;
    const cx = minX + bw / 2, cy = minY + bh / 2;
    // 横長で、探索範囲の中央寄り・中段にあるものを優先
    const score = bw
      - Math.abs(cx - w / 2) * 0.3
      - Math.abs(cy - h * 0.52) * 0.3;
    if (!best || score > best.score) {
      best = { x: minX, y: minY, w: bw, h: bh, cx, cy, score };
    }
  }
  if (!best) return null;
  const { score, ...rect } = best;
  return rect;
}

// 顔らしいパーツの画像を探索範囲で切り取り、焼き付き口を検出する。
function detectBakedMouthRect(state, eye) {
  if (typeof document === "undefined" || !eye) return null;
  const box = {
    x0: eye.cx - eye.eyeW * 2.3,
    x1: eye.cx + eye.eyeW * 2.3,
    y0: eye.eyeBottom - eye.eyeH * 0.15,
    y1: eye.eyeBottom + eye.eyeH * 3.1
  };
  const boxW = box.x1 - box.x0, boxH = box.y1 - box.y0;
  if (!(boxW > 8 && boxH > 8)) return null;
  const candidates = (state.parts || []).filter(part => {
    const name = String(part.name || "");
    if (!part.image || part.autoGenerated) return false;
    if (name.startsWith("region:") || name.startsWith("expression:")) {
      return false;
    }
    const text = `${part.category || ""} ${name}`.toLowerCase();
    if (/髪|hair|まつ毛|虹彩|白目|eye|瞳|iris|lash|眉|brow|耳|ear/.test(text)) {
      return false;
    }
    if (Math.abs(part.rotation || 0) > 12) return false;
    return part.x < box.x1 && part.x + part.width > box.x0
      && part.y < box.y1 && part.y + part.height > box.y0;
  }).sort((a, b) => {
    const faceScore = p =>
      /顔|face|肌|skin|頭|head/.test(`${p.category || ""} ${p.name || ""}`)
        ? 1 : 0;
    return faceScore(b) - faceScore(a)
      || b.width * b.height - a.width * a.height;
  }).slice(0, 5);
  const scale = Math.min(1, 340 / boxW);
  const cw = Math.max(8, Math.round(boxW * scale));
  const ch = Math.max(8, Math.round(boxH * scale));
  for (const part of candidates) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = cw; canvas.height = ch;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) continue;
      ctx.drawImage(part.image,
        (part.x - box.x0) * scale, (part.y - box.y0) * scale,
        part.width * scale, part.height * scale);
      const img = ctx.getImageData(0, 0, cw, ch);
      const found = detectMouthLineInPixels(img.data, cw, ch);
      if (!found) continue;
      const cx = box.x0 + found.cx / scale;
      const cy = box.y0 + found.cy / scale;
      const w = Math.max(found.w / scale, eye.eyeW * 0.55);
      const h = Math.max(found.h / scale * 1.7, eye.eyeH * 0.30);
      return { x: cx - w / 2, y: cy - h / 2, w, h, detected: true };
    } catch { /* 読めない画像は次の候補へ */ }
  }
  return null;
}

function eyeBasedMouthRect(eye, dropRatio) {
  const w = Math.max(18, eye.eyeW * 0.85);
  const h = Math.max(10, eye.eyeH * 0.55);
  const cy = eye.eyeBottom + eye.eyeH * dropRatio;
  return { x: eye.cx - w / 2, y: cy - h / 2, w, h };
}

// ?v=6900 の旧推定 (再配置してよいかの判定にだけ使う)
function legacyMouthRect(state) {
  const eye = eyeGeometry(state);
  return eye ? eyeBasedMouthRect(eye, 1.15) : null;
}

export function estimateMouthRect(state) {
  const parts = state.parts || [];
  const eye = eyeGeometry(state);
  // ?v=7100: 画素検出を最優先。ガイド矩形 (region:mouth) は
  // ずれていても従来は検出より優先され、口が右下に浮く原因だった。
  if (eye) {
    const detected = detectBakedMouthRect(state, eye);
    if (detected) return detected;
  }
  const guide = parts.find(p => p.name === "region:mouth");
  if (guide && guide.width > 0 && guide.height > 0) {
    // ガイドは目の下・中央付近にあるときだけ信じる
    const gcx = guide.x + guide.width / 2;
    const gcy = guide.y + guide.height / 2;
    const plausible = !eye
      || (Math.abs(gcx - eye.cx) <= eye.eyeW * 1.6
        && gcy > eye.eyeBottom - eye.eyeH * 0.3
        && gcy < eye.eyeBottom + eye.eyeH * 3.2);
    if (plausible) {
      return { x: guide.x, y: guide.y, w: guide.width, h: guide.height,
        source: "guide" };
    }
  }
  if (eye) {
    // 検出できない場合は目の下。旧来 (1.15) より少し上寄せ
    return eyeBasedMouthRect(eye, 0.92);
  }
  const base = [...parts]
    .filter(p => p.image && !String(p.name || "").startsWith("region:")
      && !String(p.name || "").startsWith("expression:"))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!base) return null;
  return {
    x: base.x + base.width * 0.45, y: base.y + base.height * 0.30,
    w: base.width * 0.10, h: base.height * 0.04
  };
}

function drawAutoMouthCanvas(kind) {
  const canvas = document.createElement("canvas");
  canvas.width = 240; canvas.height = 160;
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  if (kind === "open") {
    // 薄ピンクの開き口 (怖くならない色)。焼き付きの閉じ口を覆う大きさ
    ctx.fillStyle = "rgba(232,150,160,.97)";
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w * 0.30, h * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(247,190,198,.97)"; // 舌
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2 + h * 0.14, w * 0.19, h * 0.15,
      0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(205,125,140,.95)"; // 上唇
    ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(w / 2 - w * 0.30, h / 2 - h * 0.10);
    ctx.quadraticCurveTo(w / 2, h / 2 - h * 0.42,
      w / 2 + w * 0.30, h / 2 - h * 0.10);
    ctx.stroke();
  } else {
    // 笑い口: 薄ピンクの弧＋下側の淡い塗りで焼き付き口を覆う
    ctx.fillStyle = "rgba(244,190,198,.92)";
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * 0.38);
    ctx.quadraticCurveTo(w / 2, h * 0.86, w * 0.84, h * 0.38);
    ctx.quadraticCurveTo(w / 2, h * 0.58, w * 0.16, h * 0.38);
    ctx.fill();
    ctx.strokeStyle = "rgba(205,125,140,.95)";
    ctx.lineWidth = 8; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * 0.38);
    ctx.quadraticCurveTo(w / 2, h * 0.86, w * 0.84, h * 0.38);
    ctx.stroke();
  }
  return canvas;
}

// 不足している表情口だけ作る。戻り値は作った数。
// 通常の口があるモデルでは何もしない。
// 既存の自動生成口 (?v=6900) は、手で動かされていなければ
// 新しい推定位置へ寄せ直す (?v=7000)。
export function ensureAutoMouthParts(state) {
  if (typeof document === "undefined") return 0;
  if (!Array.isArray(state.parts) || !state.parts.length) return 0;
  if (hasNormalMouthPart(state)) return 0;
  const missing = ["open", "smile"].filter(kind =>
    !(state.parts || []).some(part => isExpressionMouthPart(part, kind)));
  const rect = estimateMouthRect(state);
  if (!rect) return 0;
  const rectCx = rect.x + rect.w / 2;
  const rectCy = rect.y + rect.h / 2;
  let moved = 0;
  const legacy = legacyMouthRect(state);
  for (const part of state.parts) {
    if (part.autoGenerated !== "mouth-fix") continue;
    // ?v=8000: 🔒固定中の自動生成口は再配置しない
    // (生成位置の記録 autoMouthPos も書き換えない)。
    if (part.locked) continue;
    if (!isExpressionMouthPart(part, "open")
        && !isExpressionMouthPart(part, "smile")) continue;
    let untouched;
    if (part.autoMouthPos
        && Number.isFinite(part.autoMouthPos.x)
        && Number.isFinite(part.autoMouthPos.y)) {
      // 生成位置の記録と一致 = 手で動かされていない
      untouched = Math.abs(part.x - part.autoMouthPos.x) <= 1.5
        && Math.abs(part.y - part.autoMouthPos.y) <= 1.5;
    } else if (legacy) {
      // ?v=6900 生成分: 旧推定の中心付近にあれば未調整とみなす
      const tol = Math.max(8, part.width * 0.7);
      untouched = Math.abs(part.x + part.width / 2
          - (legacy.x + legacy.w / 2)) <= tol
        && Math.abs(part.y + part.height / 2
          - (legacy.y + legacy.h / 2)) <= tol;
    } else {
      untouched = false;
    }
    if (!untouched) continue;
    const nx = rectCx - part.width / 2;
    const ny = rectCy - part.height / 2;
    if (Math.abs(nx - part.x) > 0.5 || Math.abs(ny - part.y) > 0.5) {
      part.x = nx;
      part.y = ny;
      moved++;
    }
    part.autoMouthPos = { x: part.x, y: part.y };
    part.autoMouthEst = { cx: rectCx, cy: rectCy,
      source: rect.source || (rect.detected ? "detect" : "eye") };
  }
  if (!missing.length) {
    if (moved) {
      state.refreshPartList?.();
      state.requestRender?.();
    }
    return 0;
  }
  if (!state.partManager) state.partManager = { nextId: 1 };
  let nextId = Math.max(
    Number(state.partManager.nextId) || 1,
    ...state.parts.map(p =>
      Number(String(p.id).match(/part_(\d+)/)?.[1] || 0) + 1));
  const dispW = Math.max(28, rect.w * 1.5);
  const dispH = Math.max(20, rect.h * 2.4);
  let made = 0;
  for (const kind of missing) {
    const part = {
      id: `part_${nextId++}`,
      name: kind === "open"
        ? "expression:open-mouth-mouth" : "expression:smile-mouth",
      image: drawAutoMouthCanvas(kind),
      x: rect.x + rect.w / 2 - dispW / 2,
      y: rect.y + rect.h / 2 - dispH / 2,
      width: dispW, height: dispH,
      rotation: 0, scaleX: 1, scaleY: 1,
      visible: false, locked: false, opacity: 0,
      brightness: 0, contrast: 0, saturation: 0, hue: 0,
      parentId: null, meshId: null, deformerIds: [],
      category: "口",
      autoGenerated: "mouth-fix",
      // 生成位置の記録。手で動かされたら再配置の対象から外れる
      autoMouthPos: {
        x: rect.x + rect.w / 2 - dispW / 2,
        y: rect.y + rect.h / 2 - dispH / 2
      },
      autoExpression: true,
      expressionCrossfade: true,
      createdAt: Date.now()
    };
    state.parts.push(part);
    made++;
  }
  state.partManager.nextId = nextId;
  if (made) {
    state.refreshPartList?.();
    state.requestRender?.();
  }
  return made;
}

// 笑い目は早めに不透明になり、元の目は早めに消える。
// 中間で両方が半透明になって矩形・元の目が透ける時間を短くする。
// 既存連動の入力範囲だけを寄せ、パーツや保存形式は消さない。
function normalizeSmileBindings(state) {
  for (const binding of state.bindings || []) {
    if (binding.parameterId !== "ParamEyeSmile"
        || binding.property !== "opacity") continue;
    const part = (state.parts || []).find(p => p.id === binding.targetId);
    if (!part || part.locked) continue;
    if (isSmileEyePart(part)) {
      binding.inputMin = 0; binding.inputMax = 0.65;
      binding.outputMin = 0; binding.outputMax = 1;
    } else if (!String(part.name || "").startsWith("expression:")) {
      binding.inputMin = 0; binding.inputMax = 0.55;
      if (!(binding.outputMin >= 0 && binding.outputMin <= 1)) {
        binding.outputMin = 1;
      }
      binding.outputMax = 0;
    }
  }
}

export function ensureSliderBindings(state) {
  ensureSliderParams(state);
  // 口=上唇固定 / 目=下まぶた固定 / 頭=首軸。体へ漏れた顔連動は外す
  repairRig(state);
  if (!Array.isArray(state.bindings)) state.bindings = [];
  let nextId = Math.max(0, ...state.bindings.map(
    b => Number(String(b.id).match(/binding_(\d+)/)?.[1] || 0))) + 1;
  let added = 0;
  const add = (part, parameterId, property, dMin, dMax, ratio) => {
    // 🔒固定中のパーツには自動で連動を付けない
    if (part.locked) return;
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
    const text = `${part.category || ""} ${part.name || ""}`.toLowerCase();
    for (const [pattern, pid, prop, dMin, dMax, ratio] of BIND_RULES) {
      // 顔の傾きは頭だけ。体パーツには絶対に付けない
      if (["ParamAngleZ", "ParamAngleX", "ParamAngleY"].includes(pid)
          && !isHeadPart(part)) continue;
      if (pattern.test(text)) add(part, pid, prop, dMin, dMax, ratio);
    }
    const side = sideOf(part);
    if (/まつ毛|虹彩|白目|eye|目|瞳|irides|iris|lash/.test(text)) {
      if (side !== "r") add(part, "ParamEyeLOpen", "scaleY", 0.05, 1, true);
      if (side !== "l") add(part, "ParamEyeROpen", "scaleY", 0.05, 1, true);
    }
    if (/眉|brow/.test(text)) {
      if (side !== "r") add(part, "ParamBrowLY", "y", 4, -4, false);
      if (side !== "l") add(part, "ParamBrowRY", "y", 4, -4, false);
    }
  }
  // ---- 口: 部位別連動 (共通アンカー前提。上下がバラけない) ----
  const mouthAnchor = mouthGroupAnchor(state);
  const groupH = mouthAnchor?.height || 20;
  for (const part of state.parts || []) {
    const name = String(part.name || "");
    if (name.startsWith("region:") || name.startsWith("expression:")) continue;
    const text = `${part.category || ""} ${name}`.toLowerCase();
    if (!isMouthPart(part)) continue;
    const role = mouthRole(part);
    const [lo, hi] = MOUTH_OPEN_SCALE[role];
    add(part, "ParamMouthOpenY", "scaleY", lo, hi, true);
    const formX = { upper: [0.98, 1.06], lower: [0.96, 1.08],
      corner: [1, 1.04], inner: [0.96, 1.06], mouth: [0.96, 1.1] }[role];
    // ParamMouthForm は -1〜1。add は min→max の出力として作る
    add(part, "ParamMouthForm", "scaleX", formX[0], formX[1], true);
    if (role === "lower") {
      // 下唇だけ小さく下へ (上唇は固定)。口全体の高さ基準
      add(part, "ParamMouthOpenY", "y", 0, groupH * 0.22, false);
    }
    if (role === "corner") {
      add(part, "ParamMouthOpenY", "y", 0, groupH * 0.06, false);
      // 笑うと口角が上がる (Form -1→1 で下→上)
      add(part, "ParamMouthForm", "y", groupH * 0.1, -groupH * 0.12, false);
    }
  }
  // ---- 笑顔: 笑い目素材があればクロスフェード、無ければ眉・虹彩だけ ----
  const smileEyes = (state.parts || []).filter(part =>
    isSmileEyePart(part));
  if (smileEyes.length) {
    for (const part of smileEyes) {
      // 普段は不透明度0 (描画側も opacity>0 のときだけ描く)。
      // add は「今の値＋ずれ」なので絶対値になるよう逆算する
      const baseOpacity = Number.isFinite(part.opacity) ? part.opacity : 1;
      add(part, "ParamEyeSmile", "opacity",
        -baseOpacity, 1 - baseOpacity, false);
    }
    for (const part of state.parts || []) {
      const name = String(part.name || "");
      if (name.startsWith("region:") || name.startsWith("expression:")) continue;
      const text = `${part.category || ""} ${name}`.toLowerCase();
      if (/眉|brow/.test(text)) continue;
      if (/まつ毛|虹彩|白目|eye|目|瞳|irides|iris|lash/.test(text)) {
        const baseOpacity = Number.isFinite(part.opacity) ? part.opacity : 1;
        add(part, "ParamEyeSmile", "opacity", 0, -baseOpacity, false);
      }
    }
  }
  for (const part of state.parts || []) {
    const name = String(part.name || "");
    if (name.startsWith("region:") || name.startsWith("expression:")) continue;
    const text = `${part.category || ""} ${name}`.toLowerCase();
    if (/眉|brow/.test(text)) {
      add(part, "ParamEyeSmile", "y", 0, -3, false);
    } else if (!smileEyes.length && /虹彩|irides|iris|瞳/.test(text)) {
      // 素材なしの代替: 虹彩が少し上がるだけ (目を壊さない)
      add(part, "ParamEyeSmile", "y", 0, -2, false);
    }
  }
  // ---- 口連動の修復: 無効化・出力が潰れた既存連動だけ直す ----
  // (手調整の正常な範囲は上書きしない)
  for (const part of state.parts || []) {
    const name = String(part.name || "");
    if (name.startsWith("region:") || name.startsWith("expression:")) continue;
    if (!isMouthPart(part) || part.locked) continue;
    if (!Number.isFinite(part.scaleY)) part.scaleY = 1;
    if (!Number.isFinite(part.scaleX)) part.scaleX = 1;
    for (const binding of state.bindings) {
      if (binding.targetId !== part.id
          || binding.parameterId !== "ParamMouthOpenY"
          || binding.property !== "scaleY") continue;
      const degenerate = !(binding.inputMax > binding.inputMin)
        || Math.abs((binding.outputMax ?? 0) - (binding.outputMin ?? 0)) < 0.05;
      if (degenerate) {
        const [lo, hi] = MOUTH_OPEN_SCALE[mouthRole(part)];
        const base = Math.abs(part.scaleY) || 1;
        binding.inputMin = 0; binding.inputMax = 1;
        binding.outputMin = base * lo; binding.outputMax = base * hi;
      }
      if (binding.enabled === false && degenerate) binding.enabled = true;
    }
  }
  // ---- 通常の口パーツが無いモデル: 表情差分の開き口/笑い口で代用 ----
  // 口が顔画像に焼き付いていると話す/笑うが無反応になるため、
  // 差分素材を不透明度クロスフェードで出す (既存連動は上書きしない)。
  const hasNormalMouth = (state.parts || []).some(part =>
    isMouthPart(part)
    && !String(part.name || "").startsWith("expression:")
    && !String(part.name || "").startsWith("region:"));
  if (!hasNormalMouth) {
    for (const part of state.parts || []) {
      const kind = isExpressionMouthPart(part, "open") ? "open"
        : isExpressionMouthPart(part, "smile") ? "smile" : null;
      if (!kind || part.locked) continue;
      const pid = kind === "open" ? "ParamMouthOpenY" : "ParamMouthForm";
      const existed = state.bindings.some(b => b.targetId === part.id
        && b.parameterId === pid && b.property === "opacity");
      part.expressionCrossfade = true;
      if (!existed) {
        if (!Number.isFinite(part.opacity)) part.opacity = 1;
        const baseOpacity = part.opacity;
        add(part, pid, "opacity", -baseOpacity, 1 - baseOpacity, false);
        // 笑い口は ParamMouthForm が 0 のとき不透明度0、+で1になるよう
        // 入力範囲を寄せる (自動生成口は生成時 opacity=0 のため、
        // そのままだと基準値で半透明に残ってしまう)
        const created = state.bindings.find(b => b.targetId === part.id
          && b.parameterId === pid && b.property === "opacity");
        if (created) {
          created.inputMin = 0;
          // 早めに不透明になって動きが見えるように (?v=7100)
          created.inputMax = kind === "open" ? 0.65 : 0.8;
          created.outputMin = 0; created.outputMax = 1;
        }
        // パラメータが基準値の間は出さない (初回表示で浮かない)
        const param = state.parameters.find(q => q.id === pid);
        if (!param || Math.abs(param.value - param.min) < 0.01
            || (pid === "ParamMouthForm" && Math.abs(param.value) < 0.01)) {
          part.opacity = 0;
        }
      }
    }
  }
  // ?v=7100: 自動生成口の既存連動も振幅を上げる。
  // 不透明度は早めに最大へ、開き口は縦・笑い口は横にも動かす。
  if (!hasNormalMouth) {
    for (const part of state.parts || []) {
      if (part.autoGenerated !== "mouth-fix" || part.locked) continue;
      const kind = isExpressionMouthPart(part, "open") ? "open"
        : isExpressionMouthPart(part, "smile") ? "smile" : null;
      if (!kind) continue;
      const pid = kind === "open" ? "ParamMouthOpenY" : "ParamMouthForm";
      for (const b of state.bindings) {
        if (b.targetId === part.id && b.parameterId === pid
            && b.property === "opacity"
            && b.outputMin === 0 && b.outputMax === 1
            && b.inputMax > 0.8) {
          b.inputMax = kind === "open" ? 0.65 : 0.8;
        }
      }
      const prop = kind === "open" ? "scaleY" : "scaleX";
      const hasScale = state.bindings.some(b => b.targetId === part.id
        && b.parameterId === pid && b.property === prop);
      if (!hasScale) {
        if (!Number.isFinite(part[prop])) part[prop] = 1;
        const base = Math.abs(part[prop]) || 1;
        const [lo, hi] = kind === "open" ? [0.55, 1.3] : [0.88, 1.14];
        add(part, pid, prop, base * lo - base, base * hi - base, false);
        const created = state.bindings.find(b => b.targetId === part.id
          && b.parameterId === pid && b.property === prop);
        if (created) {
          created.inputMin = 0; created.inputMax = 1;
          created.outputMin = base * lo; created.outputMax = base * hi;
        }
      }
    }
  }
  // 笑い目素材もクロスフェード表示の対象として印を付ける
  for (const part of smileEyes) {
    if (!part.locked) part.expressionCrossfade = true;
  }
  normalizeSmileBindings(state);
  // 口の表情差分 (驚き口など) が縦に伸びすぎないよう頭打ち (?v=7600)。
  // 範囲内の手調整はそのまま。
  clampMouthExpressionBindings(state);
  return added;
}

// スライダー1本を動かす（パラメータ→連動→再描画）。その場で動く。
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

// ---------- 自動の動きを保存・書き出し用に書き込む ----------
// ユーザーは記録しない。設定が変わるたびに「スライダー動き」
// アニメーションへ自動で書き直すので、保存・書き出し・チャット再生でも
// 同じ動きになる。他のアニメーションやパーツのトラックには触らない。

const AUTO_ANIMATION_NAME = "スライダー動き";
const AUTO_CYCLE = 4;

export function findAutoAnimation(state) {
  return (state.animations || []).find(
    a => a.name === AUTO_ANIMATION_NAME) || null;
}

export function buildAutoAnimation(state, settings, base) {
  ensureSliderBindings(state);
  if (!Array.isArray(state.animations)) state.animations = [];
  if (!state.animationManager) {
    state.animationManager = {
      nextId: 1, selectedAnimationId: null,
      currentTime: 0, duration: AUTO_CYCLE, playing: false, loop: true
    };
  }
  if (!Number.isFinite(state.animationManager.nextId)) {
    state.animationManager.nextId = state.animations.length + 1;
  }
  const speed = clamp(settings?.speed ?? 1, 0.25, 2);
  const duration = AUTO_CYCLE / speed;
  let animation = findAutoAnimation(state);
  if (!animation) {
    animation = createAnimation(state, {
      name: AUTO_ANIMATION_NAME, duration, loop: true
    });
  }
  animation.duration = duration;
  animation.loop = true;
  selectAnimation(state, animation.id);

  const affected = new Set(animation.sliderAuto?.params || []);
  const enabledParams = new Set();
  for (let i = 0; i <= 80; i++) {
    for (const pid of Object.keys(
      autoOffsetsLoopAt(settings, AUTO_CYCLE * i / 80, AUTO_CYCLE))) {
      enabledParams.add(pid);
    }
  }
  for (const pid of enabledParams) affected.add(pid);

  animation.tracks = (animation.tracks || []).filter(
    track => !(track.targetType !== "part"
      && affected.has(track.parameterId)));

  let keyframes = 0;
  for (const pid of enabledParams) {
    const def = SLIDER_PARAMS.find(d => d.id === pid);
    const parameter = state.parameters.find(p => p.id === pid);
    if (!parameter) continue;
    const baseValue = Number.isFinite(base?.[pid])
      ? base[pid] : (def ? def.def : parameter.value);
    const track = createTrack(state, animation.id, pid);
    if (!track) continue;
    for (let i = 0; i <= 80; i++) {
      const cycleT = AUTO_CYCLE * i / 80;
      const value = clamp(
        baseValue + (autoOffsetsLoopAt(settings, cycleT, AUTO_CYCLE)[pid] || 0),
        parameter.min, parameter.max);
      if (addKeyframe(
        state, animation.id, track.id, duration * i / 80, value)) {
        keyframes++;
      }
    }
  }
  animation.sliderAuto = {
    enabled: { ...settings.enabled },
    amount: { ...settings.amount },
    speed,
    base: { ...base },
    params: [...enabledParams]
  };
  state.requestTimelineRender?.();
  return { animation, keyframes };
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

  ensureSliderBindings(state);

  const settings = defaultAutoSettings();
  const base = {};
  for (const def of SLIDER_PARAMS) {
    const parameter = state.parameters.find(p => p.id === def.id);
    base[def.id] = parameter ? parameter.value : def.def;
  }
  let lastWritten = "";
  let rafId = null;
  let startAt = null;
  // 動作ごとの重み（0〜1）。ON/OFFは約0.4秒で滑らかに遷移する
  const weights = {};
  for (const id of Object.keys(AUTO_MOTIONS)) weights[id] = 0;
  let lastTickAt = null;
  const FADE_SECONDS = 0.4;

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

  const autoRows = Object.entries(AUTO_MOTIONS).map(([id, motion]) => `
    <div style="display:grid;grid-template-columns:118px 1fr 44px;
      align-items:center;gap:8px;min-height:48px;font-size:13px">
      <button type="button" data-auto-toggle="${id}" aria-pressed="false"
        style="min-height:44px;padding:0 6px">${motion.label} OFF</button>
      <input type="range" data-auto-amount="${id}"
        min="0" max="1.5" step="0.05" value="1"
        aria-label="${motion.label}の量" style="width:100%;height:36px">
      <output data-auto-amount-out="${id}">100%</output>
    </div>`).join("");

  section.innerHTML = `
    <div class="panel-title">🎚️ スライダーで動き作り</div>
    <p style="font-size:12px;opacity:.85;margin:6px 0">
      記録ボタンもタイムラインもありません。
      スライダーを動かすと、その場でキャラが動きます。
      一から作るモデルでも、必要な連動は自動で用意されます。</p>
    <strong style="font-size:13px">🤖 自動で動く（ONで動き続ける）</strong>
    <div data-auto>${autoRows}</div>
    <label style="display:grid;grid-template-columns:104px 1fr 44px;
      align-items:center;gap:8px;min-height:44px;font-size:13px">
      <span>自動の速さ</span>
      <input type="range" data-auto-speed min="0.25" max="2" step="0.25"
        value="1" aria-label="自動の動きの速さ"
        style="width:100%;height:36px">
      <output data-auto-speed-out>1倍</output>
    </label>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
      <button type="button" data-all-idle
        style="min-height:48px;padding:0 14px;font-weight:700">
        ✨ 自然な待機（呼吸＋まばたき＋髪＋しっぽ）</button>
      <button type="button" data-reset
        style="min-height:48px;padding:0 14px">↺ 全部ゼロに戻す</button>
    </div>
    <strong style="font-size:13px">🎚️ スライダー（動かすとその場で動く）</strong>
    <div data-sliders>${sliderRows}</div>
    <div data-extra-params></div>
    <div style="border-top:1px solid #e5c3d4;margin-top:10px;padding-top:10px">
      <strong style="font-size:13px">🧩 パーツごとのスライダー</strong>
      <label style="display:block;font-size:13px;margin:8px 0">パーツ
        <select data-part-select style="width:100%;min-height:44px;margin-top:4px"></select>
      </label>
      <div data-part-sliders></div>
    </div>`;

  const host = document.querySelector(".left-panel");
  if (host) host.appendChild(section);
  else document.body.appendChild(section);

  const esc = text => String(text ?? "").replace(/[&<>"]/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function anyAutoOn() {
    return Object.values(settings.enabled).some(Boolean);
  }

    function applyLive(now = performance.now()) {
    if (startAt === null) startAt = now;
    const dt = lastTickAt === null
      ? 0 : Math.min(0.1, Math.max(0, (now - lastTickAt) / 1000));
    lastTickAt = now;
    for (const id of Object.keys(AUTO_MOTIONS)) {
      const target = settings.enabled[id] ? 1 : 0;
      const step = dt / FADE_SECONDS;
      weights[id] = target > weights[id]
        ? Math.min(target, weights[id] + step)
        : Math.max(target, weights[id] - step);
    }
    const t = (now - startAt) / 1000 * settings.speed;
    const offsets = autoOffsetsAt(settings, t, weights);

    // 自動動作に関係する全パラメータを毎回更新する
    // OFFになった動きの古い値も基準値に戻す
    // まばたき二重駆動防止: スライダー側のまばたき/笑うが動いていない間、
    // 自動まばたきONなら目のパラメータは自動まばたきだけが書く
    const eyeOwnedByAutoBlink = state.autoBlink?.isEnabled?.()
      && weights.blink <= 0.001 && weights.smile <= 0.001;
    for (const def of SLIDER_PARAMS) {
      if (eyeOwnedByAutoBlink
        && (def.id === "ParamEyeLOpen" || def.id === "ParamEyeROpen")) {
        continue;
      }
      const offset = offsets[def.id] || 0;

      applySliderValue(
        state,
        def.id,
        base[def.id] + offset
      );
    }
  }

  function restoreBase() {
    // 自動まばたきが目を駆動中は目を基準へ戻さない（急に開くのを防ぐ）
    const skipEyes = state.autoBlink?.isEnabled?.()
      && weights.blink <= 0.001 && weights.smile <= 0.001;
    for (const def of SLIDER_PARAMS) {
      if (skipEyes
        && (def.id === "ParamEyeLOpen" || def.id === "ParamEyeROpen")) {
        continue;
      }
      applySliderValue(state, def.id, base[def.id]);
    }
  }

  function anyWeight() {
    return Object.values(weights).some(w => w > 0);
  }
  function startLoop() {
    if (rafId !== null || (!anyAutoOn() && !anyWeight())) return;
    const tick = now => {
      rafId = null;
      applyLive(now);
      if (!anyAutoOn() && !anyWeight()) {
        restoreBase();
        startAt = null;
        lastTickAt = null;
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    startAt = null;
    lastTickAt = null;
    for (const id of Object.keys(weights)) weights[id] = 0;
    restoreBase();
  }

function cancelLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
  }

  rafId = null;
  startAt = null;
  lastTickAt = null;
}
  
  function rebuild() {
    const result = buildAutoAnimation(state, settings, base);
    lastWritten = JSON.stringify(result.animation.sliderAuto);
    return result;
  }

  function syncSliders() {
    for (const def of SLIDER_PARAMS) {
      const input = section.querySelector(`[data-param="${def.id}"]`);
      const out = section.querySelector(`[data-out="${def.id}"]`);
      if (input) input.value = base[def.id];
      if (out) {
        out.textContent = Math.round(
          (base[def.id] - def.min) / (def.max - def.min) * 100) + "%";
      }
    }
  }

  function syncAuto() {
    for (const [id, motion] of Object.entries(AUTO_MOTIONS)) {
      const button = section.querySelector(`[data-auto-toggle="${id}"]`);
      const amount = section.querySelector(`[data-auto-amount="${id}"]`);
      const out = section.querySelector(`[data-auto-amount-out="${id}"]`);
      const on = !!settings.enabled[id];
      if (button) {
        button.textContent = `${motion.label} ${on ? "ON" : "OFF"}`;
        button.setAttribute("aria-pressed", String(on));
        button.style.background = on ? "#ffd7e8" : "";
        button.style.fontWeight = on ? "700" : "";
      }
      if (amount) amount.value = settings.amount[id] ?? 1;
      if (out) {
        out.textContent = Math.round((settings.amount[id] ?? 1) * 100) + "%";
      }
    }
    const speed = section.querySelector("[data-auto-speed]");
    const speedOut = section.querySelector("[data-auto-speed-out]");
    if (speed) speed.value = settings.speed;
    if (speedOut) speedOut.textContent = `${settings.speed}倍`;
  }

  function loadSavedIfChanged(force = false) {
  if (force) cancelLoop();

  const animation = findAutoAnimation(state);
  const saved = animation?.sliderAuto;
  const text = saved
    ? JSON.stringify(saved)
    : "__no_slider_auto__";

  if (!force && text === lastWritten) return;

  lastWritten = text;

  const defaults = defaultAutoSettings();

  for (const id of Object.keys(AUTO_MOTIONS)) {
    settings.enabled[id] = !!saved?.enabled?.[id];

    settings.amount[id] = Number.isFinite(saved?.amount?.[id])
      ? saved.amount[id]
      : defaults.amount[id];
  }

  settings.speed = clamp(saved?.speed ?? 1, 0.25, 2);

  for (const def of SLIDER_PARAMS) {
    const parameter = (state.parameters || []).find(
      item => item.id === def.id
    );

    const current = Number.isFinite(parameter?.value)
      ? parameter.value
      : def.def;

    base[def.id] = Number.isFinite(saved?.base?.[def.id])
      ? clamp(saved.base[def.id], def.min, def.max)
      : clamp(current, def.min, def.max);
  }

  if (saved) {
    ensureSliderBindings(state);
    restoreBase();
  }

  for (const id of Object.keys(AUTO_MOTIONS)) {
    weights[id] = settings.enabled[id] ? 1 : 0;
  }
  syncSliders();
  syncAuto();

  if (anyAutoOn()) {
    startLoop();
  } else {
    cancelLoop();
  }
}

  const PART_SLIDERS = [
    { key: "open", label: "開閉（目・口）", min: 0, max: 150, unit: "%",
      get: part => Math.round(scaleYToOpenPercent(part)),
      set: (part, v) => { part.scaleY = openRatioToScaleY(part, v); } },
    { key: "scaleX", label: "横の大きさ", min: 5, max: 300, unit: "%",
      get: part => Math.round(Math.abs(part.scaleX ?? 1) * 100),
      set: (part, v) => {
        part.scaleX = ((part.scaleX ?? 1) < 0 ? -1 : 1) * v / 100; } },
    { key: "scaleY", label: "縦の大きさ", min: 5, max: 300, unit: "%",
      get: part => Math.round(Math.abs(part.scaleY ?? 1) * 100),
      set: (part, v) => {
        part.scaleY = ((part.scaleY ?? 1) < 0 ? -1 : 1) * v / 100;
        part.openScaleY = Math.abs(part.scaleY); } },
    { key: "opacity", label: "不透明度", min: 0, max: 100, unit: "%",
      get: part => Math.round((part.opacity ?? 1) * 100),
      set: (part, v) => { part.opacity = v / 100; } },
    { key: "rotation", label: "回転", min: -180, max: 180, unit: "°",
      get: part => Math.round(part.rotation || 0),
      set: (part, v) => { part.rotation = v; } },
    { key: "x", label: "位置 ←→", min: -400, max: 400, unit: "",
      get: part => Math.round(part.x || 0),
      set: (part, v) => { part.x = v; } },
    { key: "y", label: "位置 ↑↓", min: -400, max: 400, unit: "",
      get: part => Math.round(part.y || 0),
      set: (part, v) => { part.y = v; } }
  ];

  function currentPart() {
    const select = section.querySelector("[data-part-select]");
    return (state.parts || []).find(part => part.id === select?.value)
      || (state.parts || []).find(part => part.id === state.selectedPartId)
      || (state.parts || [])[0] || null;
  }

  function renderPartSliders() {
    const select = section.querySelector("[data-part-select]");
    const hostEl = section.querySelector("[data-part-sliders]");
    if (!select || !hostEl) return;
    const parts = (state.parts || []).filter(part => part.image);
    const part = currentPart();
    select.innerHTML = parts.map(item =>
      `<option value="${esc(item.id)}"${part && item.id === part.id
        ? " selected" : ""}>${esc(item.name || "パーツ")}</option>`).join("");
    hostEl.innerHTML = part ? PART_SLIDERS.map(slider => `
      <label style="display:grid;grid-template-columns:104px 1fr 44px;
        align-items:center;gap:8px;min-height:44px;font-size:13px">
        <span>${slider.label}</span>
        <input type="range" data-part-slider="${slider.key}"
          min="${slider.min}" max="${slider.max}" step="1"
          value="${Math.min(slider.max, Math.max(slider.min, slider.get(part)))}"
          aria-label="${slider.label}" style="width:100%;height:36px">
        <output>${slider.get(part)}${slider.unit}</output>
      </label>`).join("")
      : "<p style=\"font-size:12px\">パーツがまだありません</p>";
  }

  function renderExtraParams() {
    const hostEl = section.querySelector("[data-extra-params]");
    if (!hostEl) return;
    const known = new Set(SLIDER_PARAMS.map(def => def.id));
    const extras = (state.parameters || []).filter(
      param => !known.has(param.id) && Number.isFinite(param.value));
    hostEl.innerHTML = extras.length
      ? `<strong style="font-size:13px">その他のパラメータ</strong>`
        + extras.map(param => `
      <label style="display:grid;grid-template-columns:104px 1fr 44px;
        align-items:center;gap:8px;min-height:44px;font-size:13px">
        <span>${esc(param.name || param.id)}</span>
        <input type="range" data-extra-param="${esc(param.id)}"
          min="${param.min ?? -1}" max="${param.max ?? 1}" step="0.01"
          value="${param.value}" aria-label="${esc(param.name || param.id)}"
          style="width:100%;height:36px">
        <output>${Math.round(param.value * 100) / 100}</output>
      </label>`).join("")
      : "";
  }

function refreshAll(options = {}) {
  ensureSliderBindings(state);
  loadSavedIfChanged(options?.force === true);

  syncSliders();
  syncAuto();
  renderExtraParams();
  renderPartSliders();
}
  state.refreshSliderAnim = refreshAll;
  state.sliderAnimSettings = settings;
  state.sliderAnimBase = base;
  // スライダー側が目を駆動中か（自動まばたきとの調停用）
  state.sliderAnimEyeOwner = () =>
    weights.blink > 0.001 || weights.smile > 0.001;

  section.addEventListener("input", event => {
    const input = event.target;
    if (input.matches("[data-param]")) {
      ensureSliderBindings(state);
      base[input.dataset.param] = Number(input.value);
      applyLive();
      if (!anyAutoOn()
        || input.dataset.param === "ParamEyeLOpen"
        || input.dataset.param === "ParamEyeROpen") {
        applySliderValue(state, input.dataset.param, base[input.dataset.param]);
      }
      syncSliders();
    } else if (input.matches("[data-auto-amount]")) {
      settings.amount[input.dataset.autoAmount] = Number(input.value);
      const out = section.querySelector(
        `[data-auto-amount-out="${input.dataset.autoAmount}"]`);
      if (out) out.textContent = Math.round(Number(input.value) * 100) + "%";
      applyLive();
    } else if (input.matches("[data-auto-speed]")) {
      settings.speed = Number(input.value);
      const out = section.querySelector("[data-auto-speed-out]");
      if (out) out.textContent = `${settings.speed}倍`;
    } else if (input.matches("[data-extra-param]")) {
      applySliderValue(state, input.dataset.extraParam, Number(input.value));
      const out = input.parentElement?.querySelector("output");
      if (out) out.textContent = Math.round(Number(input.value) * 100) / 100;
    } else if (input.matches("[data-part-slider]")) {
      const part = currentPart();
      const slider = PART_SLIDERS.find(
        item => item.key === input.dataset.partSlider);
      if (part && slider && !part.locked) {
        if (!Number.isFinite(part.openScaleY)) {
          part.openScaleY = Math.abs(part.scaleY ?? 1) || 1;
        }
        slider.set(part, Number(input.value));
        const out = input.parentElement?.querySelector("output");
        if (out) out.textContent = `${input.value}${slider.unit}`;
        state.requestRender?.();
      }
    }
  });

  section.addEventListener("change", event => {
    if (event.target.matches("[data-part-select]")) {
      state.selectedPartId = event.target.value;
      state.requestRender?.();
      renderPartSliders();
      return;
    }
    if (event.target.matches(
      "[data-param],[data-auto-amount],[data-auto-speed]")) {
      rebuild();
    }
  });

  section.addEventListener("dblclick", event => {
    const input = event.target.closest?.("[data-param]");
    if (!input) return;
    const def = SLIDER_PARAMS.find(d => d.id === input.dataset.param);
    if (def) {
      base[def.id] = def.def;
      applyLive();
      if (!anyAutoOn()) applySliderValue(state, def.id, def.def);
      syncSliders();
      rebuild();
    }
  });

  section.addEventListener("click", event => {
    const toggle = event.target.closest("[data-auto-toggle]");
    if (toggle) {
      const id = toggle.dataset.autoToggle;
      // 履歴を先に記録するので、口の自動生成もUndoで戻せる
      recordHistory(state);
      if (!settings.enabled[id] && (id === "talk" || id === "smile")) {
        // ガイドが顔から大きくずれていれば先に合わせる (?v=7500)
        try {
          const aligned = alignGuidesToFace(state,
            { auto: true, skipHistory: true });
          if (aligned.reason === "aligned") {
            toast("ガイドを顔の位置に合わせました");
          }
        } catch { /* 読めない画像では従来どおり */ }
        const made = ensureAutoMouthParts(state);
        if (made) toast("口パーツが無かったので、開き口と笑い口を作りました"
          + "（位置はパーツ一覧から調整できます）");
      }
      ensureSliderBindings(state);
      settings.enabled[id] = !settings.enabled[id];
      syncAuto();
      rebuild();
      // OFFでも重みが0になるまでループを続けて滑らかに戻す
      startLoop();
      toast(`${AUTO_MOTIONS[id].label}を`
        + `${settings.enabled[id] ? "ON" : "OFF"}にしました`);
      return;
    }
    if (event.target.closest("[data-all-idle]")) {
      ensureSliderBindings(state);
      recordHistory(state);
      for (const id of ["breath", "blink", "hair", "tail"]) {
        settings.enabled[id] = true;
      }
      syncAuto();
      rebuild();
      startLoop();
      toast("自然な待機をONにしました");
    } else if (event.target.closest("[data-reset]")) {
      recordHistory(state);
      for (const id of Object.keys(AUTO_MOTIONS)) {
        settings.enabled[id] = false;
        settings.amount[id] = 1;
      }
      settings.speed = 1;
      for (const def of SLIDER_PARAMS) base[def.id] = def.def;
      stopLoop();
      syncSliders();
      syncAuto();
      rebuild();
      toast("全部ゼロに戻しました。一から作れます");
    }
  });

  section.addEventListener("pointerdown", () => {
    ensureSliderBindings(state);
  });

  refreshAll();
}
