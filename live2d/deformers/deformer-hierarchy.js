
import { getDeformerById } from "./deformer-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";

function worldOf(state, deformer) {
  const chain = [];
  let cur = deformer, guard = 0;
  while (cur && guard++ < 100) { chain.unshift(cur); cur = cur.parentId ? getDeformerById(state, cur.parentId) : null; }
  let w = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  for (const d of chain) {
    const r = w.rotation * Math.PI / 180;
    const sx = (d.x || 0) * w.scaleX, sy = (d.y || 0) * w.scaleY;
    w = { x: w.x + sx * Math.cos(r) - sy * Math.sin(r),
          y: w.y + sx * Math.sin(r) + sy * Math.cos(r),
          rotation: w.rotation + (d.rotation || 0),
          scaleX: w.scaleX * (d.scaleX ?? 1), scaleY: w.scaleY * (d.scaleY ?? 1) };
  }
  return w;
}
function setLocalFromWorld(child, world, parentWorld) {
  if (!parentWorld) {
    child.x = world.x; child.y = world.y; child.rotation = world.rotation;
    child.scaleX = world.scaleX; child.scaleY = world.scaleY; return;
  }
  const dx = world.x - parentWorld.x, dy = world.y - parentWorld.y;
  const r = -parentWorld.rotation * Math.PI / 180;
  child.x = (dx * Math.cos(r) - dy * Math.sin(r)) / (parentWorld.scaleX || 1);
  child.y = (dx * Math.sin(r) + dy * Math.cos(r)) / (parentWorld.scaleY || 1);
  child.rotation = world.rotation - parentWorld.rotation;
  child.scaleX = world.scaleX / (parentWorld.scaleX || 1);
  child.scaleY = world.scaleY / (parentWorld.scaleY || 1);
}

// 階層管理を初期化
export function initializeDeformerHierarchy(state) {
  if (!Array.isArray(state.deformers)) {
    state.deformers = [];
  }

  state.deformerHierarchy = {
    enabled: true
  };

  // 親子情報を同期
  synchronizeDeformerHierarchy(state);

  console.log("Deformer Hierarchy: Ready");
}

// 親子情報を同期
export function synchronizeDeformerHierarchy(state) {
  if (!Array.isArray(state.deformers)) {
    state.deformers = [];
  }

  const ids = new Set(
    state.deformers.map(item => item.id)
  );

  for (const deformer of state.deformers) {
    if (
      deformer.parentId &&
      !ids.has(deformer.parentId)
    ) {
      deformer.parentId = null;
    }

    deformer.children = [];
  }

  for (const deformer of state.deformers) {
    if (!deformer.parentId) continue;

    const parent = getDeformerById(
      state,
      deformer.parentId
    );

    if (!parent) {
      deformer.parentId = null;
      continue;
    }

    if (!Array.isArray(parent.children)) {
      parent.children = [];
    }

    if (!parent.children.includes(deformer.id)) {
      parent.children.push(deformer.id);
    }
  }

  return true;
}

// 親デフォーマーを設定
export function setDeformerParent(
  state,
  childId,
  parentId
) {
  if (!Array.isArray(state.deformers)) {
    return false;
  }

  const child = getDeformerById(state, childId);

  if (!child || childId === parentId) {
    return false;
  }

  let parent = null;

  if (parentId !== null && parentId !== undefined) {
    parent = getDeformerById(state, parentId);

    if (!parent) {
      return false;
    }

    // 自分の子孫を親に設定することを禁止
    if (isDeformerDescendant(state, parentId, childId)) {
      return false;
    }
  }

  if ((child.parentId || null) === (parent ? parent.id : null)) return true;
  recordHistory(state);
  const childWorld = worldOf(state, child);
  const parentWorld = parent ? worldOf(state, parent) : null;
  // 既存の親から子を取り除く
  if (child.parentId) {
    const oldParent = getDeformerById(
      state,
      child.parentId
    );

    if (oldParent) {
      oldParent.children =
        (oldParent.children || []).filter(
          id => id !== childId
        );
    }
  }

  child.parentId = parent ? parent.id : null;
  setLocalFromWorld(child, childWorld, parentWorld);
  if (state.project) state.project.modified = true;
  recordHistory(state);

  // 新しい親に子を登録
  if (parent) {
    if (!Array.isArray(parent.children)) {
      parent.children = [];
    }

    if (!parent.children.includes(childId)) {
      parent.children.push(childId);
    }
  }

  state.requestRender?.();
  state.refreshDeformerList?.();

  return true;
}

