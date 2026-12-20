// =========================
// AI切り抜き強化（スマホ向け）
// MODNet（軽量・人物マッティング）/ RMBG-1.4（高画質）
// transformers.js で端末内実行。画像はサーバーへ送らない。
// モデルはこの画面を開いて実行したときだけ読み込む。
// main.js に2行足すだけ:
//   import { initializeAiCutout } from "./ai/ai-cutout.js?v=1230";
//   initializeAiCutout(state);
// =========================

import { createPart } from "../parts/part-manager.js";

const MODELS = {
  modnet: {
    label: "軽量（MODNet・約26MB）",
    id: "Xenova/modnet",
    note: "人物・髪の毛に強い。スマホ向け"
  },
  rmbg: {
    label: "高画質（RMBG-1.4・約44MB）",
    id: "briaai/RMBG-1.4",
    note: "花や風景の背景にも強い。非商用ライセンス"
  }
};

const TRANSFORMERS_CDN =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.2/+esm";

// ---------- 純粋な画像処理（Nodeでもテスト可能） ----------

// アルファをぼかす（分離型ボックスブラー、半径0〜8）
export function blurAlpha(alpha, width, height, radius) {
  if (!radius || radius < 0.5) return alpha;
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(alpha.length);
  const out = new Float32Array(alpha.length);
  for (let y = 0; y < height; y++) {
    let sum = 0;
    const row = y * width;
    for (let x = -r; x <= r; x++) {
      sum += alpha[row + Math.min(width - 1, Math.max(0, x))];
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / (2 * r + 1);
      const xa = Math.max(0, x - r);
      const xb = Math.min(width - 1, x + r + 1);
      sum += alpha[row + xb] - alpha[row + xa];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) {
      sum += tmp[Math.min(height - 1, Math.max(0, y)) * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / (2 * r + 1);
      const ya = Math.max(0, y - r);
      const yb = Math.min(height - 1, y + r + 1);
      sum += tmp[yb * width + x] - tmp[ya * width + x];
    }
  }
  return out;
}

// 縁を削る（負）／広げる（正）: しきい値をずらしてから
// なめらかなカーブでアルファ化する
export function shrinkGrowAlpha(alpha, amount) {
  // amount: -5..5 → しきい値 0.5∓0.35
  const threshold = 0.5 - amount * 0.07;
  const softness = 0.18;
  const out = new Float32Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) {
    let a = (alpha[i] - (threshold - softness)) / (softness * 2);
    a = Math.max(0, Math.min(1, a));
    out[i] = a * a * (3 - 2 * a);
  }
  return out;
}

// マスク全体の整え: ぼかし→縁調整→小さいゴミ除去
export function refineMask(alpha, width, height, options = {}) {
  const smooth = options.smooth ?? 1.2;
  const edge = options.edge ?? 0;
  let result = blurAlpha(alpha, width, height, smooth);
  result = shrinkGrowAlpha(result, edge);
  // 孤立した薄いゴミ（背景の花びら等）を落とす
  const cleaned = new Float32Array(result);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (result[p] > 0.03 && result[p] < 0.45) {
        const neighbors =
          result[p - 1] + result[p + 1]
          + result[p - width] + result[p + width];
        if (neighbors < 0.35) cleaned[p] = 0;
      }
    }
  }
  return cleaned;
}

