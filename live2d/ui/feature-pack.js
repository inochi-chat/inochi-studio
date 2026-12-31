// =========================
// 機能強化パック（スマホ向け）
// 切り抜き / パーツ分け補助 / 自動セットアップ /
// 画像を綺麗に / 複製・反転・表示・ロック / PNG書き出し /
// 書き出しチェック
// main.js に2行足すだけ:
//   import { initializeFeaturePack } from "./ui/feature-pack.js?v=10400";
//   initializeFeaturePack(state);
// =========================

import { createPart, duplicatePart, setPartVisibility, setPartLocked } from "../parts/part-manager.js?v=10100";
import { trimAllParts } from "../parts/part-trim.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=11700";
import {
  applyChatRigPreset,
  downloadChatCharacter
} from "../core/chat-link.js?v=11700";
import { normalizeExportPose } from "../core/project-serializer.js?v=11700";
import { ensureGuideAlignButton, ensureManualGuideButton } from "./guide-align.js?v=11100";
import { openStage2Modal } from "./stage2-extract.js?v=10200";
import { openMouthSplitModal } from "./mouth-split.js?v=11000";

// ---------- 共通 ----------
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
  el._timer = setTimeout(() => el.classList.remove("show"), 2600);
}

function selectedPart(state) {
  return (state.parts || []).find(
    part => part.id === state.selectedPartId) || null;
}

function largestPart(state) {
  return (state.parts || [])
    .filter(part => part.image
      && !String(part.name || "").startsWith("region:"))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;
}

function targetPart(state) {
  return selectedPart(state) || largestPart(state);
}

function imageSize(image) {
  return {
    w: image.naturalWidth || image.width,
    h: image.naturalHeight || image.height
  };
}

