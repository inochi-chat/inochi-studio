// =========================
// 軽量書き出し
// プロジェクトJSONの画像をWebP化・縮小・透明余白カットして
// ファイルを軽くする。全部端末内（無料・外部送信なし）。
// main.js に2行足すだけ:
//   import { initializeLightExport } from "./ui/light-export.js?v=2500";
//   initializeLightExport(state);
// =========================

import { createProjectData }
  from "../core/project-serializer.js?v=2500";

export const LIGHT_PRESETS = {
  high: { label: "高画質", quality: 0.92, maxSide: 2048, factor: 2 },
  mid: { label: "標準", quality: 0.85, maxSide: 1536, factor: 2 },
  light: { label: "軽い", quality: 0.75, maxSide: 1024, factor: 1.5 }
};

export function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

// 表示サイズ×factor と maxSide の小さい方まで縮小する目標サイズ
export function computeTargetSize(iw, ih, displayW, displayH, opts) {
  const capW = Math.max(16, Math.min(opts.maxSide,
    Math.ceil((displayW || iw) * opts.factor)));
  const capH = Math.max(16, Math.min(opts.maxSide,
    Math.ceil((displayH || ih) * opts.factor)));
  const scale = Math.min(1, capW / iw, capH / ih);
  return {
    width: Math.max(1, Math.round(iw * scale)),
    height: Math.max(1, Math.round(ih * scale)),
    scale
  };
}

// 透明余白を切った分、パーツの位置・大きさを合わせ直す。
// frac = {x,y,w,h} 元画像に対する残す範囲（0〜1）。
// 回転・反転（scale符号）込みで中心位置を保つ。
export function adjustPartForCrop(part, frac) {
  const w = part.width || 0;
  const h = part.height || 0;
  const sx = part.scaleX ?? 1;
  const sy = part.scaleY ?? 1;
  const rad = (part.rotation || 0) * Math.PI / 180;
  // 切り抜き範囲の中心が、元パーツ中心からどれだけずれるか（表示座標）
  const dx = (frac.x + frac.w / 2 - 0.5) * w * sx;
  const dy = (frac.y + frac.h / 2 - 0.5) * h * sy;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  const newW = w * frac.w;
  const newH = h * frac.h;
  return {
    ...part,
    x: (part.x || 0) + w / 2 + rx - newW / 2,
    y: (part.y || 0) + h / 2 + ry - newH / 2,
    width: newW,
    height: newH
  };
}

// メッシュ頂点（x/yはパーツ内px、u/vは0〜1）を切り抜きに合わせる
export function remapMeshForCrop(mesh, partW, partH, frac) {
  if (!mesh || !Array.isArray(mesh.vertices)) return mesh;
  return {
    ...mesh,
    vertices: mesh.vertices.map(v => ({
      ...v,
      x: (v.x || 0) - frac.x * partW,
      y: (v.y || 0) - frac.y * partH,
      originalX: (v.originalX ?? v.x ?? 0) - frac.x * partW,
      originalY: (v.originalY ?? v.y ?? 0) - frac.y * partH,
      u: ((v.u ?? 0) - frac.x) / frac.w,
      v: ((v.v ?? 0) - frac.y) / frac.h
    }))
  };
}

// 小数の桁を丸めてJSONを短くする（assetsのdata文字列は触らない）
export function roundNumbers(value, digits = 3) {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Number.isInteger(value)) return value;
    const f = 10 ** digits;
    return Math.round(value * f) / f;
  }
  if (Array.isArray(value)) return value.map(v => roundNumbers(v, digits));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = k === "data" && typeof v === "string"
        ? v : roundNumbers(v, digits);
    }
    return out;
  }
  return value;
}

// 未使用素材を落とし、同じ画像を1つにまとめて assetIndex を振り直す
export function compactAssets(data) {
  const used = new Map(); // data文字列 -> 新index
  const assets = [];
  const remap = new Map(); // 旧index -> 新index
  const refs = [...(data.parts || []), ...(data.images || [])];
  for (const ref of refs) {
    const old = ref.assetIndex;
    if (old === null || old === undefined || remap.has(old)) continue;
    const asset = data.assets?.[old];
    if (!asset) { remap.set(old, null); continue; }
    if (used.has(asset.data)) {
      remap.set(old, used.get(asset.data));
    } else {
      const index = assets.length;
      assets.push(asset);
      used.set(asset.data, index);
      remap.set(old, index);
    }
  }
  for (const ref of refs) {
    if (ref.assetIndex !== null && ref.assetIndex !== undefined) {
      ref.assetIndex = remap.get(ref.assetIndex) ?? null;
    }
  }
  const dropped = (data.assets?.length || 0) - assets.length;
  data.assets = assets;
  return dropped;
}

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
  el._timer = setTimeout(() => el.classList.remove("show"), 3500);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));
    img.src = src;
  });
}