// 背景色の推定（アルファが低い縁ピクセルの中央値）
export function estimateBackground(data, alpha, width, height) {
  const samples = [[], [], []];
  const step = Math.max(1, Math.floor(Math.max(width, height) / 200));
  for (let x = 0; x < width; x += step) {
    for (const y of [0, height - 1]) {
      const p = y * width + x;
      if (alpha[p] < 0.2) {
        for (let c = 0; c < 3; c++) samples[c].push(data[p * 4 + c]);
      }
    }
  }
  for (let y = 0; y < height; y += step) {
    for (const x of [0, width - 1]) {
      const p = y * width + x;
      if (alpha[p] < 0.2) {
        for (let c = 0; c < 3; c++) samples[c].push(data[p * 4 + c]);
      }
    }
  }
  return samples.map(values => {
    if (!values.length) return 255;
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
}

// フチ除去: 半透明の縁から背景色の混ざりを引く
export function decontaminate(data, alpha, bg, strength = 0.8) {
  const out = new Uint8ClampedArray(data);
  for (let p = 0; p < alpha.length; p++) {
    const a = alpha[p];
    const i = p * 4;
    out[i + 3] = Math.round(a * 255);
    if (a > 0.02 && a < 0.98 && strength > 0) {
      const keep = Math.max(0.25, a);
      for (let c = 0; c < 3; c++) {
        const cleaned = (data[i + c] - bg[c] * (1 - a)) / keep;
        out[i + c] = Math.max(0, Math.min(255, Math.round(
          data[i + c] * (1 - strength) + cleaned * strength)));
      }
    }
  }
  return out;
}

// ---------- 共通UI ----------
function toast(message) {
  let el = document.getElementById("featureToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "featureToast";
    el.className = "feature-toast";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 3000);
}

function targetPart(state) {
  const parts = (state.parts || []).filter(part => part.image
    && !String(part.name || "").startsWith("region:"));
  return parts.find(part => part.id === state.selectedPartId)
    || parts.sort((a, b) =>
      b.width * b.height - a.width * a.height)[0]
    || null;
}

function toCanvas(image, maxSide = 1600) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- AIモデル（遅延読み込み＋キャッシュ） ----------
const pipelines = new Map();
let RawImageClass = null;

async function loadPipeline(modelKey, onProgress) {
  if (pipelines.has(modelKey)) return pipelines.get(modelKey);
  onProgress("AIの部品を読み込んでいます…");
  const transformers = await import(TRANSFORMERS_CDN);
  const { pipeline, env, RawImage } = transformers;
  RawImageClass = RawImage;
  env.allowLocalModels = false;
  // ブラウザキャッシュにモデルを残す（2回目から速い）
  env.useBrowserCache = true;

  const progressCallback = info => {
    if (info.status === "progress" && info.total) {
      const percent = Math.round(info.loaded / info.total * 100);
      onProgress(`AIモデルをダウンロード中… ${percent}%`
        + "（初回だけ。Wi-Fi推奨）");
    } else if (info.status === "ready") {
      onProgress("AIモデル準備完了");
    }
  };

  let pipe = null;
  let lastError = null;
  // iPhoneではWASM+通常精度が一番安定する。
  // ダメなら精度・実行方式を変えて順に試す
  const attempts = [
    { device: "wasm", dtype: "fp32" },
    { device: "wasm", dtype: "q8" },
    { device: "webgpu", dtype: "fp32" }
  ];
  for (const attempt of attempts) {
    try {
      onProgress("AIモデルを読み込んでいます…");
      pipe = await pipeline("background-removal", MODELS[modelKey].id, {
        dtype: attempt.dtype,
        device: attempt.device,
        progress_callback: progressCallback
      });
      break;
    } catch (error) {
      lastError = error;
      console.warn(
        `AI cutout ${attempt.device}/${attempt.dtype} failed:`, error);
    }
  }
  if (!pipe) throw lastError || new Error("AIモデルを読み込めませんでした");
  pipelines.set(modelKey, pipe);
  return pipe;
}

async function runAiMask(modelKey, sourceCanvas, onProgress) {
  const pipe = await loadPipeline(modelKey, onProgress);
  onProgress("AIがキャラを見分けています…");
  // 推論は長辺1024まで（スマホ速度）。マスクは後で拡大する
  const inferCanvas = toCanvas(sourceCanvas, 1024);
  try {
    // blob URL経由はiPhoneで失敗することがあるので、
    // ピクセルを直接RawImageにして渡す
    const ictx = inferCanvas.getContext("2d", { willReadFrequently: true });
    const pixels = ictx.getImageData(
      0, 0, inferCanvas.width, inferCanvas.height);
    const input = new RawImageClass(
      new Uint8ClampedArray(pixels.data),
      inferCanvas.width, inferCanvas.height, 4);
    const output = await pipe(input);
    const first = Array.isArray(output) ? output[0] : output;
    const maskImage = first?.mask || first;
    if (!maskImage?.data) {
      throw new Error("AIマスクを取得できませんでした");
    }
    // RawImage → アルファ配列（元サイズへ拡大）
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = maskImage.width;
    maskCanvas.height = maskImage.height;
    const mctx = maskCanvas.getContext("2d", { willReadFrequently: true });
    const imageData = mctx.createImageData(
      maskImage.width, maskImage.height);
    const channels = maskImage.channels || 1;
    // 4チャンネル画像が返る場合はアルファをマスクとして使う
    const channelIndex = channels === 4 ? 3 : 0;
    for (let p = 0; p < maskImage.width * maskImage.height; p++) {
      const value = maskImage.data[p * channels + channelIndex];
      imageData.data[p * 4] = value;
      imageData.data[p * 4 + 1] = value;
      imageData.data[p * 4 + 2] = value;
      imageData.data[p * 4 + 3] = 255;
    }
    mctx.putImageData(imageData, 0, 0);
    const scaled = document.createElement("canvas");
    scaled.width = sourceCanvas.width;
    scaled.height = sourceCanvas.height;
    const sctx = scaled.getContext("2d", { willReadFrequently: true });
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(maskCanvas, 0, 0, scaled.width, scaled.height);
    const scaledData = sctx.getImageData(
      0, 0, scaled.width, scaled.height).data;
    const alpha = new Float32Array(scaled.width * scaled.height);
    for (let p = 0; p < alpha.length; p++) {
      alpha[p] = scaledData[p * 4] / 255;
    }
    return alpha;
  } catch (error) {
    // 失敗したパイプラインは捨てて次回作り直す
    pipelines.delete(modelKey);
    throw error;
  }
}

// ---------- モーダル ----------
function openAiCutoutModal(state) {
  const part = targetPart(state);
  if (!part) {
    toast("先に画像を読み込んでね");
    return;
  }

  const source = toCanvas(part.image, 1600);
  const W = source.width;
  const H = source.height;
  const sourceData = source.getContext("2d")
    .getImageData(0, 0, W, H).data;

  let baseAlpha = null;      // AIマスク（整え前）
  let editedAlpha = null;    // ブラシ編集込み
  const undoStack = [];
  let brushMode = "erase";
  let brushSize = 36;
  let running = false;
  let cancelled = false;

  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🤖 AI切り抜き</h2>
      <p class="feature-note">花や風景の背景でもAIが見分けます。
      画像は端末の中だけで処理されます。</p>
      <div class="feature-row">
        <button type="button" class="ai-model active"
          data-model="modnet">${MODELS.modnet.label}</button>
        <button type="button" class="ai-model"
          data-model="rmbg">${MODELS.rmbg.label}</button>
      </div>
      <p class="feature-note ai-model-note">${MODELS.modnet.note}</p>
      <div class="feature-canvas-wrap ai-preview-checker">
        <canvas class="feature-canvas"></canvas>
      </div>
      <div class="feature-row">
        <button type="button" class="ai-bg active"
          data-bg="checker">市松</button>
        <button type="button" class="ai-bg" data-bg="white">白</button>
        <button type="button" class="ai-bg" data-bg="dark">黒</button>
        <button type="button" class="ai-before">元画像</button>
      </div>
      <p class="feature-note ai-status" role="status"></p>
      <div class="feature-row">
        <button type="button" class="ai-run">🤖 AIで切り抜く</button>
        <button type="button" class="ai-cancel" hidden>中止</button>
        <button type="button" class="ai-undo">↶ 戻す</button>
      </div>
      <label class="feature-slider">縁を削る ←→ 広げる
        <input type="range" class="ai-edge"
          min="-5" max="5" step="0.5" value="0">
      </label>
      <label class="feature-slider">なめらかさ
        <input type="range" class="ai-smooth"
          min="0" max="4" step="0.2" value="1.2">
      </label>
      <label class="feature-slider">フチの色を消す
        <input type="range" class="ai-decontaminate"
          min="0" max="100" value="80">
      </label>
      <div class="feature-row">
        <button type="button" class="ai-erase active">消すブラシ</button>
        <button type="button" class="ai-restore">戻すブラシ</button>
      </div>
      <label class="feature-slider">ブラシの大きさ
        <input type="range" class="ai-brush"
          min="8" max="140" value="36">
      </label>
      <div class="feature-row">
        <button type="button" class="ai-apply">このパーツに適用</button>
        <button type="button" class="ai-apply-new">新しいパーツにする</button>
      </div>
      <button type="button" class="feature-close">閉じる</button>
    </div>`;
  document.body.appendChild(modal);

  const canvas = modal.querySelector(".feature-canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const status = modal.querySelector(".ai-status");
  const wrap = modal.querySelector(".feature-canvas-wrap");
  let modelKey = "modnet";
  let showBefore = false;

  const render = () => {
    if (!editedAlpha || showBefore) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(source, 0, 0);
      return;
    }
    const edge = Number(modal.querySelector(".ai-edge").value);
    const smooth = Number(modal.querySelector(".ai-smooth").value);
    const strength =
      Number(modal.querySelector(".ai-decontaminate").value) / 100;
    const refined = refineMask(editedAlpha, W, H, { smooth, edge });
    const bg = estimateBackground(sourceData, refined, W, H);
    const out = decontaminate(sourceData, refined, bg, strength);
    ctx.putImageData(new ImageData(out, W, H), 0, 0);
  };
  render();

  const snapshot = () => {
    if (!editedAlpha) return;
    undoStack.push(new Float32Array(editedAlpha));
    if (undoStack.length > 12) undoStack.shift();
  };

  modal.querySelectorAll(".ai-model").forEach(button => {
    button.addEventListener("click", () => {
      modelKey = button.dataset.model;
      modal.querySelectorAll(".ai-model").forEach(b =>
        b.classList.toggle("active", b === button));
      modal.querySelector(".ai-model-note").textContent =
        MODELS[modelKey].note;
    });
  });

  modal.querySelectorAll(".ai-bg").forEach(button => {
    button.addEventListener("click", () => {
      wrap.className = `feature-canvas-wrap ai-preview-${button.dataset.bg}`;
      modal.querySelectorAll(".ai-bg").forEach(b =>
        b.classList.toggle("active", b === button));
    });
  });

  const beforeButton = modal.querySelector(".ai-before");
  beforeButton.addEventListener("pointerdown", () => {
    showBefore = true;
    render();
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
    beforeButton.addEventListener(type, () => {
      showBefore = false;
      render();
    });
  }

  const runButton = modal.querySelector(".ai-run");
  const cancelButton = modal.querySelector(".ai-cancel");
  runButton.addEventListener("click", async () => {
    if (running) return;
    running = true;
    cancelled = false;
    runButton.disabled = true;
    cancelButton.hidden = false;
    try {
      const alpha = await runAiMask(modelKey, source, message => {
        status.textContent = message;
      });
      if (cancelled) {
        status.textContent = "中止しました";
        return;
      }
      snapshot();
      baseAlpha = alpha;
      editedAlpha = new Float32Array(alpha);
      render();
      const kept = Math.round(
        alpha.reduce((sum, a) => sum + (a > 0.5 ? 1 : 0), 0)
        / alpha.length * 100);
      status.textContent =
        `切り抜けました（キャラ約${kept}%）。縁はスライダー、`
        + "残りはブラシで仕上げてね";
    } catch (error) {
      console.error(error);
      status.textContent =
        `AI切り抜きに失敗しました（${error?.message || error}）。通信を確認するか、「✂️ 背景を切り抜く」の自動切り抜きを使ってね`;
    } finally {
      running = false;
      runButton.disabled = false;
      cancelButton.hidden = true;
    }
  });
  cancelButton.addEventListener("click", () => {
    cancelled = true;
    status.textContent = "中止しています…";
  });

  modal.querySelector(".ai-undo").addEventListener("click", () => {
    const prev = undoStack.pop();
    if (!prev) { toast("戻せる作業がありません"); return; }
    editedAlpha = prev;
    render();
  });

  for (const selector of [".ai-edge", ".ai-smooth", ".ai-decontaminate"]) {
    modal.querySelector(selector)
      .addEventListener("input", render);
  }

  const eraseButton = modal.querySelector(".ai-erase");
  const restoreButton = modal.querySelector(".ai-restore");
  const setBrush = mode => {
    brushMode = mode;
    eraseButton.classList.toggle("active", mode === "erase");
    restoreButton.classList.toggle("active", mode === "restore");
  };
  eraseButton.addEventListener("click", () => setBrush("erase"));
  restoreButton.addEventListener("click", () => setBrush("restore"));
  modal.querySelector(".ai-brush").addEventListener("input", e => {
    brushSize = Number(e.target.value);
  });

  let drawing = false;
  const brushAt = event => {
    if (!editedAlpha) return;
    const rect = canvas.getBoundingClientRect();
    const cx = (event.clientX - rect.left) / rect.width * W;
    const cy = (event.clientY - rect.top) / rect.height * H;
    const r = brushSize / rect.width * W / 2;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d > 1) continue;
        const falloff = 1 - d * d;
        const p = y * W + x;
        if (brushMode === "erase") {
          editedAlpha[p] *= 1 - falloff;
        } else {
          const target = baseAlpha ? baseAlpha[p] : 1;
          editedAlpha[p] += (target - editedAlpha[p]) * falloff;
        }
      }
    }
    render();
  };
  canvas.addEventListener("pointerdown", event => {
    if (!editedAlpha) return;
    drawing = true;
    snapshot();
    canvas.setPointerCapture(event.pointerId);
    brushAt(event);
  });
  canvas.addEventListener("pointermove", event => {
    if (drawing) brushAt(event);
  });
  for (const type of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(type, () => { drawing = false; });
  }

  const finish = asNew => {
    if (!editedAlpha) {
      toast("先に「AIで切り抜く」を押してね");
      return;
    }
    render();
    const result = document.createElement("canvas");
    result.width = W;
    result.height = H;
    result.getContext("2d").drawImage(canvas, 0, 0);
    if (asNew) {
      const created = createPart(state, {
        name: `${part.name} AI切り抜き`,
        image: result,
        x: part.x, y: part.y,
        width: part.width, height: part.height
      });
      created.category = part.category || "未分類";
    } else {
      part.image = result;
    }
    modal.remove();
    state.refreshPartList?.();
    state.requestRender?.();
    toast("AI切り抜きを適用しました");
  };
  modal.querySelector(".ai-apply")
    .addEventListener("click", () => finish(false));
  modal.querySelector(".ai-apply-new")
    .addEventListener("click", () => finish(true));
  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());
}

export function initializeAiCutout(state) {
  if (document.getElementById("aiCutoutButton")) return;
  const featurePack = document.getElementById("featurePack");
  const importButton = document.getElementById("importImageButton");
  const anchor = featurePack || importButton;
  if (!anchor) return;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "aiCutoutButton";
  button.className = "wide-button ai-cutout-open";
  button.textContent = "🤖 AI切り抜き（花・風景背景OK）";
  anchor.after(button);
  button.addEventListener("click", () => openAiCutoutModal(state));
}