function toCanvas(image, maxSide = 1600) {
  const { w, h } = imageSize(image);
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

// ---------- 切り抜き（背景除去） ----------
// 縁からつながっている「背景色に近い」範囲だけを透明にする。
// キャラ内部の白い服などは縁とつながっていないので残る。
export function removeBackgroundData(data, width, height,
  tolerance = 42, feather = 2) {
  // 背景色 = 縁ピクセルの中央値
  const border = [];
  for (let x = 0; x < width; x += 4) {
    border.push(x * 4, ((height - 1) * width + x) * 4);
  }
  for (let y = 0; y < height; y += 4) {
    border.push(y * width * 4, (y * width + width - 1) * 4);
  }
  const median = channel => {
    const values = border.map(i => data[i + channel])
      .sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  };
  const bg = [median(0), median(1), median(2)];

  const distance = i => {
    const dr = data[i] - bg[0];
    const dg = data[i + 1] - bg[1];
    const db = data[i + 2] - bg[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const removed = new Uint8Array(width * height);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (removed[p]) return;
    if (distance(p * 4) <= tolerance) {
      removed[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x++) { push(x, 0); push(x, height - 1); }
  for (let y = 0; y < height; y++) { push(0, y); push(width - 1, y); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    const y = (p / width) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }

  // 縁ぼかし: 背景に近い度合いで半透明にする帯を作る
  const band = Math.max(8, tolerance * 0.9);
  let removedCount = 0;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    if (removed[p]) {
      data[i + 3] = 0;
      removedCount++;
    } else if (feather > 0) {
      const d = distance(i);
      if (d < tolerance + band) {
        const nearRemoved =
          (p % width > 0 && removed[p - 1])
          || (p % width < width - 1 && removed[p + 1])
          || (p >= width && removed[p - width])
          || (p < width * (height - 1) && removed[p + width]);
        if (nearRemoved) {
          const ratio = Math.max(0,
            Math.min(1, (d - tolerance) / band));
          data[i + 3] = Math.round(data[i + 3]
            * (0.25 + 0.75 * ratio));
          // 白フチ軽減: 背景色の混ざりを少し引く
          for (let c = 0; c < 3; c++) {
            data[i + c] = Math.max(0, Math.min(255,
              Math.round((data[i + c] - bg[c] * (1 - ratio))
                / Math.max(0.35, ratio))));
          }
        }
      }
    }
  }
  return { removedCount, bg };
}

function openCutoutModal(state) {
  const part = targetPart(state);
  if (!part) {
    toast("先に画像を読み込んでね");
    return;
  }

  const original = toCanvas(part.image, 1600);
  const work = toCanvas(part.image, 1600);
  const undoStack = [];
  let brushMode = "erase";
  let brushSize = 36;

  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>✂️ 背景を切り抜く</h2>
      <p class="feature-note">「自動で切り抜く」を押して、
      残った所はブラシで消してね。消しすぎたら「戻すブラシ」。</p>
      <div class="feature-canvas-wrap">
        <canvas class="feature-canvas"></canvas>
      </div>
      <label class="feature-slider">強さ
        <input type="range" class="feature-tolerance"
          min="12" max="110" value="42">
      </label>
      <div class="feature-row">
        <button type="button" class="feature-auto">自動で切り抜く</button>
        <button type="button" class="feature-undo">↶ 戻す</button>
      </div>
      <div class="feature-row">
        <button type="button" class="feature-erase active">消すブラシ</button>
        <button type="button" class="feature-restore">戻すブラシ</button>
      </div>
      <label class="feature-slider">ブラシの大きさ
        <input type="range" class="feature-brush"
          min="8" max="120" value="36">
      </label>
      <div class="feature-row">
        <button type="button" class="feature-apply">このパーツに適用</button>
        <button type="button" class="feature-apply-new">新しいパーツにする</button>
      </div>
      <button type="button" class="feature-close">閉じる</button>
    </div>`;
  document.body.appendChild(modal);

  const canvas = modal.querySelector(".feature-canvas");
  canvas.width = work.width;
  canvas.height = work.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const redraw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(work, 0, 0);
  };
  redraw();

  const snapshot = () => {
    undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStack.length > 12) undoStack.shift();
  };

  modal.querySelector(".feature-auto").addEventListener("click", () => {
    snapshot();
    const tolerance = Number(
      modal.querySelector(".feature-tolerance").value);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { removedCount } = removeBackgroundData(
      imageData.data, canvas.width, canvas.height, tolerance, 2);
    ctx.putImageData(imageData, 0, 0);
    work.getContext("2d").clearRect(0, 0, work.width, work.height);
    work.getContext("2d").drawImage(canvas, 0, 0);
    const ratio = Math.round(
      removedCount / (canvas.width * canvas.height) * 100);
    toast(ratio > 2
      ? `背景を${ratio}%切り抜きました`
      : "背景が見つかりません。強さを上げてみてね");
  });

  modal.querySelector(".feature-undo").addEventListener("click", () => {
    const prev = undoStack.pop();
    if (!prev) { toast("戻せる作業がありません"); return; }
    ctx.putImageData(prev, 0, 0);
    work.getContext("2d").clearRect(0, 0, work.width, work.height);
    work.getContext("2d").drawImage(canvas, 0, 0);
  });

  const eraseButton = modal.querySelector(".feature-erase");
  const restoreButton = modal.querySelector(".feature-restore");
  const setBrush = mode => {
    brushMode = mode;
    eraseButton.classList.toggle("active", mode === "erase");
    restoreButton.classList.toggle("active", mode === "restore");
  };
  eraseButton.addEventListener("click", () => setBrush("erase"));
  restoreButton.addEventListener("click", () => setBrush("restore"));
  modal.querySelector(".feature-brush").addEventListener("input", e => {
    brushSize = Number(e.target.value);
  });

  let drawing = false;
  const brushAt = event => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * canvas.width;
    const y = (event.clientY - rect.top) / rect.height * canvas.height;
    const r = brushSize / rect.width * canvas.width / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    if (brushMode === "erase") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    } else {
      ctx.drawImage(original, 0, 0);
    }
    ctx.restore();
  };
  canvas.addEventListener("pointerdown", event => {
    drawing = true;
    snapshot();
    canvas.setPointerCapture(event.pointerId);
    brushAt(event);
  });
  canvas.addEventListener("pointermove", event => {
    if (drawing) brushAt(event);
  });
  const endDraw = () => {
    if (!drawing) return;
    drawing = false;
    work.getContext("2d").clearRect(0, 0, work.width, work.height);
    work.getContext("2d").drawImage(canvas, 0, 0);
  };
  canvas.addEventListener("pointerup", endDraw);
  canvas.addEventListener("pointercancel", endDraw);

  const finish = asNew => {
    const result = document.createElement("canvas");
    result.width = canvas.width;
    result.height = canvas.height;
    result.getContext("2d").drawImage(canvas, 0, 0);
    if (asNew) {
      const created = createPart(state, {
        name: `${part.name} 切り抜き`,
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
    toast("切り抜きを適用しました");
  };
  modal.querySelector(".feature-apply")
    .addEventListener("click", () => finish(false));
  modal.querySelector(".feature-apply-new")
    .addEventListener("click", () => finish(true));
  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());
}

// ---------- パーツ分け補助 ----------
const REGION_PARTS = [
  { label: "前髪", name: "front hair", category: "前髪",
    rect: [0.16, 0.01, 0.68, 0.30] },
  { label: "顔", name: "face", category: "顔",
    rect: [0.24, 0.07, 0.52, 0.36] },
  { label: "左目", name: "irides-l", category: "虹彩",
    rect: [0.28, 0.16, 0.17, 0.10] },
  { label: "右目", name: "irides-r", category: "虹彩",
    rect: [0.55, 0.16, 0.17, 0.10] },
  { label: "口", name: "mouth", category: "口",
    rect: [0.42, 0.30, 0.16, 0.08] },
  { label: "左耳", name: "ears-l", category: "耳",
    rect: [0.10, 0.00, 0.24, 0.20] },
  { label: "右耳", name: "ears-r", category: "耳",
    rect: [0.66, 0.00, 0.24, 0.20] },
  { label: "体", name: "body", category: "体",
    rect: [0.14, 0.40, 0.72, 0.60] },
  { label: "しっぽ", name: "tail", category: "しっぽ",
    rect: [0.66, 0.52, 0.32, 0.42] }
];

function cropFeatheredPart(basePart, region) {
  const source = toCanvas(basePart.image, 1600);
  const [rx, ry, rw, rh] = region.rect;
  const sx = Math.round(rx * source.width);
  const sy = Math.round(ry * source.height);
  const sw = Math.max(1, Math.round(rw * source.width));
  const sh = Math.max(1, Math.round(rh * source.height));
  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  // 楕円の縁をぼかしたマスクで切り取る（境目が目立たない）
  const mask = document.createElement("canvas");
  mask.width = sw;
  mask.height = sh;
  const mctx = mask.getContext("2d");
  const grad = mctx.createRadialGradient(
    sw / 2, sh / 2, Math.min(sw, sh) * 0.28,
    sw / 2, sh / 2, Math.max(sw, sh) * 0.52);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.78, "rgba(0,0,0,1)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  mctx.fillStyle = grad;
  mctx.save();
  mctx.translate(sw / 2, sh / 2);
  mctx.scale(1, sh / sw);
  mctx.beginPath();
  mctx.arc(0, 0, sw / 2, 0, Math.PI * 2);
  mctx.fill();
  mctx.restore();
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mask, 0, 0);
  return {
    image: canvas,
    x: basePart.x + rx * basePart.width,
    y: basePart.y + ry * basePart.height,
    width: rw * basePart.width,
    height: rh * basePart.height
  };
}

function openRegionModal(state) {
  const basePart = largestPart(state);
  if (!basePart) {
    toast("先にイラストを読み込んでね");
    return;
  }
  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🧩 パーツ分け補助</h2>
      <p class="feature-note">作りたいパーツをタップすると、
      イラストからその範囲を切り取ってパーツにします。
      位置や大きさはあとで調整してね。</p>
      <div class="feature-grid"></div>
      <button type="button" class="feature-close">閉じる</button>
    </div>`;
  document.body.appendChild(modal);
  const grid = modal.querySelector(".feature-grid");
  for (const region of REGION_PARTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = region.label;
    button.addEventListener("click", () => {
      const cropped = cropFeatheredPart(basePart, region);
      const created = createPart(state, {
        name: region.name,
        image: cropped.image,
        x: cropped.x, y: cropped.y,
        width: cropped.width, height: cropped.height
      });
      created.category = region.category;
      state.refreshPartList?.();
      state.requestRender?.();
      toast(`${region.label}パーツを作りました`);
    });
    grid.appendChild(button);
  }
  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());
}

// ---------- 自動セットアップ（パラメータ＋連動） ----------
const AUTO_BINDINGS = [
  // [カテゴリ, パラメータ, プロパティ, 出力min, 出力max]
  ["体", "ParamBreath", "y", 0, -6],
  ["上半身の服", "ParamBreath", "y", 0, -6],
  ["顔", "ParamAngleZ", "rotation", -4, 4],
  ["前髪", "ParamAngleZ", "rotation", -5, 5],
  ["後ろ髪", "ParamAngleZ", "rotation", -3, 3],
  ["虹彩", "ParamEyeBallX", "x", -4, 4],
  ["虹彩", "ParamEyeBallY", "y", -3, 3],
  ["まつ毛", "ParamEyeLOpen", "scaleY", 0.12, 1],
  ["口", "ParamMouthOpenY", "scaleY", 1, 1.3],
  ["耳", "ParamAngleZ", "rotation", -6, 6],
  ["しっぽ", "ParamBreath", "rotation", -3, 3]
];

function autoSetup(state) {
  if (!state.parts?.length) {
    toast("先にパーツを用意してね");
    return;
  }
  applyChatRigPreset(state);
  if (!Array.isArray(state.bindings)) state.bindings = [];
  let nextId = Math.max(0, ...state.bindings.map(
    b => Number(String(b.id).match(/binding_(\d+)/)?.[1] || 0))) + 1;
  let added = 0;
  for (const part of state.parts) {
    if (String(part.name || "").startsWith("region:")) continue;
    for (const [category, parameterId, property, outMin, outMax]
      of AUTO_BINDINGS) {
      if (part.category !== category) continue;
      const exists = state.bindings.some(b =>
        b.targetId === part.id && b.parameterId === parameterId
        && b.property === property);
      if (exists) continue;
      const parameter = state.parameters.find(p => p.id === parameterId);
      state.bindings.push({
        id: `binding_${nextId++}`,
        parameterId,
        targetType: "part",
        targetId: part.id,
        property,
        inputMin: parameter?.min ?? 0,
        inputMax: parameter?.max ?? 1,
        outputMin: outMin,
        outputMax: outMax,
        enabled: true,
        createdAt: Date.now()
      });
      added++;
    }
  }
  state.refreshPartList?.();
  state.requestRender?.();
  toast(added
    ? `自動セットアップ完了（連動${added}件追加）`
    : "もうセットアップ済みです");
}

// ---------- 画像を綺麗に（拡大＋シャープ） ----------
function enhancePart(state) {
  const part = targetPart(state);
  if (!part) { toast("先に画像を読み込んでね"); return; }
  const { w, h } = imageSize(part.image);
  const scale = Math.min(1.6, 2048 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(part.image, 0, 0, canvas.width, canvas.height);
  // アンシャープマスク（軽いシャープ化）
  const src = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const out = ctx.createImageData(canvas.width, canvas.height);
  const d = src.data;
  const o = out.data;
  const W = canvas.width;
  const amount = 0.55;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = d[i + c];
        const blur = (
          d[i + c - 4] ?? center) + (d[i + c + 4] ?? center)
          + (d[i + c - W * 4] ?? center) + (d[i + c + W * 4] ?? center);
        o[i + c] = Math.max(0, Math.min(255,
          center + (center - blur / 4) * amount));
      }
      o[i + 3] = d[i + 3];
    }
  }
  ctx.putImageData(out, 0, 0);
  part.image = canvas;
  state.requestRender?.();
  toast("画像を綺麗にしました");
}