// 親デフォーマーを取得
export function getDeformerParent(state, childId) {
  const child = getDeformerById(state, childId);

  if (!child || !child.parentId) {
    return null;
  }

  return getDeformerById(
    state,
    child.parentId
  );
}

// 子デフォーマー一覧を取得
export function getDeformerChildren(state, parentId) {
  return (state.deformers || []).filter(
    deformer => deformer.parentId === parentId
  );
}

// 親デフォーマー一覧を取得
export function getDeformerAncestors(
  state,
  deformerId
) {
  const ancestors = [];
  const visited = new Set();

  let current = getDeformerById(
    state,
    deformerId
  );

  while (current?.parentId) {
    if (visited.has(current.parentId)) {
      break;
    }

    visited.add(current.parentId);

    const parent = getDeformerById(
      state,
      current.parentId
    );

    if (!parent) break;

    ancestors.push(parent);
    current = parent;
  }

  return ancestors;
}

// 子孫デフォーマー一覧を取得
export function getDeformerDescendants(
  state,
  parentId
) {
  const descendants = [];
  const visited = new Set([parentId]);

  function collect(currentId) {
    const children = getDeformerChildren(
      state,
      currentId
    );

    for (const child of children) {
      if (visited.has(child.id)) continue;

      visited.add(child.id);
      descendants.push(child);

      collect(child.id);
    }
  }

  collect(parentId);

  return descendants;
}

// 指定デフォーマーが別のデフォーマーの子孫か確認
export function isDeformerDescendant(
  state,
  deformerId,
  possibleAncestorId
) {
  const visited = new Set();

  let current = getDeformerById(
    state,
    deformerId
  );

  while (current?.parentId) {
    if (current.parentId === possibleAncestorId) {
      return true;
    }

    if (visited.has(current.parentId)) {
      return false;
    }

    visited.add(current.parentId);

    current = getDeformerById(
      state,
      current.parentId
    );
  }

  return false;
}

// 親子関係を解除
export function removeDeformerParent(
  state,
  childId
) {
  const child = getDeformerById(
    state,
    childId
  );

  if (!child) return false;

  if (child.parentId) {
    const parent = getDeformerById(
      state,
      child.parentId
    );

    if (parent) {
      parent.children =
        (parent.children || []).filter(
          id => id !== childId
        );
    }
  }

  child.parentId = null;

  state.requestRender?.();
  state.refreshDeformerList?.();

  return true;
}

// すべての親子関係を解除
export function clearDeformerHierarchy(state) {
  for (const deformer of state.deformers || []) {
    deformer.parentId = null;
    deformer.children = [];
  }

  state.requestRender?.();
  state.refreshDeformerList?.();

  return true;
}

// 階層ツリーを取得
export function getDeformerHierarchyTree(state) {
  const deformers = state.deformers || [];
  const visited = new Set();

  function buildTree(parentId = null) {
    return deformers
      .filter(deformer => {
        if (parentId === null) {
          const parentExists = deformers.some(
            item => item.id === deformer.parentId
          );

          return !deformer.parentId || !parentExists;
        }

        return deformer.parentId === parentId;
      })
      .filter(deformer => !visited.has(deformer.id))
      .map(deformer => {
        visited.add(deformer.id);

        return {
          id: deformer.id,
          name: deformer.name,
          type: deformer.type,
          partId: deformer.partId,
          parentId: deformer.parentId || null,
          visible: deformer.visible !== false,
          locked: Boolean(deformer.locked),
          children: buildTree(deformer.id)
        };
      });
  }

  return buildTree();
}
