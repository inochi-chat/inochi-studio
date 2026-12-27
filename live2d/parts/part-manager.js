
import { recordHistory } from "../core/history-manager.js?v=10100";
import { trimImage, adjustGeometryForTrim } from "./part-trim.js?v=10100";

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

// パーツ作成
export function createPart(state, options = {}) {
  recordHistory(state);

  // 分けたパーツが元画像サイズのままにならないよう透明余白を自動トリム
  // （切り取った分だけ位置をずらすので見た目は変わらない）
  let image = options.image || null;
  let geom = {
    x: options.x ?? 0, y: options.y ?? 0,
    width: options.width || image?.naturalWidth || image?.width || 0,
    height: options.height || image?.naturalHeight || image?.height || 0
  };
  if (image && options.trim !== false) {
    const trimmed = trimImage(image);
    if (trimmed) {
      geom = { ...geom, ...adjustGeometryForTrim(
        { ...geom, scaleX: 1, scaleY: 1, rotation: 0,
          anchorX: options.anchorX, anchorY: options.anchorY,
          pivotX: options.pivotX, pivotY: options.pivotY }, trimmed.frac) };
      image = trimmed.canvas;
    }
  }

  const part = {
    id: `part_${state.partManager.nextId++}`,
    name: options.name || "新しいパーツ",
    image,
    x: geom.x,
    y: geom.y,
    width: geom.width,
    height: geom.height,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    visible: true,
    locked: false,
    opacity: 1,

    // 色調補正
    brightness: 0,
    contrast: 0,
    saturation: 0,
    hue: 0,

    ...(typeof geom.anchorX === "number" ? { anchorX: geom.anchorX } : {}),
    ...(typeof geom.anchorY === "number" ? { anchorY: geom.anchorY } : {}),
    ...(typeof geom.pivotX === "number" ? { pivotX: geom.pivotX } : {}),
    ...(typeof geom.pivotY === "number" ? { pivotY: geom.pivotY } : {}),
    parentId: null,
    meshId: null,
    deformerIds: [],
    createdAt: Date.now()
  };

  state.parts.push(part);
  selectPart(state, part.id);

  recordHistory(state);

  state.refreshPartList?.();
  state.requestRender?.();

  return part;
}

// IDからパーツを取得
export function getPartById(state, partId) {
  return state.parts.find(part => part.id === partId) || null;
}

// 全パーツを取得
export function getAllParts(state) {
  return [...state.parts];
}

// パーツ削除
export function removePart(state, partId) {
  const index = state.parts.findIndex(part => part.id === partId);

  if (index === -1) return false;

  recordHistory(state);

  state.parts.splice(index, 1);

  state.parts.forEach(part => {
    if (part.parentId === partId) part.parentId = null;
    if (part.clipToPartId === partId) part.clipToPartId = null;
  });
  // 孤児参照を掃除 (ID再利用で別パーツに付くのを防ぐ)
  state.meshes = (state.meshes || []).filter(m => m.partId !== partId);
  const removedDeformers = new Set((state.deformers || []).filter(d => d.partId === partId).map(d => d.id));
  state.deformers = (state.deformers || []).filter(d => d.partId !== partId);
  state.bindings = (state.bindings || []).filter(b =>
    !(b.targetType === "part" && b.targetId === partId) &&
    !(b.targetType === "deformer" && removedDeformers.has(b.targetId)));
  for (const anim of state.animations || []) {
    if (Array.isArray(anim.tracks)) anim.tracks = anim.tracks.filter(t => t.partId !== partId && t.targetId !== partId);
  }

  if (state.partManager.selectedPartId === partId) {
    state.partManager.selectedPartId = null;
    state.selectedPartId = null;
  }

  recordHistory(state);

  state.refreshPartList?.();
  state.requestRender?.();

  return true;
}

// パーツ選択
export function selectPart(state, partId) {
  const part = getPartById(state, partId);

  if (!part) return false;

  state.partManager.selectedPartId = partId;
  state.selectedPartId = partId;

  return true;
}

// 名前変更
export function renamePart(state, partId, newName) {
  const part = getPartById(state, partId);

  if (!part || typeof newName !== "string") return false;

  let name = newName.trim();
  if (!name || name === part.name) return false;
  // 同名は名前ベースの連動が壊れるので自動で番号を付ける
  if (state.parts.some(p => p.id !== partId && p.name === name)) {
    let i = 2;
    while (state.parts.some(p => p.name === `${name} ${i}`)) i++;
    name = `${name} ${i}`;
  }

  recordHistory(state);
  part.name = name;
  recordHistory(state);

  state.refreshPartList?.();

  return true;
}