// 透明でない範囲（割合）を探す。大きい画像は縮小して走査する。
function alphaBoundsFrac(img) {
  const maxScan = 1024;
  const s = Math.min(1, maxScan / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  let pixels;
  try {
    pixels = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null; // 全部透明
  const padX = Math.max(1, Math.round(w * 0.005));
  const padY = Math.max(1, Math.round(h * 0.005));
  minX = Math.max(0, minX - padX); minY = Math.max(0, minY - padY);
  maxX = Math.min(w - 1, maxX + padX); maxY = Math.min(h - 1, maxY + padY);
  return {
    x: minX / w, y: minY / h,
    w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h
  };
}

export async function buildLightData(state, opts, onProgress) {
  const data = createProjectData(state);
  if (state.chat) data.chat = JSON.parse(JSON.stringify(state.chat));
  const originalSize = new Blob([JSON.stringify(data)]).size;

  const refsByAsset = new Map();
  const addRef = (kind, obj) => {
    if (obj.assetIndex === null || obj.assetIndex === undefined) return;
    if (!refsByAsset.has(obj.assetIndex)) refsByAsset.set(obj.assetIndex, []);
    refsByAsset.get(obj.assetIndex).push({ kind, obj });
  };
  (data.parts || []).forEach(p => addRef("part", p));
  (data.images || []).forEach(i => addRef("image", i));

  let cropped = 0, shrunk = 0, webp = 0;
  const total = data.assets.length;
  for (let index = 0; index < total; index++) {
    onProgress?.(index + 1, total);
    const asset = data.assets[index];
    const refs = refsByAsset.get(index) || [];
    if (!refs.length) continue; // 未使用は後で落とす
    const img = await loadImage(asset.data);
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) continue;

    let displayW = 0, displayH = 0;
    for (const { obj } of refs) {
      displayW = Math.max(displayW,
        Math.abs((obj.width || iw) * (obj.scaleX ?? 1)));
      displayH = Math.max(displayH,
        Math.abs((obj.height || ih) * (obj.scaleY ?? 1)));
    }

    // 透明余白カットは、参照がパーツ1個だけの時（位置合わせが確実）
    let frac = { x: 0, y: 0, w: 1, h: 1 };
    const singlePart = refs.length === 1 && refs[0].kind === "part"
      ? refs[0].obj : null;
    if (singlePart) {
      const bounds = alphaBoundsFrac(img);
      if (bounds && bounds.w * bounds.h < 0.98) frac = bounds;
    }

    const srcW = Math.max(1, Math.round(iw * frac.w));
    const srcH = Math.max(1, Math.round(ih * frac.h));
    const target = computeTargetSize(srcW, srcH,
      displayW * frac.w, displayH * frac.h, opts);

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img,
      Math.round(iw * frac.x), Math.round(ih * frac.y), srcW, srcH,
      0, 0, target.width, target.height);

    let out = canvas.toDataURL("image/webp", opts.quality);
    const isWebp = out.startsWith("data:image/webp");
    if (!isWebp) out = canvas.toDataURL("image/png");
    // 小さくならないなら元のまま（余白カットした場合は除く）
    if (frac.w === 1 && frac.h === 1 && out.length >= asset.data.length) {
      continue;
    }
    asset.data = out;
    if (isWebp) webp++;
    if (target.scale < 1) shrunk++;

    if (frac.w < 1 || frac.h < 1) {
      cropped++;
      const part = singlePart;
      const oldW = part.width || iw, oldH = part.height || ih;
      Object.assign(part, adjustPartForCrop(part, frac));
      data.meshes = (data.meshes || []).map(mesh =>
        mesh.partId === part.id
          ? remapMeshForCrop(mesh, oldW, oldH, frac) : mesh);
      
      // 通常の塗り線を補正
      for (const stroke of part.paintStrokes || []) {
        for (const point of stroke.points || []) {
          if (typeof point.x === "number") {
            point.x -= frac.x * oldW;
          }
          if (typeof point.y === "number") {
            point.y -= frac.y * oldH;
          }
        }
      }

      // マスク線も補正
      for (const stroke of part.maskStrokes || []) {
        for (const point of stroke.points || []) {
          if (typeof point.x === "number") {
            point.x -= frac.x * oldW;
          }
          if (typeof point.y === "number") {
            point.y -= frac.y * oldH;
          }
        }
      }

    // UIを固めない
    await new Promise(r => setTimeout(r, 0));
  }

  const dropped = compactAssets(data);
  const rounded = roundNumbers(data);
  const text = JSON.stringify(rounded);
  return {
    data: rounded,
    text,
    originalSize,
    lightSize: new Blob([text]).size,
    stats: { cropped, shrunk, webp, dropped, assets: rounded.assets.length }
  };
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openLightExport(state) {
  if (!(state.parts || []).length) {
    toast("先に画像かプロジェクトを読み込んでね");
    return;
  }
  document.querySelector(".light-export-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "feature-modal light-export-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🪶 軽量書き出し</h2>
      <p class="feature-note">画像をWebP化・縮小して、透明な余白と
      使っていない素材を外します。見た目と動きはそのままで、
      スタジオとチャットの両方で読み込めます。</p>
      <div class="feature-row le-presets">
        <button type="button" data-preset="high">高画質</button>
        <button type="button" data-preset="mid" class="active">標準</button>
        <button type="button" data-preset="light">軽い</button>
      </div>
      <label class="feature-slider">画質
        <span class="le-quality-val">85</span>
        <input type="range" class="le-quality" min="70" max="95" value="85">
      </label>
      <label class="feature-slider">画像の最大サイズ
        <select class="le-maxside">
          <option value="2048">2048px</option>
          <option value="1536" selected>1536px</option>
          <option value="1024">1024px</option>
          <option value="768">768px</option>
        </select>
      </label>
      <p class="le-status" aria-live="polite"></p>
      <div class="feature-row">
        <button type="button" class="le-build">軽くする</button>
      </div>
      <div class="feature-row">
        <button type="button" class="le-download" disabled>⬇ ダウンロード</button>
        <button type="button" class="le-share" disabled>📤 共有シートで送る</button>
      </div>
      <button type="button" class="feature-close">閉じる</button>
    </div>`;
  document.body.appendChild(modal);
  const q = sel => modal.querySelector(sel);
  let preset = { ...LIGHT_PRESETS.mid };
  let prepared = null;

  const invalidate = () => {
    prepared = null;
    q(".le-download").disabled = true;
    q(".le-share").disabled = true;
  };
  modal.querySelectorAll("[data-preset]").forEach(button => {
    button.addEventListener("click", () => {
      modal.querySelectorAll("[data-preset]")
        .forEach(b => b.classList.toggle("active", b === button));
      preset = { ...LIGHT_PRESETS[button.dataset.preset] };
      q(".le-quality").value = Math.round(preset.quality * 100);
      q(".le-quality-val").textContent = Math.round(preset.quality * 100);
      q(".le-maxside").value = String(preset.maxSide);
      invalidate();
    });
  });
  q(".le-quality").addEventListener("input", event => {
    q(".le-quality-val").textContent = event.target.value;
    invalidate();
  });
  q(".le-maxside").addEventListener("change", invalidate);
  q(".feature-close").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", event => {
    if (event.target === modal) modal.remove();
  });

  const fileName = () =>
    `${state.project?.name || "inochi-model"}-light.inochi.json`;

  q(".le-build").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const opts = {
        quality: Number(q(".le-quality").value) / 100,
        maxSide: Number(q(".le-maxside").value),
        factor: preset.factor
      };
      prepared = await buildLightData(state, opts, (done, total) => {
        q(".le-status").textContent = `軽くしています… ${done}/${total}`;
      });
      const { originalSize, lightSize, stats } = prepared;
      const percent = originalSize
        ? Math.round((1 - lightSize / originalSize) * 100) : 0;
      q(".le-status").textContent =
        `${formatSize(originalSize)} → ${formatSize(lightSize)}` +
        `（${percent}%軽く）／素材${stats.assets}個` +
        (stats.dropped ? `・未使用${stats.dropped}個削除` : "") +
        (stats.cropped ? `・余白カット${stats.cropped}個` : "");
      q(".le-download").disabled = false;
      q(".le-share").disabled = false;
      toast("軽くできました。ダウンロードしてね");
    } catch (error) {
      q(".le-status").textContent = "";
      toast(error.message || "軽量書き出しに失敗しました");
    } finally {
      button.disabled = false;
    }
  });

  q(".le-download").addEventListener("click", () => {
    if (!prepared) return;
    downloadBlob(new Blob([prepared.text], { type: "application/json" }),
      fileName());
    toast("軽量版をダウンロードしました");
  });

  q(".le-share").addEventListener("click", async () => {
    if (!prepared) return;
    const blob = new Blob([prepared.text], { type: "application/json" });
    const file = new File([blob], fileName(), { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName() });
      } catch { /* ユーザーがキャンセル */ }
    } else {
      downloadBlob(blob, fileName());
      toast("共有シートが使えないのでダウンロードしました");
    }
  });
}

// ---------- ボタン追加（✨便利機能グリッドへ） ----------
export function initializeLightExport(state) {
  let tries = 0;
  const addButton = () => {
    if (document.getElementById("lightExportButton")) return;
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 40) setTimeout(addButton, 300);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.id = "lightExportButton";
    button.textContent = "🪶 軽量書き出し";
    button.addEventListener("click", () => openLightExport(state));
    grid.appendChild(button);
  };
  addButton();
}
