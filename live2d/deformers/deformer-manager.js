
import { recordHistory } from "../core/history-manager.js";
import { createWarpDeformer } from "./warp-deformer.js";

export function initializeDeformerManager(state) {
  if (!Array.isArray(state.deformers)) {
    state.deformers = [];
  }

  state.deformerManager = {
    nextId: getNextId(state.deformers),
    selectedDeformerId: null
  };

  console.log("Deformer Manager: Ready");
}

function getNextId(deformers) {
  let maxId = 0;

  for (const item of deformers || []) {
    const match = String(item.id).match(/^deformer_(\d+)$/);

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

function ensureManager(state) {
  if (!Array.isArray(state.deformers)) {
    state.deformers = [];
  }

  if (!state.deformerManager) {
    initializeDeformerManager(state);
  }
}

// パーツの実際の画像サイズを取得
function getPartDimensions(part) {
  const imageWidth =
    part.image?.naturalWidth ||
    part.image?.videoWidth ||
    part.image?.width ||
    0;

  const imageHeight =
    part.image?.naturalHeight ||
    part.image?.videoHeight ||
    part.image?.height ||
    0;

  const width = Math.max(
    1,
    Number(part.width) > 0
      ? Number(part.width)
      : imageWidth || 200
  );

  const height = Math.max(
    1,
    Number(part.height) > 0
      ? Number(part.height)
      : imageHeight || 200
  );

  return { width, height };
}

export function createDeformer(state, options = {}) {
  ensureManager(state);

  const part = options.partId
    ? state.parts?.find(item => item.id === options.partId)
    : null;

  if (options.partId && !part) {
    return null;
  }

  const dimensions = part
    ? getPartDimensions(part)
    : { width: 200, height: 200 };

  const width = Math.max(
    1,
    Number(options.width) > 0
      ? Number(options.width)
      : dimensions.width
  );

  const height = Math.max(
    1,
    Number(options.height) > 0
      ? Number(options.height)
      : dimensions.height
  );

  const columns = Math.max(
    1,
    Math.min(30, Math.floor(options.columns ?? 2))
  );

  const rows = Math.max(
    1,
    Math.min(30, Math.floor(options.rows ?? 2))
  );

  const warp = createWarpDeformer({
    width,
    height,
    columns,
    rows
  });

  const deformer = {
    id: `deformer_${state.deformerManager.nextId++}`,

    name:
      options.name ||
      "新しいデフォーマー",

    type: options.type || "warp",

    partId: options.partId || null,

    x: options.x ?? part?.x ?? 0,
    y: options.y ?? part?.y ?? 0,

    width,
    height,

    rotation: options.rotation ?? 0,
    scaleX: options.scaleX ?? 1,
    scaleY: options.scaleY ?? 1,

    parentId: options.parentId || null,
    children: [],

    visible: true,
    locked: false,

    warp,

    createdAt: Date.now()
  };

  recordHistory(state);

  state.deformers.push(deformer);

  if (part) {
    if (!Array.isArray(part.deformerIds)) {
      part.deformerIds = [];
    }

    part.deformerIds.push(deformer.id);
  }

  state.deformerManager.selectedDeformerId =
    deformer.id;

  recordHistory(state);

  state.project.modified = true;

  state.requestRender?.();
  state.refreshDeformerList?.();

  return deformer;
}

export function getDeformerById(state, deformerId) {
  return (state.deformers || []).find(
    item => item.id === deformerId
  ) || null;
}

export function getAllDeformers(state) {
  return [...(state.deformers || [])];
}

export function getSelectedDeformer(state) {
  ensureManager(state);

  return getDeformerById(
    state,
    state.deformerManager.selectedDeformerId
  );
}

export function selectDeformer(state, deformerId) {
  ensureManager(state);

  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (!deformer) return false;

  state.deformerManager.selectedDeformerId =
    deformerId;

  state.requestRender?.();

  return true;
}

export function removeDeformer(state, deformerId) {
  ensureManager(state);

  const index = state.deformers.findIndex(
    item => item.id === deformerId
  );

  if (index === -1) return false;

  recordHistory(state);

  state.deformers.splice(index, 1);

  for (const deformer of state.deformers) {
    if (deformer.parentId === deformerId) {
      deformer.parentId = null;
    }

    deformer.children =
      (deformer.children || []).filter(
        id => id !== deformerId
      );
  }

  for (const part of state.parts || []) {
    part.deformerIds =
      (part.deformerIds || []).filter(
        id => id !== deformerId
      );
  }

  if (
    state.deformerManager.selectedDeformerId ===
    deformerId
  ) {
    state.deformerManager.selectedDeformerId = null;
  }

  recordHistory(state);

  state.project.modified = true;

  state.requestRender?.();
  state.refreshDeformerList?.();

  return true;
}

export function renameDeformer(state, deformerId, newName) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (!deformer || typeof newName !== "string") {
    return false;
  }

  const name = newName.trim();

  if (!name || name === deformer.name) {
    return false;
  }

  recordHistory(state);

  deformer.name = name;

  recordHistory(state);

  state.project.modified = true;
  state.refreshDeformerList?.();

  return true;
}

export function setDeformerVisibility(
  state,
  deformerId,
  visible
) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (!deformer) return false;

  const nextValue = Boolean(visible);

  if (deformer.visible === nextValue) {
    return true;
  }

  recordHistory(state);

  deformer.visible = nextValue;

  recordHistory(state);

  state.project.modified = true;

  state.requestRender?.();
  state.refreshDeformerList?.();

  return true;
}

export function setDeformerLocked(
  state,
  deformerId,
  locked
) {
  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (!deformer) return false;

  const nextValue = Boolean(locked);

  if (deformer.locked === nextValue) {
    return true;
  }

  recordHistory(state);

  deformer.locked = nextValue;

  recordHistory(state);

  state.project.modified = true;

  state.requestRender?.();
  state.refreshDeformerList?.();

  return true;
}

export function getDeformersByPart(state, partId) {
  return (state.deformers || []).filter(
    item => item.partId === partId
  );
}
