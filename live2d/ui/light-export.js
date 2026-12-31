// =========================
// 軽量書き出し
// プロジェクトJSONの画像をWebP化・縮小・透明余白カットして
// ファイルを軽くする。全部端末内（無料・外部送信なし）。
// =========================

import { createProjectData }
  from "../core/project-serializer.js?v=11700";

// ボーン Stage 1 最小修正マーカー。bone-ui が新版反映を確認する。
// 参照元（main / features-all）が ?v=10100 のままのため版数は据え置く。
export const BONE_STAGE1_LIGHT = true;
// ボーン Stage 3: 余白カット後の data.chat.meshes 同期マーカー。
// bone-ui の weightReady 判定に含める（古い light-export のままだと
// 軽量書き出しでウェイト付きメッシュが古い複製に巻き戻るため）。
export const BONE_STAGE3_LIGHT = true;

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

export function adjustPartForCrop(part, frac) {
  const w = part.width || 0;
  const h = part.height || 0;

  const sx = part.scaleX ?? 1;
  const sy = part.scaleY ?? 1;

  // 通常回転と物理回転を両方反映
  const angle =
    ((part.rotation ?? 0) + (part.physicsRotation ?? 0)) *
    Math.PI / 180;

  // 切り抜き後の中心位置
  const dx =
    (frac.x + frac.w / 2 - 0.5) * w * sx;

  const dy =
    (frac.y + frac.h / 2 - 0.5) * h * sy;

  // 回転後の移動量
  const rx =
    dx * Math.cos(angle) -
    dy * Math.sin(angle);

  const ry =
    dx * Math.sin(angle) +
    dy * Math.cos(angle);

  const newW = w * frac.w;
  const newH = h * frac.h;

  return {
    ...part,

    x: (part.x || 0) +
      w / 2 + rx - newW / 2,

    y: (part.y || 0) +
      h / 2 + ry - newH / 2,

    width: newW,
    height: newH
  };
}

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

export function roundNumbers(value, digits = 3) {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Number.isInteger(value)) return value;
    const f = 10 ** digits;
    return Math.round(value * f) / f;
  }

  if (Array.isArray(value)) {
    return value.map(v => roundNumbers(v, digits));
  }

  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = k === "data" && typeof v === "string"
        ? v
        : roundNumbers(v, digits);
    }
    return out;
  }

  return value;
}

export function compactAssets(data) {
  const used = new Map();
  const assets = [];
  const remap = new Map();

  const refs = [...(data.parts || []), ...(data.images || [])];

  for (const ref of refs) {
    const old = ref.assetIndex;

    if (old === null || old === undefined || remap.has(old)) {
      continue;
    }

    const asset = data.assets?.[old];

    if (!asset) {
      remap.set(old, null);
      continue;
    }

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

  el._timer = setTimeout(() => {
    el.classList.remove("show");
  }, 3500);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした"));

    img.src = src;
  });
}

function alphaBoundsFrac(img) {
  const maxScan = 1024;
  const s = Math.min(
    1,
    maxScan / Math.max(img.naturalWidth, img.naturalHeight)
  );

  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;

  try {
    const ctx = canvas.getContext("2d", {
      willReadFrequently: true
    });

    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, w, h);

    const pixels = ctx.getImageData(0, 0, w, h).data;

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (pixels[(y * w + x) * 4 + 3] > 8) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    if (maxX < 0) return null;

    const padX = Math.max(1, Math.round(w * 0.005));
    const padY = Math.max(1, Math.round(h * 0.005));

    minX = Math.max(0, minX - padX);
    minY = Math.max(0, minY - padY);
    maxX = Math.min(w - 1, maxX + padX);
    maxY = Math.min(h - 1, maxY + padY);

    return {
      x: minX / w,
      y: minY / h,
      w: (maxX - minX + 1) / w,
      h: (maxY - minY + 1) / h
    };
  } catch {
    return null;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}

