
export function initializePartManager(state) {
  if (!Array.isArray(state.parts)) {
    state.parts = [];
  }

  state.partManager = {
    nextId: 1,
    selectedPartId: null
  };

  console.log("Part Manager: Ready");
}

export function createPart(state, options = {}) {
  const part = {
    id: `part_${state.partManager.nextId++}`,

    name: options.name || "新しいパーツ",

    image: options.image || null,

    x: options.x ?? 0,
    y: options.y ?? 0,

    width: options.width || options.image?.naturalWidth || 0,
    height: options.height || options.image?.naturalHeight || 0,

    rotation: 0,

    scaleX: 1,
    scaleY: 1,

    visible: true,
    locked: false,

    opacity: 1,

    parentId: null,

    meshId: null,

    deformerIds: [],

    createdAt: Date.now()
  };

  state.parts.push(part);

  selectPart(state, part.id);

  return part;
}

export function getPartById(state, partId) {
  return state.parts.find(
    part => part.id === partId
  ) || null;
}

export function getAllParts(state) {
  return [...state.parts];
}

export function removePart(state, partId) {
  const index = state.parts.findIndex(
    part => part.id === partId
  );

  if (index === -1) {
    return false;
  }

  state.parts.splice(index, 1);

  // 削除されたパーツを親にしていた子パーツは親を解除
  state.parts.forEach(part => {
    if (part.parentId === partId) {
      part.parentId = null;
    }
  });

  if (state.partManager.selectedPartId === partId) {
    state.partManager.selectedPartId = null;
    state.selectedPartId = null;
  }

  return true;
}

export function selectPart(state, partId) {
  const part = getPartById(state, partId);

  if (!part) {
    return false;
  }

  state.partManager.selectedPartId = partId;
  state.selectedPartId = partId;

  return true;
}

export function renamePart(state, partId, newName) {
  const part = getPartById(state, partId);

  if (!part || typeof newName !== "string") {
    return false;
  }

  const name = newName.trim();

  if (!name) {
    return false;
  }

  part.name = name;

  return true;
}

export function setPartVisibility(state, partId, visible) {
  const part = getPartById(state, partId);

  if (!part) {
    return false;
  }

  part.visible = Boolean(visible);

  return true;
}

export function setPartLocked(state, partId, locked) {
  const part = getPartById(state, partId);

  if (!part) {
    return false;
  }

  part.locked = Boolean(locked);

  return true;
}

export function duplicatePart(state, partId) {
  const original = getPartById(state, partId);

  if (!original) {
    return null;
  }

  const duplicate = {
    ...original,

    id: `part_${state.partManager.nextId++}`,

    name: `${original.name} コピー`,

    x: original.x + 20,
    y: original.y + 20,

    deformerIds: [...original.deformerIds],

    createdAt: Date.now()
  };

  state.parts.push(duplicate);

  selectPart(state, duplicate.id);

  return duplicate;
}


// パーツを最前面へ
export function bringPartToFront(state, partId) {
  const index = state.parts.findIndex(part => part.id === partId);
  if (index === -1) return false;

  const [part] = state.parts.splice(index, 1);
  state.parts.push(part);

  return true;
}

// パーツを最背面へ
export function sendPartToBack(state, partId) {
  const index = state.parts.findIndex(part => part.id === partId);
  if (index === -1) return false;

  const [part] = state.parts.splice(index, 1);
  state.parts.unshift(part);

  return true;
}

// パーツを1つ前へ
export function movePartForward(state, partId) {
  const index = state.parts.findIndex(part => part.id === partId);
  if (index === -1 || index === state.parts.length - 1) return false;

  [state.parts[index], state.parts[index + 1]] =
    [state.parts[index + 1], state.parts[index]];

  return true;
}

// パーツを1つ後ろへ
export function movePartBackward(state, partId) {
  const index = state.parts.findIndex(part => part.id === partId);
  if (index <= 0) return false;

  [state.parts[index], state.parts[index - 1]] =
    [state.parts[index - 1], state.parts[index]];

  return true;
}


// 親パーツを設定
export function setPartParent(state, childId, parentId) {
  const child = getPartById(state, childId);

  if (!child) return false;

  // 親を解除
  if (parentId === null) {
    child.parentId = null;
    return true;
  }

  const parent = getPartById(state, parentId);

  if (!parent) return false;

  // 自分自身を親にはできない
  if (childId === parentId) return false;

  // 自分の子孫を親にはできない（循環防止）
  let current = parent;

  while (current) {
    if (current.id === childId) {
      return false;
    }

    current = current.parentId
      ? getPartById(state, current.parentId)
      : null;
  }

  child.parentId = parentId;

  return true;
}

// 子パーツ一覧を取得
export function getChildParts(state, parentId) {
  return state.parts.filter(
    part => part.parentId === parentId
  );
}

// 親パーツを取得
export function getParentPart(state, partId) {
  const part = getPartById(state, partId);

  if (!part || !part.parentId) return null;

  return getPartById(state, part.parentId);
}

// 親子関係を解除
export function clearPartParent(state, childId) {
  return setPartParent(state, childId, null);
}
