
import { recordHistory } from "../core/history-manager.js?v=11700";
import { createWarpDeformer } from "./warp-deformer.js?v=10100";
import { createRotationDeformer } from "./rotation-deformer.js?v=10100";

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
    state.deformerManager = {
      nextId: getNextId(state.deformers),
      selectedDeformerId: null
    };
  }

  const manager = state.deformerManager;

  manager.nextId = Math.max(
    Number(manager.nextId) || 1,
    getNextId(state.deformers)
  );

  if (
    manager.selectedDeformerId &&
    !state.deformers.some(
      item => item.id === manager.selectedDeformerId
    )
  ) {
    manager.selectedDeformerId = null;
  }

  return manager;
}

function markModified(state) {
  if (state.project) {
    state.project.modified = true;
  }
}

function notifyChanges(state) {
  state.requestRender?.();
  state.refreshDeformerList?.();
}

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

export function initializeDeformerManager(state) {
  if (!Array.isArray(state.deformers)) {
    state.deformers = [];
  }

  const previousSelectedId =
    state.deformerManager?.selectedDeformerId;

  state.deformerManager = {
    nextId: getNextId(state.deformers),
    selectedDeformerId: state.deformers.some(
      item => item.id === previousSelectedId
    )
      ? previousSelectedId
      : null
  };

  console.log("Deformer Manager: Ready");
}

export function createDeformer(state, options = {}) {
  const manager = ensureManager(state);

  const part = options.partId
    ? (state.parts || []).find(
        item => item.id === options.partId
      )
    : null;

  if (options.partId && !part) {
    return null;
  }

  const dimensions = part
    ? getPartDimensions(part)
    : { width: 200, height: 200 };

  const width = Number(options.width) > 0
    ? Number(options.width)
    : dimensions.width;

  const height = Number(options.height) > 0
    ? Number(options.height)
    : dimensions.height;

  const columns = Math.max(
    1,
    Math.min(30, Math.floor(options.columns ?? 2))
  );

  const rows = Math.max(
    1,
    Math.min(30, Math.floor(options.rows ?? 2))
  );

  const type = options.type === "rotation"
    ? "rotation"
    : "warp";

  const id = `deformer_${manager.nextId++}`;

    const x = options.x ?? (
    type === "rotation" && part
      ? (part.x || 0) + width / 2
      : part?.x ?? 0
  );

  const y = options.y ?? (
    type === "rotation" && part
      ? (part.y || 0) + height / 2
      : part?.y ?? 0
  );

  let deformationData = {};

  if (type === "rotation") {
    deformationData = createRotationDeformer({
      x,
      y,
      rotation: options.rotation ?? 0,
      minRotation: options.minRotation ?? -180,
      maxRotation: options.maxRotation ?? 180,
      scaleX: options.scaleX ?? 1,
      scaleY: options.scaleY ?? 1,
      locked: options.locked ?? false
    });
  } else {
    deformationData = {
      warp: createWarpDeformer({
        width,
        height,
        columns,
        rows
      })
    };
  }

  const deformer = {
    id,
    name: options.name?.trim() ||
      (type === "rotation"
        ? "新しい回転デフォーマー"
        : "新しいワープデフォーマー"),

    type,
    partId: options.partId || null,

    x,
    y,

    width,
    height,

    rotation: options.rotation ?? 0,
    scaleX: options.scaleX ?? 1,
    scaleY: options.scaleY ?? 1,

    parentId: options.parentId || null,
    children: [],

    visible: options.visible ?? true,
    locked: options.locked ?? false,

    ...deformationData,

    createdAt: Date.now()
  };

  if (deformer.parentId) {
    const parent = getDeformerById(
      state,
      deformer.parentId
    );

    if (!parent || parent.id === id) {
      deformer.parentId = null;
    }
  }

  recordHistory(state);

  state.deformers.push(deformer);

  if (deformer.parentId) {
    const parent = getDeformerById(
      state,
      deformer.parentId
    );

    if (parent) {
      if (!Array.isArray(parent.children)) {
        parent.children = [];
      }

      if (!parent.children.includes(id)) {
        parent.children.push(id);
      }
    }
  }

  if (part) {
    if (!Array.isArray(part.deformerIds)) {
      part.deformerIds = [];
    }

    if (!part.deformerIds.includes(id)) {
      part.deformerIds.push(id);
    }
  }

  manager.selectedDeformerId = id;

  recordHistory(state);

  markModified(state);
  notifyChanges(state);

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
  const manager = ensureManager(state);

  return getDeformerById(
    state,
    manager.selectedDeformerId
  );
}

export function selectDeformer(state, deformerId) {
  const manager = ensureManager(state);

  const deformer = getDeformerById(
    state,
    deformerId
  );

  if (!deformer) {
    return false;
  }

  if (manager.selectedDeformerId === deformerId) {
    return true;
  }

  manager.selectedDeformerId = deformerId;

  state.requestRender?.();

  return true;
}

export function removeDeformer(state, deformerId) {
  const manager = ensureManager(state);

  const index = state.deformers.findIndex(
    item => item.id === deformerId
  );

  if (index === -1) {
    return false;
  }

  const deformer = state.deformers[index];

  recordHistory(state);

  if (deformer.parentId) {
    const parent = getDeformerById(
      state,
      deformer.parentId
    );

    if (parent) {
      parent.children = (parent.children || []).filter(
        id => id !== deformerId
      );
    }
  }

  // 連動の孤児を消す
  if (Array.isArray(state.bindings)) {
    state.bindings = state.bindings.filter(b =>
      !(b.targetType === "deformer" && b.targetId === deformerId));
  }
  for (const child of state.deformers) {
    if (child.parentId === deformerId) {
      child.parentId = deformer.parentId || null;
      if (deformer.parentId) {
        const gp = getDeformerById(state, deformer.parentId);
        if (gp && !(gp.children || []).includes(child.id)) (gp.children ||= []).push(child.id);
      }
    }

    child.children = (child.children || []).filter(
      id => id !== deformerId
    );
  }

  state.deformers.splice(index, 1);

  for (const part of state.parts || []) {
    part.deformerIds = (
      part.deformerIds || []
    ).filter(id => id !== deformerId);
  }

  if (manager.selectedDeformerId === deformerId) {
    manager.selectedDeformerId = null;
  }

  recordHistory(state);

  markModified(state);
  notifyChanges(state);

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

  markModified(state);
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

  if (!deformer) {
    return false;
  }

  const nextValue = Boolean(visible);

  if (deformer.visible === nextValue) {
    return true;
  }

  recordHistory(state);

  deformer.visible = nextValue;

  recordHistory(state);

  markModified(state);
  notifyChanges(state);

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

  if (!deformer) {
    return false;
  }

  const nextValue = Boolean(locked);

  if (deformer.locked === nextValue) {
    return true;
  }

  recordHistory(state);

  deformer.locked = nextValue;

  recordHistory(state);

  markModified(state);
  notifyChanges(state);

  return true;
}

export function getDeformersByPart(state, partId) {
  return (state.deformers || []).filter(
    item => item.partId === partId
  );
}

export function getDeformersByParent(state, parentId) {
  return (state.deformers || []).filter(
    item => item.parentId === parentId
  );
}

export function getRootDeformers(state) {
  const deformers = state.deformers || [];

  const ids = new Set(
    deformers.map(item => item.id)
  );

  return deformers.filter(
    item => !item.parentId || !ids.has(item.parentId)
  );
}

export function setSelectedDeformer(state, deformerId) {
  return selectDeformer(state, deformerId);
}