// ---------- PNG書き出し ----------
function exportPng(state) {
  const liveParts = (state.parts || []).filter(
    part => part.visible !== false && part.image
      && !String(part.name || "").startsWith("region:"));
  if (!liveParts.length) { toast("パーツがありません"); return; }
  // D-1: PNGも基準姿勢で書き出す。複製パーツだけを正規化し、
  // 画面上の姿勢・自動モーションはそのまま継続する。
  const exportData = {
    parts: liveParts.map(part => ({ ...part })),
    parameters: (state.parameters || []).map(item => ({ ...item })),
    bindings: state.bindings || [],
    animations: state.animations || [],
    deformers: [],
    meshes: []
  };
  normalizeExportPose(exportData, state);
  const parts = exportData.parts;
  const minX = Math.min(...parts.map(p => p.x));
  const minY = Math.min(...parts.map(p => p.y));
  const maxX = Math.max(...parts.map(p => p.x + p.width));
  const maxY = Math.max(...parts.map(p => p.y + p.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(maxX - minX));
  canvas.height = Math.max(1, Math.round(maxY - minY));
  const ctx = canvas.getContext("2d");
  for (const part of parts) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, part.opacity ?? 1);
    ctx.translate(part.x - minX + part.width / 2,
      part.y - minY + part.height / 2);
    ctx.rotate((part.rotation || 0) * Math.PI / 180);
    ctx.scale(part.scaleX ?? 1, part.scaleY ?? 1);
    ctx.drawImage(part.image,
      -part.width / 2, -part.height / 2, part.width, part.height);
    ctx.restore();
  }
  canvas.toBlob(blob => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${state.project?.name || "inochi-model"}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("PNGを書き出しました");
  }, "image/png");
}

