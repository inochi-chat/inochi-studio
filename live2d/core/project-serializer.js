
function cloneData(value) {
  // 経路上の循環だけを落とす（共有参照は通常どおり複製される）
  const stack = [];
  return JSON.parse(JSON.stringify(value ?? null, function (key, item) {
    if (item && typeof item === "object") {
      // 画像・キャンバス等のDOM要素はJSON化できないので落とす
      // （本体は assets 側に別途入る）
      if (typeof Element !== "undefined" && item instanceof Element) {
        return undefined;
      }
      while (stack.length && stack[stack.length - 1] !== this) {
        stack.pop();
      }
      if (stack.includes(item)) return undefined;
      stack.push(item);
    }
    return item;
  }));
}

const VALID_BLEND_MODES = new Set([
  "source-over",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "lighter"
]);

function normalizeBlendMode(mode) {
  return VALID_BLEND_MODES.has(mode)
    ? mode
    : "source-over";
}

// クリッピングマスク設定を正規化
// （part.clipToPartId / part.clipMode: "alpha" | "inverse"）
export function normalizeClipFields(part, validPartIds = null) {
  const targetId =
    typeof part?.clipToPartId === "string" && part.clipToPartId
      ? part.clipToPartId
      : null;

  return {
    clipToPartId:
      targetId &&
      targetId !== part?.id &&
      (!validPartIds || validPartIds.has(targetId))
        ? targetId
        : null,
    clipMode: part?.clipMode === "inverse" ? "inverse" : "alpha"
  };
}

// 物理演算はパーツ内蔵（part.physics）が正。
// トップレベル physics 配列にも [{ partId, ...設定 }] として
// 書き出し、チャット側などがまとめて読めるようにする。
export function collectPhysics(parts) {
  return (parts || [])
    .filter(part => part && part.physics &&
      typeof part.physics === "object")
    .map(part => ({
      partId: part.id,
      ...cloneData(part.physics)
    }));
}

// トップレベル physics 配列を各パーツへ戻す
// （part.physics が既にある場合はそちらを土台に上書きマージ）
function restorePhysics(state, data) {
  const saved = Array.isArray(data.physics)
    ? data.physics
    : (Array.isArray(data.chat?.physics)
        ? data.chat.physics
        : []);

  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part])
  );

  for (const entry of saved) {
    if (!entry || typeof entry !== "object") continue;
    const part = partsById.get(entry.partId);
    if (!part) continue;
    const { partId, ...settings } = entry;
    part.physics = {
      ...(part.physics && typeof part.physics === "object"
        ? part.physics
        : {}),
      ...cloneData(settings)
    };
  }

  // 参照用ミラー（正は part.physics）
  state.physics = collectPhysics(state.parts);
}

// HTMLImageElement は src が変わらない限り中身も不変なので、
// PNG化結果を控えて自動保存・バックアップ・書き出しを軽くする。
// キャンバスは中身が書き換わる可能性があるため毎回作る。
const imageDataCache = new WeakMap();

function getImageData(image) {
  if (!image) return null;

  const cacheable =
    typeof HTMLImageElement !== "undefined" &&
    image instanceof HTMLImageElement &&
    typeof image.src === "string" && image.src;

  if (cacheable) {
    const cached = imageDataCache.get(image);
    if (cached && cached.src === image.src) return cached.data;
  }

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  if (!width || !height) {
    throw new Error("画像サイズを取得できません");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("画像保存用キャンバスを作成できません");
    }

    context.drawImage(image, 0, 0);
    const data = canvas.toDataURL("image/png");
    if (cacheable) {
      imageDataCache.set(image, { src: image.src, data });
    }
    return data;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}