// 塗り線・マスク線の座標を透明余白カットに合わせる
function remapStrokePoints(strokes, oldW, oldH, frac) {
  for (const stroke of strokes || []) {
    for (const point of stroke.points || []) {
      if (typeof point.x === "number") {
        point.x -= frac.x * oldW;
      }

      if (typeof point.y === "number") {
        point.y -= frac.y * oldH;
      }
    }
  }
}

export async function buildLightData(state, opts, onProgress) {
  const data = createProjectData(state);

  // 軽量版のプロジェクト情報を整える
data.project = {
  ...(data.project || {}),
  name: data.project?.name || "Untitled Model",
  version: data.project?.version ?? 1,
  modified: false
};

// 軽量書き出し情報
data.exportInfo = {
  type: "light",
  format: "inochi-live2d",
  exportedAt: new Date().toISOString(),
  optimization: {
    imageFormat: "webp",
    transparentCrop: true,
    unusedAssetsRemoved: true
  }
};

  if (state.chat) {
    data.chat = JSON.parse(JSON.stringify(state.chat));
  }

  // ボーン Stage 1 最小修正: state.chat 由来の古い bones で上書きしない。
  // トップレベル bones（削除時は空配列）を data.chat.bones に必ず一致させる。
  if (Array.isArray(data.bones)) {
    if (!data.chat || typeof data.chat !== "object") data.chat = {};
    data.chat.bones = JSON.parse(JSON.stringify(data.bones));
  }

  const originalSize = new Blob([
    JSON.stringify(data)
  ]).size;

  const refsByAsset = new Map();

  const addRef = (kind, obj) => {
    if (obj.assetIndex === null || obj.assetIndex === undefined) {
      return;
    }

    if (!refsByAsset.has(obj.assetIndex)) {
      refsByAsset.set(obj.assetIndex, []);
    }

    refsByAsset.get(obj.assetIndex).push({ kind, obj });
  };

  (data.parts || []).forEach(p => addRef("part", p));
  (data.images || []).forEach(i => addRef("image", i));

  let cropped = 0;
  let shrunk = 0;
  let webp = 0;

  const total = data.assets.length;

  for (let index = 0; index < total; index++) {
    onProgress?.(index + 1, total);

    const asset = data.assets[index];
    const refs = refsByAsset.get(index) || [];

    if (!refs.length) continue;

    const img = await loadImage(asset.data);

    const iw = img.naturalWidth;
    const ih = img.naturalHeight;

    if (!iw || !ih) continue;

    let displayW = 0;
    let displayH = 0;

    for (const { obj } of refs) {
      displayW = Math.max(
        displayW,
        Math.abs((obj.width || iw) * (obj.scaleX ?? 1))
      );

      displayH = Math.max(
        displayH,
        Math.abs((obj.height || ih) * (obj.scaleY ?? 1))
      );
    }

    let frac = {
      x: 0,
      y: 0,
      w: 1,
      h: 1
    };

    const singlePart =
      refs.length === 1 && refs[0].kind === "part"
        ? refs[0].obj
        : null;

    if (singlePart) {
      const bounds = alphaBoundsFrac(img);

      if (bounds && bounds.w * bounds.h < 0.98) {
        frac = bounds;
      }
    }

    const srcW = Math.max(1, Math.round(iw * frac.w));
    const srcH = Math.max(1, Math.round(ih * frac.h));

    const target = computeTargetSize(
      srcW,
      srcH,
      displayW * frac.w,
      displayH * frac.h,
      opts
    );

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext("2d");

    if (!ctx) {
      canvas.width = 1;
      canvas.height = 1;
      img.src = "";

      throw new Error(
        "画像変換用Canvasを作成できませんでした"
      );
    }

let out;
let isWebp = false;

try {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(
    img,
    Math.round(iw * frac.x),
    Math.round(ih * frac.y),
    srcW,
    srcH,
    0,
    0,
    target.width,
    target.height
  );

  out = canvas.toDataURL("image/webp", opts.quality);
  isWebp = out.startsWith("data:image/webp");

  if (!isWebp) {
    out = canvas.toDataURL("image/png");
  }
} catch (error) {
  throw new Error(
    "画像を書き出せませんでした。画像サイズを小さくして試してください。"
  );
} finally {
  canvas.width = 1;
  canvas.height = 1;
  img.src = "";
}
    
    if (
      frac.w === 1 &&
      frac.h === 1 &&
      out.length >= asset.data.length
    ) {
      continue;
    }

    asset.data = out;

    if (isWebp) webp++;
    if (target.scale < 1) shrunk++;

    if (frac.w < 1 || frac.h < 1) {
      cropped++;

      const part = singlePart;
      const oldW = part.width || iw;
      const oldH = part.height || ih;

      // パーツの移動量を保存
      const oldX = part.x || 0;
      const oldY = part.y || 0;

      // パーツ本体の位置とサイズを補正
      Object.assign(part, adjustPartForCrop(part, frac));

      const moveX = part.x - oldX;
      const moveY = part.y - oldY;

      // パーツに紐づくデフォーマーも補正
      for (const deformer of data.deformers || []) {
        if (deformer.partId !== part.id) continue;

        deformer.x = (deformer.x || 0) + moveX;
        deformer.y = (deformer.y || 0) + moveY;

        deformer.width = (deformer.width || oldW) * frac.w;
        deformer.height = (deformer.height || oldH) * frac.h;

        if (deformer.warp) {
          deformer.warp.width =
            (deformer.warp.width || oldW) * frac.w;

          deformer.warp.height =
            (deformer.warp.height || oldH) * frac.h;

          for (const vertex of deformer.warp.vertices || []) {
            if (typeof vertex.x === "number") {
              vertex.x -= frac.x * oldW;
            }

            if (typeof vertex.y === "number") {
              vertex.y -= frac.y * oldH;
            }

            if (typeof vertex.originalX === "number") {
              vertex.originalX -= frac.x * oldW;
            }

            if (typeof vertex.originalY === "number") {
              vertex.originalY -= frac.y * oldH;
            }
          }
        }
      }

      data.meshes = (data.meshes || []).map(mesh =>
        mesh.partId === part.id
          ? remapMeshForCrop(mesh, oldW, oldH, frac)
          : mesh
      );

      // 塗り線を補正
      remapStrokePoints(
        part.paintStrokes,
        oldW,
        oldH,
        frac
      );

      // マスク線を補正
      remapStrokePoints(
        part.maskStrokes,
        oldW,
        oldH,
        frac
      );
    }

    await new Promise(resolve => setTimeout(resolve, 0));
  }

  // ボーン Stage 3: 余白カットでトップレベル meshes は座標補正済みだが、
  // data.chat.meshes（state.chat 由来の複製）は古いまま残る既知問題の修正。
  // chat.meshes を既に持つ場合だけ、補正後のトップレベルに一致させる
  // （頂点ウェイト含む。持たない場合に新規複製は作らない）。
  if (data.chat && typeof data.chat === "object" &&
      Array.isArray(data.chat.meshes)) {
    data.chat.meshes = JSON.parse(JSON.stringify(data.meshes || []));
  }

  const dropped = compactAssets(data);
  const rounded = roundNumbers(data);
  const text = JSON.stringify(rounded);

  return {
    data: rounded,
    text,
    originalSize,
    lightSize: new Blob([text]).size,
    stats: {
      cropped,
      shrunk,
      webp,
      dropped,
      assets: rounded.assets.length
    }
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
      <p class="feature-note">
        画像をWebP化・縮小して、透明な余白と
        使っていない素材を外します。
        見た目と動きはそのままで、
        スタジオとチャットの両方で読み込めます。
      </p>

      <div class="feature-row le-presets">
        <button type="button" data-preset="high">高画質</button>
        <button type="button" data-preset="mid" class="active">標準</button>
        <button type="button" data-preset="light">軽い</button>
      </div>

      <label class="feature-slider">
        画質
        <span class="le-quality-val">85</span>
        <input type="range" class="le-quality"
          min="70" max="95" value="85">
      </label>

      <label class="feature-slider">
        画像の最大サイズ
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
        <button type="button" class="le-download" disabled>
          ⬇ ダウンロード
        </button>
        <button type="button" class="le-share" disabled>
          📤 共有シートで送る
        </button>
      </div>

      <button type="button" class="feature-close">閉じる</button>
    </div>
  `;

  document.body.appendChild(modal);

  const q = selector => modal.querySelector(selector);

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
        .forEach(b => {
          b.classList.toggle("active", b === button);
        });

      preset = { ...LIGHT_PRESETS[button.dataset.preset] };

      q(".le-quality").value =
        Math.round(preset.quality * 100);

      q(".le-quality-val").textContent =
        Math.round(preset.quality * 100);

      q(".le-maxside").value = String(preset.maxSide);

      invalidate();
    });
  });

  q(".le-quality").addEventListener("input", event => {
    q(".le-quality-val").textContent = event.target.value;
    invalidate();
  });

  q(".le-maxside").addEventListener("change", invalidate);

  q(".feature-close").addEventListener("click", () => {
    modal.remove();
  });

  modal.addEventListener("click", event => {
    if (event.target === modal) {
      modal.remove();
    }
  });

const fileName = () => {
  const name = String(
    state.project?.name || "inochi-model"
  )
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^\.+|\.+$/g, "")
    .trim()
    .slice(0, 80);

  return `${name || "inochi-model"}-light.inochi.json`;
};
  q(".le-build").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;

    // 古い書き出しデータを無効化
    prepared = null;
    q(".le-download").disabled = true;
    q(".le-share").disabled = true;
    q(".le-status").textContent = "準備しています…";

    try {
      const opts = {
        quality: Number(q(".le-quality").value) / 100,
        maxSide: Number(q(".le-maxside").value),
        factor: preset.factor
      };

      prepared = await buildLightData(
        state,
        opts,
        (done, total) => {
          q(".le-status").textContent =
            `軽くしています… ${done}/${total}`;
        }
      );

      const {
        originalSize,
        lightSize,
        stats
      } = prepared;

      const percent = originalSize
        ? Math.round((1 - lightSize / originalSize) * 100)
        : 0;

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

      toast(
        error.message || "軽量書き出しに失敗しました"
      );
    } finally {
      button.disabled = false;
    }
  });

  q(".le-download").addEventListener("click", () => {
    if (!prepared) return;

    downloadBlob(
      new Blob([prepared.text], {
        type: "application/json"
      }),
      fileName()
    );

    toast("軽量版をダウンロードしました");
  });

  q(".le-share").addEventListener("click", async () => {
    if (!prepared) return;

    const blob = new Blob([prepared.text], {
      type: "application/json"
    });

    const file = new File(
      [blob],
      fileName(),
      { type: "application/json" }
    );

    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: fileName()
        });
      } catch {
        // ユーザーがキャンセル
      }
    } else {
      downloadBlob(blob, fileName());
      toast("共有シートが使えないのでダウンロードしました");
    }
  });
}

// ---------- ボタン追加 ----------
export function initializeLightExport(state) {
  let tries = 0;

  const addButton = () => {
    if (document.getElementById("lightExportButton")) {
      return;
    }

    const grid = document.querySelector(
      "#featurePack .feature-grid"
    );

    if (!grid) {
      if (++tries < 40) {
        setTimeout(addButton, 300);
      }
      return;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.id = "lightExportButton";
    button.textContent = "🪶 軽量書き出し";

    button.addEventListener("click", () => {
      openLightExport(state);
    });

    grid.appendChild(button);
  };

  addButton();
}