// ---------- 書き出しチェック ----------
export function exportWarnings(state) {
  const warnings = [];
  const parts = (state.parts || []).filter(
    part => part.visible !== false && part.image
      && !String(part.name || "").startsWith("region:"));
  if (!parts.length) {
    warnings.push("パーツがまだありません");
    return warnings;
  }
  const categories = new Set(parts.map(part => part.category));
  const hasGuide = (state.parts || []).some(
    part => String(part.name || "").startsWith("region:"));
  if (!hasGuide) {
    if (!categories.has("口")) {
      warnings.push("口パーツがありません（口パクしません）");
    }
    if (!categories.has("虹彩") && !categories.has("まつ毛")) {
      warnings.push("目パーツがありません（まばたきしません）");
    }
    if (parts.length === 1) {
      warnings.push("パーツが1つだけです。"
        + "エス／花火用プリセットかパーツ分け補助がおすすめです");
    }
  }
  return warnings;
}

function checkedExport(state) {
  const warnings = exportWarnings(state);
  if (warnings.length) {
    const ok = confirm(
      "気になるところがあります:\n・"
      + warnings.join("\n・")
      + "\n\nこのまま書き出しますか？");
    if (!ok) return;
  }
  try {
    downloadChatCharacter(state);
    toast("書き出しました。チャットの「キャラ読込」で選んでね");
  } catch (error) {
    alert("書き出しに失敗しました: " + error.message);
  }
}