export function createProjectData(state) {
  const assets = [];
  const imageIndexes = new Map();

  function registerAsset(image) {
    if (!image) return null;

    if (imageIndexes.has(image)) {
      return imageIndexes.get(image);
    }

    const index = assets.length;

    assets.push({
      data: getImageData(image)
    });

    imageIndexes.set(image, index);
    return index;
  }

  const images = (state.images || []).map(image => ({
    ...cloneData({
      ...image,
      image: undefined
    }),
    assetIndex: registerAsset(image.image)
  }));

  const validPartIds = new Set(
    (state.parts || []).map(part => part.id)
  );

  const parts = (state.parts || []).map(part => ({
    ...cloneData({
      ...part,
      image: undefined
    }),
    // クリッピング設定は明示して必ず残す
    // （spread でも残るが、欠け・不正値をここで正規化）
    ...normalizeClipFields(part, validPartIds),
    assetIndex: registerAsset(part.image)
  }));

  const paintLayers = (state.paintLayers || []).map(layer => ({
    ...cloneData(layer),
    blendMode: normalizeBlendMode(layer.blendMode),
    clipToBelow: layer.clipToBelow === true,
    maskLayerId:
      typeof layer.maskLayerId === "string"
        ? layer.maskLayerId
        : null,
    maskInverted: layer.maskInverted === true
  }));

  return {
    format: "inochi-live2d",
    version: 1,

    project: cloneData(state.project),

    assets,
    images,
    parts,

    paintLayers,
    activePaintLayerId: state.activePaintLayerId || null,

    paintSettings: state.paintManager ? {
      color: state.paintManager.color,
      size: state.paintManager.size,
      opacity: state.paintManager.opacity,
      eraser: state.paintManager.eraser,
      smoothing: state.paintManager.smoothing,
      taper: state.paintManager.taper
    } : null,

    meshes: cloneData(state.meshes || []),
    deformers: cloneData(state.deformers || []),
    parameters: cloneData(state.parameters || []),
    expressions: cloneData(state.expressions || []),
    bindings: cloneData(state.bindings || []),
    animations: cloneData(state.animations || []),
    // 物理演算（part.physics から集約。無ければ空配列）
    physics: collectPhysics(state.parts),

    chat: state.chat
      ? cloneData(state.chat)
      : undefined,

    view: {
      zoom: state.zoom,
      panX: state.panX,
      panY: state.panY
    }
  };
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => resolve(image);

    image.onerror = () => reject(
      new Error("保存データ内の画像を読み込めませんでした")
    );

    image.src = dataUrl;
  });
}

function restoreAsset(assetIndex, loadedAssets) {
  if (
    assetIndex === null ||
    assetIndex === undefined
  ) {
    return null;
  }

  return loadedAssets[assetIndex] || null;
}