// 表示切り替え
export function setPartVisibility(state, partId, visible) {
  const part = getPartById(state, partId);

  if (!part) return false;

  const nextValue = Boolean(visible);

  if (part.visible === nextValue) return true;

  recordHistory(state);
  part.visible = nextValue;
  recordHistory(state);

  state.requestRender?.();
  state.refreshPartList?.();

  return true;
}

// ロック切り替え
export function setPartLocked(state, partId, locked) {
  const part = getPartById(state, partId);

  if (!part) return false;

  const nextValue = Boolean(locked);

  if (part.locked === nextValue) return true;

  recordHistory(state);
  part.locked = nextValue;
  recordHistory(state);

  state.refreshPartList?.();

  return true;
}

// パーツ複製
export function duplicatePart(state, partId) {
  const original = getPartById(state, partId);

  if (!original) return null;

  recordHistory(state);

  const duplicate = {
    ...original,

    id: `part_${state.partManager.nextId++}`,
    name: `${original.name} コピー`,

    x: (original.x || 0) + 20,
    y: (original.y || 0) + 20,

    brightness: original.brightness ?? 0,
    contrast: original.contrast ?? 0,
    saturation: original.saturation ?? 0,
    hue: original.hue ?? 0,

    // 他人のメッシュ/デフォーマーを指さない。複製は静的パーツとして作る
    meshId: null,
    deformerIds: [],
    visible: true,
    locked: false,
    physics: original.physics ? JSON.parse(JSON.stringify(original.physics)) : original.physics,

    paintStrokes: (
      original.paintStrokes || []
    ).map(stroke => ({
      ...stroke,
      points: (stroke.points || []).map(point => ({
        ...point
      })),
      runs: stroke.runs
        ? stroke.runs.map(run => ({ ...run }))
        : undefined
    })),

    maskStrokes: (
      original.maskStrokes || []
    ).map(stroke => ({
      ...stroke,
      points: (stroke.points || []).map(point => ({
        ...point
      }))
    })),

    createdAt: Date.now()
  };

  const origIndex = state.parts.findIndex(p => p.id === partId);
  state.parts.splice(origIndex + 1, 0, duplicate);

  selectPart(state, duplicate.id);

  recordHistory(state);

  state.refreshPartList?.();
  state.requestRender?.();

  return duplicate;
}

// 重なり順を変更する共通処理
function changePartOrder(state, partId, action) {
  const index = state.parts.findIndex(part => part.id === partId);

  if (index === -1) return false;

  recordHistory(state);

  const changed = action(index);

  if (!changed) return false;

  recordHistory(state);

  state.refreshPartList?.();
  state.requestRender?.();

  return true;
}

// 最前面へ
export function bringPartToFront(state, partId) {
  return changePartOrder(state, partId, index => {
    if (index === state.parts.length - 1) return false;

    const [part] = state.parts.splice(index, 1);
    state.parts.push(part);

    return true;
  });
}

// 最背面へ
export function sendPartToBack(state, partId) {
  return changePartOrder(state, partId, index => {
    if (index === 0) return false;

    const [part] = state.parts.splice(index, 1);
    state.parts.unshift(part);

    return true;
  });
}

// 1つ前へ
export function movePartForward(state, partId) {
  return changePartOrder(state, partId, index => {
    if (index === state.parts.length - 1) return false;

    [
      state.parts[index],
      state.parts[index + 1]
    ] = [
      state.parts[index + 1],
      state.parts[index]
    ];

    return true;
  });
}

// 1つ後ろへ
export function movePartBackward(state, partId) {
  return changePartOrder(state, partId, index => {
    if (index <= 0) return false;

    [
      state.parts[index],
      state.parts[index - 1]
    ] = [
      state.parts[index - 1],
      state.parts[index]
    ];

    return true;
  });
}

// 親パーツを設定
export function setPartParent(state, childId, parentId) {
  const child = getPartById(state, childId);

  if (!child) return false;

  if (parentId === null) {
    if (child.parentId === null) return true;

    recordHistory(state);
    child.parentId = null;
    recordHistory(state);

    state.refreshPartList?.();

    return true;
  }

  const parent = getPartById(state, parentId);

  if (!parent || childId === parentId) return false;

  let current = parent;

  while (current) {
    if (current.id === childId) return false;

    current = current.parentId
      ? getPartById(state, current.parentId)
      : null;
  }

  if (child.parentId === parentId) return true;

  recordHistory(state);
  child.parentId = parentId;
  recordHistory(state);

  state.refreshPartList?.();

  return true;
}

// 子パーツ一覧
export function getChildParts(state, parentId) {
  return state.parts.filter(part => part.parentId === parentId);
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