// ---------- 余白一括トリム ----------
function openTrimModal(state) {
  document.getElementById("trimModal")?.remove();
  const modal = document.createElement("div");
  modal.id = "trimModal";
  modal.className = "feature-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h3>✂️ 余白を一括トリム</h3>
      <p>全パーツの透明な余白を切り取ります。位置と見た目は変わりません（↶で戻せます）。</p>
      <label><input type="checkbox" id="trimWebp"> WebP化して軽くする</label>
      <label>最大の辺
        <select id="trimMaxSide">
          <option value="0">そのまま</option>
          <option value="2048">2048px</option>
          <option value="1536">1536px</option>
          <option value="1024">1024px</option>
        </select>
      </label>
      <div class="feature-modal-actions">
        <button type="button" id="trimCancel">やめる</button>
        <button type="button" id="trimRun">トリムする</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector("#trimCancel").onclick = () => modal.remove();
  modal.querySelector("#trimRun").onclick = async () => {
    const webp = modal.querySelector("#trimWebp").checked;
    const maxSide = Number(modal.querySelector("#trimMaxSide").value) || 0;
    modal.remove();
    recordHistory(state);
    const r = await trimAllParts(state, { webp, maxSide });
    recordHistory(state);
    state.refreshPartList?.();
    state.requestRender?.();
    toast((r.trimmed
      ? `${r.trimmed}パーツをトリムしました（画像面積 約${r.reduction}%減）`
      : "トリムできる余白はありませんでした")
      + (r.skippedLocked
        ? `（🔒固定中${r.skippedLocked}件はそのまま）` : ""));
  };
}

