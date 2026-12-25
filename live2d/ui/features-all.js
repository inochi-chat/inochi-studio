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

// 目・口の位置：ガイドがあればそれ、無ければ顔の目安
function faceRegions(state) {
  const base = basePart(state);
  if (!base) return null;
  const eyes = [guideRect(state, "region:eye0"),
    guideRect(state, "region:eye1")].filter(Boolean);
  const mouth = guideRect(state, "region:mouth");
  if (eyes.length && mouth) return { base, eyes, mouth };
  const w = base.width, h = base.height;
  return {
    base,
    eyes: [
      { x: base.x + w * 0.34, y: base.y + h * 0.20, w: w * 0.12, h: h * 0.045 },
      { x: base.x + w * 0.54, y: base.y + h * 0.20, w: w * 0.12, h: h * 0.045 }
    ],
    mouth: { x: base.x + w * 0.45, y: base.y + h * 0.30, w: w * 0.10, h: h * 0.04 }
  };
}

function patchCanvas(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(w));
  canvas.height = Math.max(8, Math.round(h));
  draw(canvas.getContext("2d"), canvas.width, canvas.height);
  return canvas;
}

function skinPatch(ctx, w, h) {
  const grad = ctx.createRadialGradient(w/2, h/2, h*0.15, w/2, h/2, w*0.55);
  grad.addColorStop(0, "#f7e3dc");
  grad.addColorStop(0.75, "#f7e3dc");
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

async function canvasImage(canvas) {
  const img = new Image();
  img.src = canvas.toDataURL("image/png");
  await img.decode();
  return img;
}

// 1. 表情差分を生成して expression:* パーツとして追加
export async function generateExpressions(state) {
  const regions = faceRegions(state);
  if (!regions) { toast("先に画像を読み込んでね"); return 0; }
  // 古い表情差分を消す
  state.parts = state.parts.filter(
    p => !String(p.name).startsWith("expression:"));
  let count = 0;
  const add = async (name, rect, draw) => {
    const canvas = patchCanvas(rect.w * 1.5, rect.h * 2.2, draw);
    const image = await canvasImage(canvas);
    const part = createPart(state, {
      name, image,
      x: rect.x + rect.w/2 - canvas.width/2,
      y: rect.y + rect.h/2 - canvas.height/2,
      width: canvas.width, height: canvas.height
    });
    part.visible = false; // チャット側で必要なときだけ出す
    count++;
  };
  for (const [i, eye] of regions.eyes.entries()) {
    await add(`expression:smile-eye${i}`, eye, (c,w,h) => eyeLine(c,w,h,-0.28));
    await add(`expression:closed-eyes-eye${i}`, eye, (c,w,h) => eyeLine(c,w,h,0.22));
    await add(`expression:sad-eye${i}`, eye, (c,w,h) => eyeLine(c,w,h,0.30));
  }
  const m = regions.mouth;
  await add("expression:smile-mouth", m, (c,w,h) => mouthLine(c,w,h,0.34));
  await add("expression:sad-mouth", m, (c,w,h) => mouthLine(c,w,h,-0.30));
  await add("expression:closed-mouth-mouth", m, (c,w,h) => mouthLine(c,w,h,0));
  await add("expression:surprise-mouth", m, (c,w,h) => {
    skinPatch(c,w,h);
    c.fillStyle = "rgba(190,110,120,.9)";
    c.beginPath();
    c.ellipse(w/2, h/2, w*0.16, h*0.30, 0, 0, Math.PI*2);
    c.fill();
  });
  state.refreshPartList?.();
  state.requestRender?.();
  toast(`表情差分を${count}個作りました。書き出しに含まれます`);
  return count;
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
    <button type="button" data-fa="expressions">😊 表情差分を作る</button>
    <button type="button" data-fa="preview">▶️ 動き・声プレビュー</button>
    <button type="button" data-fa="background">🖼 背景を作る</button>
    <button type="button" data-fa="onetap">🚀 ワンタップ完成</button>
  `;
  const leftPanel = document.querySelector(".left-panel");
  if (leftPanel) leftPanel.appendChild(panel);
  else document.body.appendChild(panel);
  panel.addEventListener("click", event => {
    const action = event.target.dataset?.fa;
    if (action === "expressions") generateExpressions(state);
    if (action === "preview") openPreviewModal(state);
    if (action === "background") openBackgroundModal();
    if (action === "onetap") oneTapComplete(state);
  });
}
