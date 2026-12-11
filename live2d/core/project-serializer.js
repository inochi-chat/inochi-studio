function cloneData(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}

function getImageData(image) {
  if (!image) return null;

  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;

  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);

  return canvas.toDataURL("image/png");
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
    meshes: cloneData(state.meshes),
    deformers: cloneData(state.deformers),
    parameters: cloneData(state.parameters),
    bindings: cloneData(state.bindings),
    animations: cloneData(state.animations),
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

export async function restoreProjectData(state, data) {
  if (
    !data ||
    data.format !== "inochi-live2d" ||
    !Array.isArray(data.assets)
  ) {
    throw new Error("対応していないプロジェクトファイルです");
  }

  const loadedAssets = await Promise.all(
    data.assets.map(asset => loadImage(asset.data))
  );

  state.images = (data.images || []).map(image => {
    const { assetIndex, ...properties } = image;

    return {
      ...properties,
      image: loadedAssets[assetIndex] || null
    };
  });

  state.parts = (data.parts || []).map(part => {
    const { assetIndex, ...properties } = part;

    return {
      ...properties,
      image: loadedAssets[assetIndex] || null
    };
  });

  state.meshes = cloneData(data.meshes);
  state.deformers = cloneData(data.deformers);
  state.parameters = cloneData(data.parameters);
  state.bindings = cloneData(data.bindings);
  state.animations = cloneData(data.animations);
  state.project = cloneData(data.project);

  state.zoom = data.view?.zoom ?? 1;
  state.panX = data.view?.panX ?? 0;
  state.panY = data.view?.panY ?? 0;

  state.selectedPartId = null;

  state.partManager.nextId = getNextId(state.parts, "part_");
  state.meshManager.nextId = getNextId(state.meshes, "mesh_");
  state.parameterManager.nextId = getNextId(
    state.parameters,
    "parameter_"
  );
  state.bindingManager.nextId = getNextId(
    state.bindings,
    "binding_"
  );
  state.animationManager.nextId = getNextId(
    state.animations,
    "animation_"
  );
  state.imageManager.nextId = getNextId(
    state.images,
    "image_"
  );

  state.requestRender?.();
  state.requestTimelineRender?.();

  return true;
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

export function downloadProjectFile(state) {
  const data = createProjectData(state);

  const blob = new Blob(
    [JSON.stringify(data)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${state.project?.name || "inochi-model"}.inochi.json`;

  link.click();

  URL.revokeObjectURL(url);

  if (state.project) {
    state.project.modified = false;
  }
}

export async function readProjectFile(state, file) {
  if (!file) {
    throw new Error("ファイルが選択されていません");
  }

  const data = JSON.parse(await file.text());

  return restoreProjectData(state, data);
}
