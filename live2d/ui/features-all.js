// =========================
// 新機能パック：表情差分／動きプレビュー／
// ワンタップ完成／背景生成／声プレビュー
// main.js に2行足すだけ:
//   import { initializeFeaturesAll } from "./ui/features-all.js?v=1300";
//   initializeFeaturesAll(state);
// =========================

import { createPart } from "../parts/part-manager.js";

export const EXPRESSIONS = [
  { key: "smile", label: "😊 笑顔" },
  { key: "closed-eyes", label: "😌 閉じ目" },
  { key: "sad", label: "🥺 困り顔" },
  { key: "surprise", label: "😮 驚き" },
  { key: "closed-mouth", label: "😐 閉じ口" }
];

export function detectEmotion(text) {
  const t = String(text || "");
  if (/嬉し|うれし|楽しい|ありがとう|大好き|やった|最高|笑/.test(t)) return "smile";
  if (/悲し|つらい|ごめん|困|泣|寂し/.test(t)) return "sad";
  if (/驚|びっくり|えっ|まさか|すごい/.test(t)) return "surprise";
  return "normal";
}

function toast(message) {
  let el = document.getElementById("featuresAllToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "featuresAllToast";
    el.className = "features-all-toast";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 3200);
}

function basePart(state) {
  return [...(state.parts || [])]
    .filter(p => p.image && !String(p.name).startsWith("region:")
      && !String(p.name).startsWith("expression:"))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;
}

function guideRect(state, name) {
  const part = (state.parts || []).find(p => p.name === name);
  return part ? { x: part.x, y: part.y, w: part.width, h: part.height } : null;
}

// 目・口の位置：実際の目・口パーツ → ガイド → 顔の目安 の順
const EYE_RE = /eye|目|瞳|虹彩|白目|まつ毛|eyelash|iris/i;
const MOUTH_RE = /mouth|口/i;
const NOT_FACE_RE = /眉|brow|expression:|region:/i;

function partRect(part) {
  return { x: part.x, y: part.y, w: part.width, h: part.height, part };
}

function faceRegions(state) {
  const base = basePart(state);
  if (!base) return null;
  const parts = (state.parts || []).filter(part =>
    part.image && part.visible !== false
    && !NOT_FACE_RE.test(String(part.name || "")));
  const eyeParts = parts.filter(part =>
    EYE_RE.test(String(part.name || ""))
    || ["目", "虹彩", "まつ毛", "白目"].includes(part.category));
  // 虹彩だけのパーツは小さいので、まつ毛・目を優先し左右で2つに絞る
  const ranked = [...eyeParts].sort((a, b) =>
    (b.width * b.height) - (a.width * a.height));
  const picked = [];
  for (const part of ranked) {
    const cx = part.x + part.width / 2;
    if (picked.some(q => Math.abs(q.x + q.width / 2 - cx)
        < Math.max(part.width, q.width) * 0.6)) continue;
    picked.push(part);
    if (picked.length >= 2) break;
  }
  const eyes = picked.sort((a, b) => a.x - b.x).map(partRect);
  const mouthPart = parts
    .filter(part => MOUTH_RE.test(String(part.name || ""))
      || part.category === "口")
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const guideEyes = [guideRect(state, "region:eye0"),
    guideRect(state, "region:eye1")].filter(Boolean);
  const guideMouth = guideRect(state, "region:mouth");
  const w = base.width, h = base.height;
  return {
    base,
    eyes: eyes.length ? eyes : (guideEyes.length ? guideEyes : [
      { x: base.x + w * 0.34, y: base.y + h * 0.20, w: w * 0.12, h: h * 0.045 },
      { x: base.x + w * 0.54, y: base.y + h * 0.20, w: w * 0.12, h: h * 0.045 }
    ]),
    mouth: mouthPart ? partRect(mouthPart) : (guideMouth || {
      x: base.x + w * 0.45, y: base.y + h * 0.30, w: w * 0.10, h: h * 0.04
    }),
    fromParts: Boolean(eyes.length || mouthPart)
  };
}

// 肌色をイラストから拾う（失敗したら既定色）
function sampleSkin(state, regions) {
  try {
    const img = regions.base.image;
    const canvas = document.createElement("canvas");
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 64, 64);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [R, G, B, A] = [data[i], data[i+1], data[i+2], data[i+3]];
      // 肌っぽい明るい暖色だけ集める
      if (A > 200 && R > 200 && G > 150 && B > 120
          && R >= G && G >= B && R - B < 90) {
        r += R; g += G; b += B; n++;
      }
    }
    if (n > 20) {
      return `rgb(${Math.round(r/n)},${Math.round(g/n)},${Math.round(b/n)})`;
    }
  } catch (error) { /* 拾えなければ既定色 */ }
  return "#f7e3dc";
}

