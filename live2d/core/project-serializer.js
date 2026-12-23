
function cloneData(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function getImageData(image) {
  if (!image) return null;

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
      throw new Error(
        "画像保存用キャンバスを作成できません"
      );
    }

    context.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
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

  const parts = (state.parts || []).map(part => ({
    ...cloneData({
      ...part,
      image: undefined
    }),
    assetIndex: registerAsset(part.image)
  }));

  return {
    format: "inochi-live2d",
    version: 1,

    project: cloneData(state.project),

    assets,
    images,
    parts,

    // ペイントレイヤー
    paintLayers: cloneData(state.paintLayers || []),
    activePaintLayerId: state.activePaintLayerId || null,

    // ペイント設定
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
    bindings: cloneData(state.bindings || []),
    animations: cloneData(state.animations || []),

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
      new Error(
        "保存データ内の画像を読み込めませんでした"
      )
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
      maxId = Math.max(
        maxId,
        Number(match[1])
      );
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
        : 1
    }));

  // 古いプロジェクトにも対応
  if (!state.paintLayers.length) {
    state.paintLayers = [{
      id: "paint_layer_1",
      name: "レイヤー 1",
      visible: true,
      opacity: 1
    }];
  }

  const firstLayerId = state.paintLayers[0].id;

  state.activePaintLayerId =
    state.paintLayers.some(
      layer => layer.id === data.activePaintLayerId
    )
      ? data.activePaintLayerId
      : firstLayerId;

  // 次のレイヤーID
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

  // 古い塗りデータや不明なレイヤーIDを補正
  for (const part of state.parts || []) {
    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }

    for (const stroke of part.paintStrokes) {
      const exists = state.paintLayers.some(
        layer => layer.id === stroke.layerId
      );

      if (!stroke.layerId || !exists) {
        stroke.layerId = firstLayerId;
      }
    }
  }

  // 古い描画キャッシュを破棄
  state.paintLayerCache?.clear();

  state.refreshPaintLayersUI?.();
}

export async function restoreProjectData(state, data) {
  if (
    !data ||
    data.format !== "inochi-live2d" ||
    !Array.isArray(data.assets)
  ) {
    throw new Error(
      "対応していないプロジェクトファイルです"
    );
  }

  const loadedAssets = await Promise.all(
    data.assets.map(asset => {
      if (
        !asset ||
        typeof asset.data !== "string"
      ) {
        throw new Error(
          "画像データが正しくありません"
        );
      }

      return loadImage(asset.data);
    })
  );

  const images = (data.images || []).map(image => {
    const {
      assetIndex,
      ...properties
    } = image;

    return {
      ...properties,
      image: restoreAsset(
        assetIndex,
        loadedAssets
      )
    };
  });

  const parts = (data.parts || []).map(part => {
    const {
      assetIndex,
      ...properties
    } = part;

    return {
      ...properties,
      image: restoreAsset(
        assetIndex,
        loadedAssets
      )
    };
  });

  state.images = images;
  state.parts = parts;

  // ペイントレイヤーを復元
  restorePaintLayers(state, data);

  // ペイント管理のIDと設定を復元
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

  state.meshes = cloneData(data.meshes || []);
  state.deformers = cloneData(data.deformers || []);
  state.parameters = cloneData(data.parameters || []);
  state.bindings = cloneData(data.bindings || []);
  state.animations = cloneData(data.animations || []);

  state.chat = data.chat
    ? cloneData(data.chat)
    : null;

  state.project = cloneData(data.project) || {
    name: "Untitled Model",
    version: 1,
    modified: false
  };

  state.zoom = data.view?.zoom ?? 1;
  state.panX = data.view?.panX ?? 0;
  state.panY = data.view?.panY ?? 0;

  state.selectedPartId = null;

  // パーツ管理
  state.partManager.selectedPartId = null;
  state.partManager.nextId = getNextId(
    state.parts,
    "part_"
  );

  // メッシュ管理
  state.meshManager.nextId = getNextId(
    state.meshes,
    "mesh_"
  );

  if (state.meshEditor) {
    state.meshEditor.selectedVertexIndex = null;
  }

  // デフォーマ管理
  if (state.deformerManager) {
    state.deformerManager.nextId = getNextId(
      state.deformers,
      "deformer_"
    );

    state.deformerManager.selectedDeformerId = null;
  }

  // パラメータ管理
  state.parameterManager.nextId = getNextId(
    state.parameters,
    "parameter_"
  );

  // 連動管理
  state.bindingManager.nextId = getNextId(
    state.bindings,
    "binding_"
  );

  // アニメーション管理
  state.animationManager.nextId = getNextId(
    state.animations,
    "animation_"
  );

  state.animationManager.selectedAnimationId =
    state.animations[0]?.id || null;

  state.currentAnimationId =
    state.animations[0]?.id || null;

  // 画像管理
  state.imageManager.nextId = getNextId(
    state.images,
    "image_"
  );

  state.imageManager.selectedImageId =
    state.images[0]?.id || null;

  // 編集履歴をリセット
  state.history = [];
  state.historyIndex = -1;

  // プロジェクト状態
  state.project.modified = false;

  state.refreshPartList?.();
  state.refreshPaintUI?.();
  state.refreshPaintLayersUI?.();
  state.requestRender?.();
  state.requestTimelineRender?.();

  return true;
}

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
    throw new Error(
      "ファイルが選択されていません"
    );
  }

  let data;

  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error(
      "プロジェクトファイルの形式が正しくありません"
    );
  }

  return restoreProjectData(state, data);
}