// ---------- パネル ----------
export function initializeFeaturePack(state) {
  const importButton = document.getElementById("importImageButton");
  if (!importButton) return;
  const existingPack = document.getElementById("featurePack");
  if (existingPack) {
    // 再初期化でも 🎯ボタンだけは欠けていれば補う (重複はしない)
    ensureGuideAlignButton(state,
      existingPack.querySelector(".feature-grid") || existingPack,
      { id: "guideAlignFeatureButton", prepend: true });
    ensureManualGuideButton(state,
      existingPack.querySelector(".feature-grid") || existingPack,
      { id: "manualGuideFeatureButton" });
    return;
  }

  const section = document.createElement("section");
  section.className = "panel-section feature-pack";
  section.id = "featurePack";
  section.innerHTML = `
    <div class="panel-title">✨ 便利機能</div>
    <div class="feature-grid">
      <button type="button" data-feature="cutout">✂️ 背景を切り抜く</button>
      <button type="button" data-feature="regions">🧩 パーツ分け補助</button>
      <button type="button" data-feature="stage2">👁 目・口を画像から生成</button>
      <button type="button" data-feature="mouth-split" style="min-height:44px">👄 口を上唇・下唇・中に分ける</button>
      <button type="button" data-feature="auto">⚙️ 自動セットアップ</button>
      <button type="button" data-feature="enhance">🪄 画像を綺麗に</button>
      <button type="button" data-feature="duplicate">⧉ 複製</button>
      <button type="button" data-feature="flip">⇋ 左右反転</button>
      <button type="button" data-feature="visible">👁 表示／非表示</button>
      <button type="button" data-feature="lock">🔒 固定 切替</button>
      <button type="button" data-feature="png">🖼 PNG書き出し</button>
      <button type="button" data-feature="trim">✂️ 余白を一括トリム</button>
      <button type="button" data-feature="export">✅ チェックして書き出し</button>
    </div>`;
  // 注意: Element.after() は undefined を返すので
  // `a?.after(section) || b.after(section)` と書くと両方実行され、
  // section がパーツ一覧セクションの中へ移動してしまう（?v=4600で修正）。
  // その状態だとサイドパネルが便利ペインへ拾えず、便利機能が
  // 部品ペインの奥に埋まって見えなくなっていた。
  const hostSection = importButton.closest(".panel-section");
  if (hostSection) hostSection.after(section);
  else importButton.after(section);

  // 🎯ガイドを顔に合わせる (?v=7600): ✨便利機能の先頭に常時表示。
  // ガイド表示ON/OFF・プリセットの有無に関係なく見える。
  // …メニュー側 (chat-link) と合わせて2か所から押せる。
  ensureGuideAlignButton(state,
    section.querySelector(".feature-grid") || section,
    { id: "guideAlignFeatureButton", prepend: true });
  // ✋顔ガイドを自分で作る (?v=11100): 🎯の隣に常時表示
  ensureManualGuideButton(state,
    section.querySelector(".feature-grid") || section,
    { id: "manualGuideFeatureButton" });

  section.addEventListener("click", event => {
    const button = event.target.closest("[data-feature]");
    if (!button) return;
    const part = selectedPart(state);
    switch (button.dataset.feature) {
      case "cutout": openCutoutModal(state); break;
      case "regions": openRegionModal(state); break;
      case "stage2":
        toast("目・口を解析中…");
        try { openStage2Modal(state, toast); }
        catch (e) { toast("解析でエラー: " + (e?.message || e)); }
        break;
      case "mouth-split":
        toast("口を解析中…");
        try { openMouthSplitModal(state, toast); }
        catch (e) { toast("解析でエラー: " + (e?.message || e)); }
        break;
      case "auto": autoSetup(state); break;
      case "enhance": enhancePart(state); break;
      case "trim": openTrimModal(state); break;
      case "export": checkedExport(state); break;
      case "png": exportPng(state); break;
      case "duplicate":
        if (!part) { toast("パーツを選んでね"); break; }
        duplicatePart(state, part.id);
        toast("複製しました");
        break;
      case "flip":
        if (!part) { toast("パーツを選んでね"); break; }
        if (part.locked) { toast("ロック中だよ"); break; }
        recordHistory(state);
        part.scaleX = -(part.scaleX ?? 1);
        if (Number.isFinite(part.anchorX)) part.anchorX = 1 - part.anchorX;
        if (Number.isFinite(part.pivotX)) part.pivotX = 1 - part.pivotX;
        recordHistory(state);
        state.requestRender?.();
        toast("左右反転しました");
        break;
      case "visible":
        if (!part) { toast("パーツを選んでね"); break; }
        setPartVisibility(state, part.id, part.visible === false);
        state.requestRender?.();
        toast(part.visible ? "表示しました" : "非表示にしました");
        break;
      case "lock":
        if (!part) { toast("パーツを選んでね"); break; }
        setPartLocked(state, part.id, !part.locked);
        toast(part.locked ? "🔒固定しました（自動では動かしません）" : "固定を外しました");
        break;
    }
  });
}