let SKIN = "#f7e3dc";

function patchCanvas(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(w));
  canvas.height = Math.max(8, Math.round(h));
  draw(canvas.getContext("2d"), canvas.width, canvas.height);
  return canvas;
}

function skinPatch(ctx, w, h) {
  const grad = ctx.createRadialGradient(w/2, h/2, h*0.15, w/2, h/2, w*0.55);
  grad.addColorStop(0, SKIN);
  grad.addColorStop(0.75, SKIN);
  grad.addColorStop(1, "rgba(247,227,220,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(w/2, h/2, w*0.55, h*0.62, 0, 0, Math.PI*2);
  ctx.fill();
}

function eyeLine(ctx, w, h, curve) {
  skinPatch(ctx, w, h);
  ctx.strokeStyle = "rgba(70,40,45,.9)";
  ctx.lineWidth = Math.max(2.5, h * 0.09);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.5);
  ctx.quadraticCurveTo(w/2, h * (0.5 + curve), w * 0.88, h * 0.5);
  ctx.stroke();
}

function mouthLine(ctx, w, h, curve) {
  skinPatch(ctx, w, h);
  ctx.strokeStyle = "rgba(214,130,145,.95)";
  ctx.lineWidth = Math.max(2.5, h * 0.10);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.5);
  ctx.quadraticCurveTo(w/2, h * (0.5 + curve), w * 0.82, h * 0.5);
  ctx.stroke();
}

function closedEye(ctx, w, h, curve) {
  eyeLine(ctx, w, h, curve);
  // まつ毛の小さい線
  ctx.strokeStyle = "rgba(70,40,45,.85)";
  ctx.lineWidth = Math.max(2, h * 0.06);
  ctx.lineCap = "round";
  for (const t of [0.25, 0.5, 0.75]) {
    const x = w * (0.12 + 0.76 * t);
    const y = h * (0.5 + curve * 2 * t * (1 - t) * 2 - curve * 0.0)
      + h * curve * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - w * 0.02, y + h * 0.10);
    ctx.stroke();
  }
}

function halfEye(ctx, w, h) {
  // 上半分を肌色で覆って半目にし、まぶたの線を引く
  skinPatch(ctx, w, h);
  ctx.strokeStyle = "rgba(70,40,45,.9)";
  ctx.lineWidth = Math.max(2.5, h * 0.09);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.52);
  ctx.quadraticCurveTo(w / 2, h * 0.66, w * 0.88, h * 0.52);
  ctx.stroke();
}

function openMouth(ctx, w, h, openness = 1) {
  skinPatch(ctx, w, h);
  const mw = w * 0.30, mh = h * 0.34 * openness;
  // 口の中（薄いピンク、怖くならない色）
  ctx.fillStyle = "rgba(216,130,145,.95)";
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, mw, mh, 0, 0, Math.PI * 2);
  ctx.fill();
  // 舌の明るい部分
  ctx.fillStyle = "rgba(244,170,180,.95)";
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2 + mh * 0.45, mw * 0.62, mh * 0.42,
    0, 0, Math.PI * 2);
  ctx.fill();
  // 上唇の線
  ctx.strokeStyle = "rgba(196,112,122,.9)";
  ctx.lineWidth = Math.max(2, h * 0.06);
  ctx.beginPath();
  ctx.moveTo(w / 2 - mw, h / 2 - mh * 0.35);
  ctx.quadraticCurveTo(w / 2, h / 2 - mh * 1.05,
    w / 2 + mw, h / 2 - mh * 0.35);
  ctx.stroke();
}

async function canvasImage(canvas) {
  const img = new Image();
  img.src = canvas.toDataURL("image/png");
  await img.decode();
  return img;
}

// 1. 目・口の表情差分を自動生成（expression:* パーツ、チャット互換名）
const AUTO_EXPRESSION_RE =
  /^expression:(smile|closed-eyes|half-eyes|sad|surprise|closed-mouth|open-mouth)/;