function getNextId(items, prefix) {
  let maxId = 0;

  for (const item of items || []) {
    const match = String(item.id).match(
      new RegExp(`^${prefix}(\\d+)$`)
    );

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

function restorePaintLayers(state, data) {
  const savedLayers = Array.isArray(data.paintLayers)
    ? data.paintLayers
    : [];

  const usedIds = new Set();

  state.paintLayers = savedLayers
    .filter(layer => {
      if (
        !layer ||
        typeof layer.id !== "string" ||
        !layer.id.trim() ||
        usedIds.has(layer.id)
      ) {
        return false;
      }

      usedIds.add(layer.id);
      return true;
    })
    .map((layer, index) => ({
      id: layer.id,
      name: String(
        layer.name || `レイヤー ${index + 1}`
      ).slice(0, 30),
      visible: layer.visible !== false,
      opacity: Number.isFinite(layer.opacity)
        ? Math.max(0, Math.min(1, layer.opacity))
        : 1,
      blendMode: normalizeBlendMode(layer.blendMode),
      clipToBelow: layer.clipToBelow === true,
      maskLayerId:
        typeof layer.maskLayerId === "string"
          ? layer.maskLayerId
          : null,
      maskInverted: layer.maskInverted === true
    }));

  if (!state.paintLayers.length) {
    state.paintLayers = [{
      id: "paint_layer_1",
      name: "レイヤー 1",
      visible: true,
      opacity: 1,
      blendMode: "source-over",
      clipToBelow: false,
      maskLayerId: null,
      maskInverted: false
    }];
  }

  const validLayerIds = new Set(
    state.paintLayers.map(layer => layer.id)
  );

  for (const layer of state.paintLayers) {
    if (
      !layer.maskLayerId ||
      layer.maskLayerId === layer.id ||
      !validLayerIds.has(layer.maskLayerId)
    ) {
      layer.maskLayerId = null;
      layer.maskInverted = false;
    }
  }

  const firstLayerId = state.paintLayers[0].id;

  state.activePaintLayerId =
    validLayerIds.has(data.activePaintLayerId)
      ? data.activePaintLayerId
      : firstLayerId;

  let maxLayerId = 0;

  for (const layer of state.paintLayers) {
    const match = String(layer.id).match(
      /^paint_layer_(\d+)$/
    );

    if (match) {
      maxLayerId = Math.max(
        maxLayerId,
        Number(match[1])
      );
    }
  }

  state.paintLayerNextId = maxLayerId + 1;

  for (const part of state.parts || []) {
    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }

    for (const stroke of part.paintStrokes) {
      const exists = validLayerIds.has(stroke.layerId);

      if (!stroke.layerId || !exists) {
        stroke.layerId = firstLayerId;
      }
    }
  }

  state.paintLayerCache?.clear();
  state.refreshPaintLayersUI?.();
  state.refreshPaintLayerEffectsUI?.();
}

function pauseProjectPlayback(state) {
  const controller = state.playbackController;

  if (controller) {
    controller.playing = false;
    controller.lastTimestamp = null;

    if (controller.animationFrameId != null) {
      cancelAnimationFrame(controller.animationFrameId);
      controller.animationFrameId = null;
    }

    controller.currentTime = 0;
  }

  state.playback = false;

  if (state.animationManager) {
    state.animationManager.playing = false;
    state.animationManager.currentTime = 0;
  }

  if (state.timeline) {
    state.timeline.currentTime = 0;
  }

  state.currentFrame = 0;
}

export async function restoreProjectData(state, data) {
  if (
    !data ||
    data.format !== "inochi-live2d" ||
    !Array.isArray(data.assets)
  ) {
    throw new Error("対応していないプロジェクトファイルです");
  }

  const loadedAssets = await Promise.all(
    data.assets.map(asset => {
      if (
        !asset ||
        typeof asset.data !== "string"
      ) {
        throw new Error("画像データが正しくありません");
      }

      return loadImage(asset.data);
      pauseProjectPlayback(state);
    })
  );

  const savedImages = Array.isArray(data.images) ? data.images : [];
  const savedParts = Array.isArray(data.parts) ? data.parts : [];

  const images = savedImages
    .filter(image => image && typeof image === "object")
    .map(image => {
    const {
      assetIndex,
      ...properties
    } = image;

    return {
      ...properties,
      image: restoreAsset(assetIndex, loadedAssets)
    };
  });

  const savedPartIds = new Set(
    savedParts.map(part => part?.id)
  );

  const usedPartIds = new Set();
  const parts = savedParts
    .filter(part => part && typeof part === "object")
    .map(part => {
    const {
      assetIndex,
      ...properties
    } = part;

    // IDが無い・重複しているパーツは一意なIDを付け直して残す
    // （選択やクリッピング参照が壊れるのを防ぐ。参照は先勝ち）
    let id = typeof properties.id === "string" && properties.id
      ? properties.id
      : null;
    if (!id || usedPartIds.has(id)) {
      let n = usedPartIds.size + 1;
      while (usedPartIds.has(`part_${n}`)) n++;
      id = `part_${n}`;
    }
    usedPartIds.add(id);

    return {
      ...properties,
      id,
      // クリッピング先が無い・自分自身なら解除して復元
      ...normalizeClipFields({ ...properties, id }, savedPartIds),
      image: restoreAsset(assetIndex, loadedAssets)
    };
  });

  state.images = images;
  state.parts = parts;

  restorePaintLayers(state, data);

  if (state.paintManager) {
    let maxPaintId = 0;

    for (const part of state.parts) {
      for (const stroke of part.paintStrokes || []) {
        const match = String(stroke.id).match(
          /^paint_(\d+)$/
        );

        if (match) {
          maxPaintId = Math.max(
            maxPaintId,
            Number(match[1])
          );
        }
      }
    }

    state.paintManager.nextId = maxPaintId + 1;
    state.paintManager.currentStroke = null;

    const settings = data.paintSettings || {};

    state.paintManager.color =
      typeof settings.color === "string"
        ? settings.color
        : "#ff6699";

    state.paintManager.size =
      Number.isFinite(settings.size)
        ? Math.max(1, Math.min(200, settings.size))
        : 12;

    state.paintManager.opacity =
      Number.isFinite(settings.opacity)
        ? Math.max(0, Math.min(1, settings.opacity))
        : 1;

    state.paintManager.eraser =
      typeof settings.eraser === "boolean"
        ? settings.eraser
        : false;

    state.paintManager.smoothing =
      Number.isFinite(settings.smoothing)
        ? Math.max(0, Math.min(0.9, settings.smoothing))
        : 0.35;

    state.paintManager.taper =
      Number.isFinite(settings.taper)
        ? Math.max(0, Math.min(1, settings.taper))
        : 0.35;
  }

  // トップレベルが無い古い／チャット用ファイルでは
  // data.chat 側のコピーをフォールバックに使う
  const collection = key => cloneData(
    Array.isArray(data[key])
      ? data[key]
      : (Array.isArray(data.chat?.[key]) ? data.chat[key] : [])
  );

  state.meshes = collection("meshes");
  state.deformers = collection("deformers");
  state.parameters = collection("parameters");
  state.expressions = collection("expressions");
  state.bindings = collection("bindings");
  state.animations = collection("animations");

  // 物理演算を各パーツへ復元（トップレベル→chat の順）
  restorePhysics(state, data);

  state.chat = data.chat
    ? cloneData(data.chat)
    : null;

  state.project = cloneData(data.project) || {
    name: "Untitled Model",
    version: 1,
    modified: false
  };

  const finiteOr = (value, fallback) =>
    Number.isFinite(value) ? value : fallback;
  state.zoom = Math.max(0.05, Math.min(20,
    finiteOr(data.view?.zoom, 1)));
  state.panX = finiteOr(data.view?.panX, 0);
  state.panY = finiteOr(data.view?.panY, 0);

  state.selectedPartId = null;

  if (state.partManager) {
    state.partManager.selectedPartId = null;
    state.partManager.nextId = getNextId(
      state.parts,
      "part_"
    );
  }

  if (state.meshManager) {
    state.meshManager.nextId = getNextId(
      state.meshes,
      "mesh_"
    );
  }

  if (state.meshEditor) {
    state.meshEditor.selectedVertexIndex = null;
  }

  if (state.deformerManager) {
    state.deformerManager.nextId = getNextId(
      state.deformers,
      "deformer_"
    );

    state.deformerManager.selectedDeformerId = null;
  }

  if (state.parameterManager) {
    state.parameterManager.nextId = getNextId(
      state.parameters,
      "parameter_"
    );
  }

  if (state.bindingManager) {
    state.bindingManager.nextId = getNextId(
      state.bindings,
      "binding_"
    );
  }

  if (state.animationManager) {
    state.animationManager.nextId = getNextId(
      state.animations,
      "animation_"
    );
  }

  if (state.animationManager) {
    state.animationManager.selectedAnimationId =
      state.animations[0]?.id || null;
  }

  state.currentAnimationId =
    state.animations[0]?.id || null;

  if (state.imageManager) {
    state.imageManager.nextId = getNextId(
      state.images,
      "image_"
    );
  }

  if (state.imageManager) {
    state.imageManager.selectedImageId =
      state.images[0]?.id || null;
  }

  state.history = [];
  state.historyIndex = -1;

  state.project.modified = false;

  state.refreshPartList?.();
  state.refreshPaintUI?.();
  state.refreshPaintLayersUI?.();
  state.refreshPaintLayerEffectsUI?.();

  state.physicsManager?.reset?.();
  state.refreshPhysicsUI?.();
  state.refreshSliderAnim?.({ force: true });

  state.requestRender?.();
  state.requestTimelineRender?.();

  return true;

export function downloadProjectFile(state) {
  const data = createProjectData(state);

  if (data.project) {
    data.project.modified = false;
  }

  const blob = new Blob(
    [JSON.stringify(data)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;

  const safeName = String(
    state.project?.name || "inochi-model"
  )
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^\.+|\.+$/g, "")
    .trim()
    .slice(0, 80);

  link.download =
    `${safeName || "inochi-model"}.inochi.json`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  if (state.project) {
    state.project.modified = false;
  }
}

export async function readProjectFile(state, file) {
  if (!file) {
    throw new Error("ファイルが選択されていません");
  }

  let data;

  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("プロジェクトファイルの形式が正しくありません");
  }

  return restoreProjectData(state, data);
  
}
