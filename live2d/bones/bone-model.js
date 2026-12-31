// ボーン Stage 1: データモデル・正規化・検証（純粋関数のみ、DOMなし）
// 骨はパーツに属さない独立コレクション state.bones。
// 座標はキャンバス座標（レスト姿勢）。回転・ウェイトは後続ステージ。

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function ensureBones(state) {
  if (!Array.isArray(state.bones)) state.bones = [];
  if (state.selectedBoneId === undefined) state.selectedBoneId = null;
  return state.bones;
}

export function nextBoneId(bones) {
  let max = 0;
  for (const bone of bones || []) {
    const match = /^bone_(\d+)$/.exec(bone?.id || "");
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `bone_${max + 1}`;
}

export function nextBoneName(bones) {
  const names = new Set((bones || []).map(bone => bone?.name));
  let number = (bones || []).length + 1;
  while (names.has(`骨${number}`)) number += 1;
  return `骨${number}`;
}

export function createBone(bones, { x, y, tipX, tipY, parentId = null }) {
  return {
    id: nextBoneId(bones),
    name: nextBoneName(bones),
    parentId: parentId || null,
    x: round2(finiteOr(x, 0)),
    y: round2(finiteOr(y, 0)),
    tipX: round2(finiteOr(tipX, 0)),
    tipY: round2(finiteOr(tipY, 0)),
    rotation: 0,
    visible: true,
    locked: false,
    partId: null
  };
}

// 保存・復元・履歴復元の3箇所で通す正規化（moveGroups方式）。
// 非配列・不正項目・重複id・自己親・循環・存在しない親を落とす。
// validPartIds が渡された場合、存在しないパーツへの partId ヒントだけ外す
// （骨自体は消さない）。
export function normalizeBones(list, validPartIds = null) {
  if (!Array.isArray(list)) return [];

  const bones = [];
  const seen = new Set();

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.id !== "string" || !item.id) continue;
    if (seen.has(item.id)) continue;

    const x = finiteOr(item.x, NaN);
    const y = finiteOr(item.y, NaN);
    const tipX = finiteOr(item.tipX, NaN);
    const tipY = finiteOr(item.tipY, NaN);
    if (![x, y, tipX, tipY].every(Number.isFinite)) continue;

    seen.add(item.id);
    bones.push({
      id: item.id,
      name: typeof item.name === "string" && item.name.trim()
        ? item.name.slice(0, 40)
        : "骨",
      parentId: typeof item.parentId === "string" && item.parentId
        ? item.parentId
        : null,
      x: round2(x),
      y: round2(y),
      tipX: round2(tipX),
      tipY: round2(tipY),
      rotation: finiteOr(item.rotation, 0),
      visible: item.visible !== false,
      locked: item.locked === true,
      partId: typeof item.partId === "string" && item.partId &&
        (!validPartIds || validPartIds.has(item.partId))
        ? item.partId
        : null
    });
  }

  const byId = new Map(bones.map(bone => [bone.id, bone]));

  for (const bone of bones) {
    if (bone.parentId === bone.id || !byId.has(bone.parentId)) {
      bone.parentId = null;
    }
  }

  // 循環を打ち切る（祖先を辿って自分に戻る骨の親を外す）
  for (const bone of bones) {
    const visited = new Set([bone.id]);
    let current = bone;
    while (current.parentId) {
      if (visited.has(current.parentId)) {
        bone.parentId = null;
        break;
      }
      visited.add(current.parentId);
      current = byId.get(current.parentId);
      if (!current) break;
    }
  }

  return bones;
}

export function boneChildren(bones, boneId) {
  return (bones || []).filter(bone => bone.parentId === boneId);
}

export function boneDescendantIds(bones, boneId) {
  const result = new Set();
  const queue = [boneId];
  while (queue.length) {
    const current = queue.shift();
    for (const child of boneChildren(bones, current)) {
      if (!result.has(child.id)) {
        result.add(child.id);
        queue.push(child.id);
      }
    }
  }
  return result;
}

// parentId を付け替えてよいか（自分・子孫・存在しない骨は不可）
export function canSetBoneParent(bones, boneId, parentId) {
  if (!parentId) return true;
  if (parentId === boneId) return false;
  if (!(bones || []).some(bone => bone.id === parentId)) return false;
  return !boneDescendantIds(bones, boneId).has(parentId);
}

// 骨を削除する。子骨は削除せず、削除した骨の親へ付け替える。
// パーツ・メッシュには一切触らない。戻り値は付け替えた子骨の数。
export function deleteBone(bones, boneId) {
  const index = (bones || []).findIndex(bone => bone.id === boneId);
  if (index === -1) return -1;
  const [removed] = bones.splice(index, 1);
  let reparented = 0;
  for (const bone of bones) {
    if (bone.parentId === boneId) {
      bone.parentId = removed.parentId || null;
      reparented += 1;
    }
  }
  return reparented;
}

// 関節（root / tip）を動かす。tip を動かしたら、旧tipに接続していた
// 子骨の根も一緒に動かす。ロック中は動かさない。
export function moveBoneJoint(bones, boneId, joint, x, y) {
  const bone = (bones || []).find(item => item.id === boneId);
  if (!bone || bone.locked) return false;

  const nextX = round2(finiteOr(x, NaN));
  const nextY = round2(finiteOr(y, NaN));
  if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) return false;

  if (joint === "tip") {
    const oldTipX = bone.tipX;
    const oldTipY = bone.tipY;
    bone.tipX = nextX;
    bone.tipY = nextY;
    for (const child of boneChildren(bones, boneId)) {
      if (child.locked) continue;
      if (Math.hypot(child.x - oldTipX, child.y - oldTipY) < 0.01) {
        child.x = nextX;
        child.y = nextY;
      }
    }
    return true;
  }

  bone.x = nextX;
  bone.y = nextY;
  return true;
}

// ワールド座標に最も近い関節を探す。radiusWorld はワールド換算の許容半径。
export function findBoneJointAt(bones, x, y, radiusWorld) {
  let best = null;
  for (const bone of bones || []) {
    const joints = [
      { joint: "tip", jx: bone.tipX, jy: bone.tipY },
      { joint: "root", jx: bone.x, jy: bone.y }
    ];
    for (const entry of joints) {
      const distance = Math.hypot(entry.jx - x, entry.jy - y);
      if (distance <= radiusWorld && (!best || distance < best.distance)) {
        best = { bone, joint: entry.joint, distance };
      }
    }
  }
  return best;
}

// ワールド座標に最も近い骨の線分を探す（選択用）。
export function findBoneAt(bones, x, y, radiusWorld) {
  let best = null;
  for (const bone of bones || []) {
    const dx = bone.tipX - bone.x;
    const dy = bone.tipY - bone.y;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq > 0
      ? Math.min(1, Math.max(0,
          ((x - bone.x) * dx + (y - bone.y) * dy) / lengthSq))
      : 0;
    const px = bone.x + dx * t;
    const py = bone.y + dy * t;
    const distance = Math.hypot(px - x, py - y);
    if (distance <= radiusWorld && (!best || distance < best.distance)) {
      best = { bone, distance };
    }
  }
  return best;
}