export async function generateExpressions(state) {
  const regions = faceRegions(state);
  if (!regions) { toast("先に画像を読み込んでね"); return 0; }
  SKIN = sampleSkin(state, regions);
  // 前回自動生成した分だけ消す（手作りの表情パーツは残す）
  state.parts = state.parts.filter(part =>
    !(part.autoExpression
      || AUTO_EXPRESSION_RE.test(String(part.name || ""))));
  const made = [];
  const add = async (name, rect, draw, label) => {
    // 元パーツより少し大きく、高解像度で描いて配置は元の大きさに合わせる
    const dispW = Math.max(24, rect.w * 1.35);
    const dispH = Math.max(16, rect.h * 2.0);
    const scale = Math.max(1, 160 / dispW);
    const canvas = patchCanvas(dispW * scale, dispH * scale, draw);
    const image = await canvasImage(canvas);
    const part = createPart(state, {
      name, image,
      x: rect.x + rect.w / 2 - dispW / 2,
      y: rect.y + rect.h / 2 - dispH / 2,
      width: dispW, height: dispH
    });
    part.visible = false; // チャット側で必要なときだけ出す
    part.autoExpression = true;
    part.category = name.includes("mouth") ? "口" : "目";
    made.push({ part, label, url: canvas.toDataURL("image/png") });
  };
  for (const [i, eye] of regions.eyes.entries()) {
    const side = regions.eyes.length > 1 ? (i === 0 ? "左" : "右") : "";
    await add(`expression:closed-eyes-eye${i}`, eye,
      (c, w, h) => closedEye(c, w, h, 0.20), `${side}目・閉じ目`);
    await add(`expression:half-eyes-eye${i}`, eye,
      (c, w, h) => halfEye(c, w, h), `${side}目・半目`);
    await add(`expression:smile-eye${i}`, eye,
      (c, w, h) => closedEye(c, w, h, -0.30), `${side}目・笑い目`);
    await add(`expression:sad-eye${i}`, eye,
      (c, w, h) => closedEye(c, w, h, 0.32), `${side}目・困り目`);
  }
  const m = regions.mouth;
  await add("expression:closed-mouth-mouth", m,
    (c, w, h) => mouthLine(c, w, h, 0), "口・閉じ口");
  await add("expression:smile-mouth", m,
    (c, w, h) => mouthLine(c, w, h, 0.36), "口・笑い口");
  await add("expression:open-mouth-mouth", m,
    (c, w, h) => openMouth(c, w, h, 1), "口・開き口");
  await add("expression:sad-mouth", m,
    (c, w, h) => mouthLine(c, w, h, -0.30), "口・困り口");
  await add("expression:surprise-mouth", m,
    (c, w, h) => openMouth(c, w, h, 0.7), "口・驚き口");
  state.refreshPartList?.();
  state.requestRender?.();
  toast(`目・口の表情差分を${made.length}個作りました`
    + (regions.fromParts ? "（目・口パーツの位置に合わせました）" : ""));
  openExpressionPreview(state, made);
  return made.length;
}

