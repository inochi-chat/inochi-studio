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

// 2+5. 動きプレビュー＋声プレビュー
function openPreviewModal(state) {
  const base = basePart(state);
  if (!base) { toast("先に画像を読み込んでね"); return; }
  const modal = document.createElement("div");
  modal.className = "features-all-modal";
  modal.innerHTML = `
    <div class="features-all-sheet">
      <h3>▶️ 動きプレビュー</h3>
      <canvas class="features-all-preview" width="390" height="520"></canvas>
      <div class="features-all-row">
        <button type="button" data-act="play">⏸ 止める</button>
        <button type="button" data-act="speak">🗣 話す動き</button>
        <button type="button" data-act="close">閉じる</button>
      </div>
      <div class="features-all-row">
        <input class="features-all-voice-text" type="text"
          value="こんにちは！今日も会えてうれしいな" aria-label="声プレビューの文">
        <button type="button" data-act="voice">🔊 声で再生</button>
      </div>
      <p class="features-all-note">声は端末の読み上げ機能を使います（日本語の声が無い端末では出ないことがあります）</p>
    </div>`;
  document.body.appendChild(modal);
  const canvas = modal.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const regions = faceRegions(state);
  let playing = true, speaking = false, raf = 0;
  const start = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = (now - start) / 1000;
    drawBackground(ctx, 390, 520, "white");
    const img = base.image;
    const scale = Math.min(390 / img.naturalWidth, 520 / img.naturalHeight) * 1.15;
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    const breath = playing ? Math.sin(t * Math.PI * 2 / 4.4) : 0;
    const tilt = playing ? Math.sin(t * 0.5) * 0.02 : 0;
    ctx.save();
    ctx.translate(195, 520);
    ctx.rotate(tilt);
    ctx.translate(-195, -520);
    ctx.drawImage(img, (390 - w) / 2, 520 - h + breath * 3, w, h);
    ctx.restore();
    // まばたきと口（ガイド位置を画面座標へ）
    if (regions && playing) {
      const sx = scale, ox = (390 - w) / 2 - base.x * scale;
      const oy = 520 - h - base.y * scale;
      const blinkPhase = t % 3.4;
      const blink = blinkPhase < 0.22
        ? Math.sin(blinkPhase / 0.22 * Math.PI) : 0;
      if (blink > 0.05) {
        for (const eye of regions.eyes) {
          ctx.save();
          ctx.globalAlpha = blink;
          ctx.fillStyle = "#f7e3dc";
          ctx.beginPath();
          ctx.ellipse(ox + (eye.x + eye.w/2) * sx,
            oy + (eye.y + eye.h/2) * sx,
            eye.w * sx * 0.55, eye.h * sx * 0.7, 0, 0, Math.PI*2);
          ctx.fill();
          ctx.strokeStyle = "rgba(70,40,45,.9)";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(ox + eye.x * sx, oy + (eye.y + eye.h/2) * sx);
          ctx.lineTo(ox + (eye.x + eye.w) * sx, oy + (eye.y + eye.h/2) * sx);
          ctx.stroke();
          ctx.restore();
        }
      }
      if (speaking) {
        const m = regions.mouth;
        const open = 0.5 + 0.5 * Math.sin(t * 10);
        ctx.save();
        ctx.fillStyle = "rgba(214,130,145,.95)";
        ctx.beginPath();
        ctx.ellipse(ox + (m.x + m.w/2) * sx, oy + (m.y + m.h/2) * sx,
          m.w * sx * 0.28, m.h * sx * (0.12 + open * 0.3), 0, 0, Math.PI*2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  raf = requestAnimationFrame(frame);
  modal.addEventListener("click", event => {
    const act = event.target.dataset?.act;
    if (!act) return;
    if (act === "close") {
      cancelAnimationFrame(raf);
      speechSynthesis?.cancel();
      modal.remove();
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