// 作った差分のプレビュー（タップでキャンバス表示を切り替え）
function openExpressionPreview(state, made) {
  document.querySelector(".expression-preview-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "features-all-modal expression-preview-modal";
  modal.innerHTML = `
    <div class="features-all-sheet">
      <h3>👁👄 作った目・口（${made.length}個）</h3>
      <p class="features-all-note">タップするとキャンバスに出して確認できます。
      もう一度タップで隠れます。普段は隠れたままでOK（チャットで自動で出ます）</p>
      <div class="expression-preview-grid"
        style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px"></div>
      <div class="features-all-row">
        <button type="button" data-act="hide-all">全部隠す</button>
        <button type="button" data-act="close">閉じる</button>
      </div>
    </div>`;
  const grid = modal.querySelector(".expression-preview-grid");
  for (const item of made) {
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = "min-height:64px;border-radius:12px;padding:6px";
    button.innerHTML =
      `<img alt="" src="${item.url}" style="max-width:100%;max-height:40px">`
      + `<div style="font-size:12px">${item.label}</div>`;
    button.addEventListener("click", () => {
      item.part.visible = !item.part.visible;
      button.style.outline = item.part.visible
        ? "3px solid #f48fb1" : "";
      state.requestRender?.();
    });
    grid.appendChild(button);
  }
  modal.addEventListener("click", event => {
    const act = event.target.dataset?.act;
    if (act === "hide-all") {
      for (const item of made) item.part.visible = false;
      grid.querySelectorAll("button").forEach(b => b.style.outline = "");
      state.requestRender?.();
    }
    if (act === "close") modal.remove();
  });
  document.body.appendChild(modal);
}

// 4. 背景生成（canvas描画、外部サービス不要）
export const BACKGROUNDS = [
  { key: "white", label: "🤍 白い風景" },
  { key: "flower", label: "🌸 花畑" },
  { key: "star", label: "⭐ 星空" },
  { key: "sunset", label: "🌇 夕焼け" }
];

export function drawBackground(ctx, w, h, kind) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (kind === "star") {
    sky.addColorStop(0, "#141038"); sky.addColorStop(1, "#3a2a6e");
  } else if (kind === "sunset") {
    sky.addColorStop(0, "#ffd9a0"); sky.addColorStop(0.6, "#ffb3c8");
    sky.addColorStop(1, "#c8a2ff");
  } else {
    sky.addColorStop(0, "#ffffff"); sky.addColorStop(0.5, "#fff5f8");
    sky.addColorStop(1, kind === "flower" ? "#ffe3ef" : "#eef9ff");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // 丘
  ctx.fillStyle = kind === "star"
    ? "rgba(40,30,90,.8)" : "rgba(190,225,215,.45)";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  for (let x = 0; x <= w; x += w / 24) {
    ctx.lineTo(x, h * 0.86 - Math.sin(x / w * Math.PI * 2 + 0.6) * h * 0.025);
  }
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
  // 雲 or 星
  if (kind === "star") {
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.65})`;
      ctx.beginPath();
      ctx.arc(Math.random()*w, Math.random()*h*0.8,
        Math.random()*2 + 0.6, 0, Math.PI*2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "rgba(255,255,255,.8)";
    for (let i = 0; i < 6; i++) {
      const cx = Math.random()*w, cy = h*(0.06 + i*0.09), cw = w*0.42;
      for (const [dx,dy,r] of [[0,0,.32],[.28,-.08,.4],[.58,0,.34]]) {
        ctx.beginPath();
        ctx.ellipse(cx+dx*cw, cy+dy*cw, r*cw, r*cw*0.55, 0, 0, Math.PI*2);
        ctx.fill();
      }
    }
  }
  // 花びら
  const petals = kind === "flower" ? 90 : 30;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.translate(Math.random()*w, Math.random()*h);
    ctx.rotate(Math.random()*Math.PI);
    ctx.fillStyle = kind === "star"
      ? "rgba(255,190,220,.5)" : "rgba(255,170,200,.75)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 7+Math.random()*8, 4+Math.random()*5, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
}

function downloadCanvas(canvas, filename) {
  canvas.toBlob(blob => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, "image/png");
}

function openBackgroundModal() {
  const modal = document.createElement("div");
  modal.className = "features-all-modal";
  modal.innerHTML = `
    <div class="features-all-sheet">
      <h3>🖼 背景を作る</h3>
      <canvas class="features-all-bg-preview" width="390" height="650"></canvas>
      <div class="features-all-row">
        ${BACKGROUNDS.map(b =>
          `<button type="button" data-bg="${b.key}">${b.label}</button>`).join("")}
      </div>
      <div class="features-all-row">
        <button type="button" data-act="save">💾 画像を保存</button>
        <button type="button" data-act="close">閉じる</button>
      </div>
      <p class="features-all-note">保存した画像はチャットの「背景読込」で使えます</p>
    </div>`;
  document.body.appendChild(modal);
  const preview = modal.querySelector("canvas");
  let kind = "white";
  const render = () =>
    drawBackground(preview.getContext("2d"), 390, 650, kind);
  render();
  modal.addEventListener("click", event => {
    const bg = event.target.dataset?.bg;
    const act = event.target.dataset?.act;
    if (bg) { kind = bg; render(); }
    if (act === "close") modal.remove();
    if (act === "save") {
      const out = document.createElement("canvas");
      out.width = 780; out.height = 1300;
      drawBackground(out.getContext("2d"), 780, 1300, kind);
      downloadCanvas(out, `inochi-background-${kind}.png`);
      toast("背景画像を保存しました");
    }
  });
}

// 2+5. 動き確認（全身）＋声プレビュー
// 全パーツを重ねて描き、頭から足先まで収まる倍率で表示する。
// ピンチ／ドラッグ／ボタンで拡大でき、「全身」でいつでも戻れる。

const PREVIEW_EYE_RE = /eye|目|瞳|虹彩|白目|まつ毛|eyelash|iris/i;
const PREVIEW_IRIS_RE = /iris|瞳|虹彩|pupil/i;
const PREVIEW_MOUTH_RE = /mouth|口/i;
const PREVIEW_HAIR_RE = /hair|髪/i;
const PREVIEW_EAR_RE = /ear|耳/i;
const PREVIEW_TAIL_RE = /tail|しっぽ|尻尾/i;

export function previewVisibleParts(state) {
  return (state.parts || []).filter(part =>
    part.image && part.visible !== false
    && Number(part.width) > 0 && Number(part.height) > 0
    && !String(part.name || "").startsWith("region:"));
}

// 回転・反転込みでパーツ全体の範囲を求める
export function previewPartsBounds(parts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const part of parts || []) {
    const w = Math.abs(part.width * (part.scaleX ?? 1));
    const h = Math.abs(part.height * (part.scaleY ?? 1));
    const cx = part.x + part.width / 2;
    const cy = part.y + part.height / 2;
    const rad = (part.rotation || 0) * Math.PI / 180;
    const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const halfW = (w * cos + h * sin) / 2;
    const halfH = (w * sin + h * cos) / 2;
    minX = Math.min(minX, cx - halfW);
    maxX = Math.max(maxX, cx + halfW);
    minY = Math.min(minY, cy - halfH);
    maxY = Math.max(maxY, cy + halfH);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// 全身が余白付きで収まる倍率と、中央に置くためのずらし量
export function computePreviewFit(bounds, viewW, viewH, padding = 14) {
  if (!bounds || bounds.w <= 0 || bounds.h <= 0
      || viewW <= 0 || viewH <= 0) return null;
  const scale = Math.min(
    Math.max(10, viewW - padding * 2) / bounds.w,
    Math.max(10, viewH - padding * 2) / bounds.h);
  return {
    scale,
    offsetX: viewW / 2 - (bounds.x + bounds.w / 2) * scale,
    offsetY: viewH / 2 - (bounds.y + bounds.h / 2) * scale
  };
}

function previewPartKind(part) {
  const name = String(part.name || "");
  const cat = String(part.category || "");
  if (name.startsWith("expression:")) return "expression";
  if (/眉|brow/i.test(name)) return "brow";
  if (PREVIEW_IRIS_RE.test(name) || cat === "虹彩") return "iris";
  if (PREVIEW_EYE_RE.test(name)
      || ["目", "まつ毛", "白目"].includes(cat)) return "eye";
  if (PREVIEW_MOUTH_RE.test(name) || cat === "口") return "mouth";
  if (PREVIEW_TAIL_RE.test(name)) return "tail";
  if (PREVIEW_EAR_RE.test(name) || cat === "耳") return "ear";
  if (PREVIEW_HAIR_RE.test(name) || cat === "髪") return "hair";
  return "body";
}

export function openMotionPreview(state) {
  const parts = previewVisibleParts(state);
  // 表情差分は普段隠れているので、範囲は通常パーツで決める
  const bodyParts = parts.filter(p => previewPartKind(p) !== "expression");
  const bounds = previewPartsBounds(bodyParts.length ? bodyParts : parts);
  if (!bounds) { toast("先に画像を読み込んでね"); return null; }
  const regions = faceRegions(state);
  const openMouthPart = (state.parts || []).find(part =>
    part.image && /^expression:open-mouth/.test(String(part.name || "")));
  const hasEyeParts = bodyParts.some(p =>
    ["eye", "iris"].includes(previewPartKind(p)));
  const hasMouthPart = bodyParts.some(p => previewPartKind(p) === "mouth");

  document.querySelector(".motion-preview-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "features-all-modal motion-preview-modal";
  modal.innerHTML = `
    <div class="motion-preview-sheet" style="width:min(640px,100%);
      height:100dvh;max-height:100dvh;display:flex;flex-direction:column;
      padding:10px 12px calc(10px + env(safe-area-inset-bottom));
      border-radius:20px 20px 0 0;background:#fff7fa;color:#5b3a44;
      box-sizing:border-box">
      <div style="display:flex;align-items:center;gap:8px">
        <h3 style="margin:4px 0;font-size:17px;flex:1">▶️ 動き確認（全身）</h3>
        <span class="motion-preview-info" style="font-size:12px;opacity:.75"></span>
        <button type="button" data-act="close"
          style="min-height:44px;min-width:56px;border-radius:12px;
          border:1px solid #f3c3d4;background:#fff">閉じる</button>
      </div>
      <div class="motion-preview-stage" style="position:relative;flex:1;
        min-height:0;border-radius:14px;overflow:hidden;background:#fff">
        <canvas class="motion-preview-canvas"
          style="display:block;width:100%;height:100%;touch-action:none"></canvas>
      </div>
      <div class="features-all-row" style="margin-top:8px">
        <button type="button" data-act="fit">🧍 全身</button>
        <button type="button" data-act="face">😊 顔アップ</button>
        <button type="button" data-act="zoom-out">－</button>
        <button type="button" data-act="zoom-in">＋</button>
        <button type="button" data-act="bg">🎨 背景</button>
      </div>
      <div class="features-all-row" style="margin-top:6px">
        <button type="button" data-act="play">⏸ 止める</button>
        <button type="button" data-act="speak">🗣 話す動き</button>
        <button type="button" data-act="voice">🔊 声で再生</button>
      </div>
      <div class="features-all-row motion-preview-toggles"
        style="margin-top:6px"></div>
      <div class="features-all-row" style="margin-top:6px">
        <input class="features-all-voice-text" type="text"
          value="こんにちは！今日も会えてうれしいな" aria-label="声プレビューの文"
          style="background:#fff;color:#5b3a44;border:1px solid #f3c3d4">
      </div>
      <p class="features-all-note" style="color:#8a6470;opacity:1">
        ピンチで拡大、ドラッグで移動できます。「全身」で頭から足先まで戻ります。
        声は端末の読み上げ機能を使います。</p>
    </div>`;
  document.body.appendChild(modal);
  const stage = modal.querySelector(".motion-preview-stage");
  const canvas = modal.querySelector(".motion-preview-canvas");
  const ctx = canvas.getContext("2d");
  const info = modal.querySelector(".motion-preview-info");

  const motions = { breath: true, blink: true, gaze: true,
    tilt: true, hair: true };
  const toggleLabels = { breath: "呼吸", blink: "まばたき",
    gaze: "視線", tilt: "傾き", hair: "髪ゆれ" };
  const toggles = modal.querySelector(".motion-preview-toggles");
  for (const key of Object.keys(motions)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.motion = key;
    const paint = () => {
      button.textContent = `${motions[key] ? "☑" : "☐"} ${toggleLabels[key]}`;
      button.style.background = motions[key] ? "#ffd7e6" : "#fff";
    };
    button.style.cssText = "min-height:44px;border-radius:12px;"
      + "border:1px solid #f3c3d4;color:#5b3a44";
    paint();
    button.addEventListener("click", () => {
      motions[key] = !motions[key];
      paint();
    });
    toggles.appendChild(button);
  }
  modal.querySelectorAll(".features-all-row button").forEach(button => {
    if (!button.style.background) {
      button.style.background = "#fff";
      button.style.border = "1px solid #f3c3d4";
      button.style.color = "#5b3a44";
      button.style.borderRadius = "12px";
    }
  });

  let viewW = 390, viewH = 520, dpr = 1;
  let userZoom = 1, panX = 0, panY = 0;
  let playing = true, speaking = false, raf = 0;
  let bgKind = "white"; // white → checker → pink
  const start = performance.now();
  let elapsed = 0, lastNow = start;

  function resize() {
    const rect = stage.getBoundingClientRect();
    viewW = Math.max(50, rect.width);
    viewH = Math.max(50, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
  }
  resize();
  const resizeObserver = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(stage);
  window.addEventListener("resize", resize);

  function currentFit() {
    return computePreviewFit(bounds, viewW, viewH, 14);
  }
  function resetView() { userZoom = 1; panX = 0; panY = 0; }

  function drawChecker() {
    const size = 18;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.fillStyle = "#f3dbe4";
    for (let y = 0; y < viewH / size; y++) {
      for (let x = 0; x < viewW / size; x++) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * size, y * size, size, size);
      }
    }
  }

  function drawPart(part, t, blink, gazeX, gazeY, mouthOpen) {
    const kind = previewPartKind(part);
    if (speaking && openMouthPart && kind === "mouth") return;
    let dx = 0, dy = 0, extraRot = 0, scaleYMul = 1, scaleXMul = 1;
    if (playing && motions.blink && (kind === "eye" || kind === "iris")) {
      scaleYMul = 1 - blink * 0.92;
    }
    if (playing && motions.gaze && kind === "iris") {
      dx += gazeX * part.width * 0.10;
      dy += gazeY * part.height * 0.08;
    }
    if (speaking && kind === "mouth") {
      scaleYMul = 0.45 + mouthOpen * 1.15;
      scaleXMul = 1 - mouthOpen * 0.08;
    }
    if (playing && motions.hair && kind === "hair") {
      extraRot = Math.sin(t * 1.7 + part.x * 0.004) * 1.1;
    }
    if (playing && kind === "ear") {
      const twitchPhase = (t + (part.x > bounds.x + bounds.w / 2 ? 1.7 : 0)) % 5.3;
      extraRot = twitchPhase < 0.28
        ? Math.sin(twitchPhase / 0.28 * Math.PI) * 4 : 0;
    }
    if (playing && motions.hair && kind === "tail") {
      extraRot = Math.sin(t * 2.1) * 3;
    }
    const cx = part.x + part.width / 2 + dx;
    const cy = part.y + part.height / 2 + dy;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, part.opacity ?? 1));
    ctx.translate(cx, cy);
    ctx.rotate(((part.rotation || 0) + extraRot) * Math.PI / 180);
    ctx.scale((part.scaleX ?? 1) * scaleXMul,
      (part.scaleY ?? 1) * scaleYMul);
    ctx.drawImage(part.image,
      -part.width / 2, -part.height / 2, part.width, part.height);
    ctx.restore();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    if (playing) elapsed += dt;
    const t = elapsed;
    const fit = currentFit();
    if (!fit) return;
    const scale = fit.scale * userZoom;
    info.textContent = `${bodyParts.length}パーツ・${Math.round(scale * 100)}%`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (bgKind === "checker") drawChecker();
    else if (bgKind === "pink") {
      ctx.fillStyle = "#ffd7e6";
      ctx.fillRect(0, 0, viewW, viewH);
    } else drawBackground(ctx, viewW, viewH, "white");

    // まばたき（たまに二重）・視線・口の開き
    const blinkPhase = t % 3.4;
    let blink = blinkPhase < 0.22
      ? Math.sin(blinkPhase / 0.22 * Math.PI) : 0;
    const blinkPhase2 = (t + 0.55) % 11.9;
    if (blinkPhase2 < 0.22) {
      blink = Math.max(blink, Math.sin(blinkPhase2 / 0.22 * Math.PI));
    }
    const gazeX = Math.sin(t * 0.45) * 0.7 + Math.sin(t * 1.13) * 0.3;
    const gazeY = Math.sin(t * 0.62 + 1.2) * 0.5;
    const mouthOpen = speaking
      ? 0.5 + 0.5 * Math.sin(t * 10) * Math.sin(t * 3.7) : 0;

    ctx.save();
    ctx.translate(panX, panY);
    ctx.translate(fit.offsetX, fit.offsetY);
    ctx.scale(scale, scale);
    // 呼吸と傾きは足元を軸に全身へ
    const footX = bounds.x + bounds.w / 2;
    const footY = bounds.y + bounds.h;
    const breath = playing && motions.breath
      ? Math.sin(t * Math.PI * 2 / 4.4) : 0;
    const tilt = playing && motions.tilt
      ? Math.sin(t * 0.5) * 0.012 + Math.sin(t * 0.23) * 0.008 : 0;
    ctx.translate(footX, footY);
    ctx.rotate(tilt);
    ctx.scale(1, 1 + breath * 0.006);
    ctx.translate(-footX, -footY - breath * bounds.h * 0.004);

    for (const part of bodyParts) {
      drawPart(part, t, blink, gazeX, gazeY, mouthOpen);
    }
    // 話すときは開き口の表情差分を出す
    if (speaking && openMouthPart) {
      const part = openMouthPart;
      ctx.save();
      ctx.translate(part.x + part.width / 2, part.y + part.height / 2);
      ctx.scale(part.scaleX ?? 1,
        (part.scaleY ?? 1) * (0.4 + mouthOpen * 0.9));
      ctx.drawImage(part.image, -part.width / 2, -part.height / 2,
        part.width, part.height);
      ctx.restore();
    }
    // 目パーツが無いモデルは肌色パッチでまばたきを表す
    if (playing && motions.blink && !hasEyeParts && regions && blink > 0.05) {
      for (const eye of regions.eyes) {
        ctx.save();
        ctx.globalAlpha = blink;
        ctx.fillStyle = "#f7e3dc";
        ctx.beginPath();
        ctx.ellipse(eye.x + eye.w / 2, eye.y + eye.h / 2,
          eye.w * 0.55, eye.h * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(70,40,45,.9)";
        ctx.lineWidth = Math.max(1.5, eye.h * 0.08);
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y + eye.h / 2);
        ctx.lineTo(eye.x + eye.w, eye.y + eye.h / 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    // 口パーツも開き口も無いモデルは楕円で口パク
    if (speaking && !hasMouthPart && !openMouthPart && regions) {
      const m = regions.mouth;
      ctx.save();
      ctx.fillStyle = "rgba(214,130,145,.95)";
      ctx.beginPath();
      ctx.ellipse(m.x + m.w / 2, m.y + m.h / 2,
        m.w * 0.28, m.h * (0.12 + mouthOpen * 0.35), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  raf = requestAnimationFrame(frame);

  // ピンチ拡大・ドラッグ移動・ホイール
  const pointers = new Map();
  let pinchDist = 0, pinchZoom = 1, pinchMid = null, pinchPan = null;
  canvas.addEventListener("pointerdown", event => {
    canvas.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pinchZoom = userZoom;
      pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      pinchPan = { x: panX, y: panY };
    }
  });
  canvas.addEventListener("pointermove", event => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    const dx = event.clientX - prev.x, dy = event.clientY - prev.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      panX += dx; panY += dy;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      userZoom = Math.max(0.5, Math.min(8, pinchZoom * dist / pinchDist));
      panX = pinchPan.x + ((a.x + b.x) / 2 - pinchMid.x);
      panY = pinchPan.y + ((a.y + b.y) / 2 - pinchMid.y);
    }
  });
  const endPointer = event => pointers.delete(event.pointerId);
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    userZoom = Math.max(0.5, Math.min(8,
      userZoom * (event.deltaY < 0 ? 1.12 : 0.89)));
  }, { passive: false });
  canvas.addEventListener("dblclick", resetView);

  function close() {
    cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    window.removeEventListener("resize", resize);
    speechSynthesis?.cancel();
    modal.remove();
  }

  modal.addEventListener("click", event => {
    const act = event.target.dataset?.act;
    if (!act) return;
    if (act === "close") close();
    if (act === "fit") resetView();
    if (act === "face") {
      // 上部（顔まわり）を大きく。全身ボタンで戻れる
      userZoom = 2.4;
      const fit = currentFit();
      panX = 0;
      panY = fit ? bounds.h * fit.scale * (userZoom - 1) * 0.42 : 0;
    }
    if (act === "zoom-in") userZoom = Math.min(8, userZoom * 1.3);
    if (act === "zoom-out") userZoom = Math.max(0.5, userZoom / 1.3);
    if (act === "bg") {
      bgKind = bgKind === "white" ? "checker"
        : bgKind === "checker" ? "pink" : "white";
      toast(bgKind === "checker" ? "背景：市松（透明チェック）"
        : bgKind === "pink" ? "背景：ピンク" : "背景：白い風景");
    }
    if (act === "play") {
      playing = !playing;
      event.target.textContent = playing ? "⏸ 止める" : "▶️ 再生";
    }
    if (act === "speak") {
      speaking = !speaking;
      event.target.textContent = speaking ? "🗣 止める" : "🗣 話す動き";
    }
    if (act === "voice") {
      const text = modal.querySelector(".features-all-voice-text").value.trim();
      if (!text) return;
      if (!("speechSynthesis" in window)) {
        toast("この端末では読み上げが使えません");
        return;
      }
      speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ja-JP";
      const voice = speechSynthesis.getVoices()
        .find(v => v.lang?.startsWith("ja"));
      if (voice) utter.voice = voice;
      utter.onstart = () => { speaking = true; };
      utter.onend = utter.onerror = () => { speaking = false; };
      speechSynthesis.speak(utter);
    }
  });
  return modal;
}

function openPreviewModal(state) {
  return openMotionPreview(state);
}

// 3. ワンタップ完成
async function oneTapComplete(state) {
  const steps = [];
  const run = async (label, fn) => {
    toast(`ワンタップ完成：${label}…`);
    steps.push(label);
    await fn();
    await new Promise(r => setTimeout(r, 350));
  };
  if (!basePart(state)) {
    toast("先に画像を読み込んでね（①画像読込）");
    return;
  }
  try {
    // 切り抜き：AIボタンがあれば案内、無ければ自動切り抜きへ
    await run("表情差分を作っています", () => generateExpressions(state));
    await run("自動セットアップしています", () => {
      const button = [...document.querySelectorAll("button")]
        .find(b => (b.dataset.fullLabel || b.textContent).includes("自動セットアップ"));
      button?.click();
    });
    await run("書き出しています", () => {
      const button = document.getElementById("chatExportButton")
        || [...document.querySelectorAll("button")]
          .find(b => (b.dataset.fullLabel || b.textContent).includes("チェックして書き出し"));
      if (!button) throw new Error("書き出しボタンが見つかりません");
      button.click();
    });
    toast("完成！書き出したファイルをチャットの「キャラ読込」で選んでね");
  } catch (error) {
    console.error(error);
    toast(`途中で止まりました（${error.message}）。手動で続きをどうぞ`);
  }
}

export function initializeFeaturesAll(state) {
  if (document.getElementById("featuresAllPanel")) return;
  const panel = document.createElement("section");
  panel.id = "featuresAllPanel";
  panel.className = "panel-section features-all-panel";
  panel.innerHTML = `
    <div class="panel-title">🌟 新機能</div>
    <button type="button" data-fa="expressions">👁👄 目・口を自動で作る</button>
    <button type="button" data-fa="autoblink">👁 自動まばたき：OFF</button>
    <button type="button" data-fa="preview">▶️ 動き・声プレビュー</button>
    <button type="button" data-fa="background">🖼 背景を作る</button>
    <button type="button" data-fa="onetap">🚀 ワンタップ完成</button>
  `;
  const leftPanel = document.querySelector(".left-panel");
  if (leftPanel) leftPanel.appendChild(panel);
  else document.body.appendChild(panel);
  const blinkButton = panel.querySelector('[data-fa="autoblink"]');
  const syncBlink = () => {
    if (blinkButton) {
      blinkButton.textContent = state.autoBlink?.isEnabled()
        ? "👁 自動まばたき：ON" : "👁 自動まばたき：OFF";
    }
  };
  document.addEventListener("inochi:auto-blink", syncBlink);
  syncBlink();
  panel.addEventListener("click", event => {
    const action = event.target.dataset?.fa;
    if (action === "expressions") generateExpressions(state);
    if (action === "autoblink") {
      if (state.autoBlink) state.autoBlink.toggle();
      else toast("自動まばたきの準備ができていません。再読み込みしてね");
    }
    if (action === "preview") openPreviewModal(state);
    if (action === "background") openBackgroundModal();
    if (action === "onetap") oneTapComplete(state);
  });
}
