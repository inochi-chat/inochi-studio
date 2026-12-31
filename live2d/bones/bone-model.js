// ボーン Stage 1/2/5: データモデル・正規化・FKポーズ計算（純粋関数のみ、DOMなし）
// 骨はパーツに属さない独立コレクション state.bones。
// 座標はキャンバス座標（レスト姿勢）。rotation は親に対する相対角（度、
// 時計回り正、0°＝レスト姿勢）。ポーズ座標は保存せず毎回計算する。
// Stage 5: パラメータ駆動は描画時オフセット方式。computeBonePoses の
// rotationOffsets（骨ID→角度オフセット）でだけ実効角度を変え、
// bone.rotation・レスト座標・ウェイト・履歴には一切書き込まない。

// 分離ガード用マーカー（後続ファイルが namespace import で確認する）。
export const BONE_STAGE5 = true;

// 1骨あたりのパラメータ駆動オフセット合計の上限（度）。
// 複数パラメータの加算はオフセット計算側で行い、最終防衛として
// computeBonePoses でもこの範囲へクランプする。
export const BONE_ROTATION_OFFSET_LIMIT = 60;

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

// 角度を (-180, 180]・小数2桁へ正規化する。NaN・無限大は 0°。
export function wrapBoneAngle(deg) {
  const number = Number(deg);
  if (!Number.isFinite(number)) return 0;
  let wrapped = ((number + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180) wrapped = 180;
  wrapped = round2(wrapped);
  if (wrapped === -180) wrapped = 180;
  return wrapped === 0 ? 0 : wrapped;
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
      rotation: wrapBoneAngle(item.rotation),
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

// 骨の角度を設定する。ロック中・存在しない骨・異常値は拒否して false。
// レスト座標や他骨には触れない。
export function setBoneRotation(bones, boneId, deg) {
  const bone = (bones || []).find(item => item.id === boneId);
  if (!bone || bone.locked) return false;
  if (!Number.isFinite(Number(deg))) return false;
  bone.rotation = wrapBoneAngle(deg);
  return true;
}

// rotationOffsets から1骨分のオフセットを取り出す。
// Map・プレーンオブジェクトのどちらでも受け付け、異常値・欠落は 0°。
// 合計は ±BONE_ROTATION_OFFSET_LIMIT へクランプする（最終防衛）。
// ロック中の骨はパラメータ駆動も停止するため常に 0° を返す
// （親骨の回転による追随は従来通り効く）。
function boneRotationOffset(bone, rotationOffsets) {
  if (!rotationOffsets || bone.locked) return 0;
  const raw = typeof rotationOffsets.get === "function"
    ? rotationOffsets.get(bone.id)
    : rotationOffsets[bone.id];
  const number = Number(raw);
  if (!Number.isFinite(number)) return 0;
  return Math.min(
    BONE_ROTATION_OFFSET_LIMIT,
    Math.max(-BONE_ROTATION_OFFSET_LIMIT, number));
}

// FKポーズを計算する。戻り値は Map<boneId, {rootX, rootY, tipX, tipY,
// worldRotation}>。レスト座標は書き換えない。
// 子のポーズ根は親のポーズ変換で自分のレスト根を移すため、親tipと
// 子rootが一致していれば接続が保たれ、不一致でも相対オフセットが
// 剛体として回る（勝手に接続補正しない）。骨の長さは常に保存される。
// 祖先含め全て0°の骨はレスト座標をそのまま返し、誤差ゼロで一致する。
// 循環・壊れた親子データでも無限再帰しない。
//
// Stage 5: rotationOffsets（省略可、Map<boneId, 度> または
// {boneId: 度}）は描画時だけの角度オフセット。実効ローカル角度は
// wrapBoneAngle(bone.rotation + クランプ済みオフセット) で、
// bone.rotation 自体は書き換えない。省略・全て0°なら従来と完全一致し、
// 恒等ショートカットもそのまま効く。オフセットは骨ごとに1回だけ
// ローカル角度へ足すため、親子で二重加算にはならない
// （子のワールド角は祖先の実効角度の和になるのがFKの通常動作）。
export function computeBonePoses(bones, rotationOffsets = null) {
  const list = (bones || []).filter(
    bone => bone && typeof bone.id === "string" && bone.id);
  const byId = new Map();
  for (const bone of list) {
    if (!byId.has(bone.id)) byId.set(bone.id, bone);
  }

  const poses = new Map();
  const identity = new Map();

  const resolve = (bone, visiting) => {
    if (poses.has(bone.id)) return poses.get(bone.id);

    const rootX = finiteOr(bone.x, 0);
    const rootY = finiteOr(bone.y, 0);
    const tipX = finiteOr(bone.tipX, rootX);
    const tipY = finiteOr(bone.tipY, rootY);
    const localRotation = wrapBoneAngle(
      finiteOr(bone.rotation, 0) +
      boneRotationOffset(bone, rotationOffsets));

    let parent = bone.parentId ? byId.get(bone.parentId) : null;
    if (parent === bone || (parent && visiting.has(parent.id))) {
      parent = null;
    }

    let pose;
    if (!parent) {
      if (localRotation === 0) {
        pose = { rootX, rootY, tipX, tipY, worldRotation: 0 };
        identity.set(bone.id, true);
      } else {
        const rad = localRotation * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = tipX - rootX;
        const dy = tipY - rootY;
        pose = {
          rootX,
          rootY,
          tipX: rootX + dx * cos - dy * sin,
          tipY: rootY + dx * sin + dy * cos,
          worldRotation: localRotation
        };
        identity.set(bone.id, false);
      }
    } else {
      visiting.add(bone.id);
      const parentPose = resolve(parent, visiting);
      visiting.delete(bone.id);

      if (identity.get(parent.id) && localRotation === 0) {
        pose = { rootX, rootY, tipX, tipY, worldRotation: 0 };
        identity.set(bone.id, true);
      } else {
        const parentRootX = finiteOr(parent.x, 0);
        const parentRootY = finiteOr(parent.y, 0);
        const parentRad = parentPose.worldRotation * Math.PI / 180;
        const parentCos = Math.cos(parentRad);
        const parentSin = Math.sin(parentRad);
        const offsetX = rootX - parentRootX;
        const offsetY = rootY - parentRootY;
        const poseRootX = parentPose.rootX +
          offsetX * parentCos - offsetY * parentSin;
        const poseRootY = parentPose.rootY +
          offsetX * parentSin + offsetY * parentCos;

        const worldRotation = wrapBoneAngle(
          parentPose.worldRotation + localRotation);
        const rad = worldRotation * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = tipX - rootX;
        const dy = tipY - rootY;
        pose = {
          rootX: poseRootX,
          rootY: poseRootY,
          tipX: poseRootX + dx * cos - dy * sin,
          tipY: poseRootY + dx * sin + dy * cos,
          worldRotation
        };
        identity.set(bone.id, false);
      }
    }

    poses.set(bone.id, pose);
    return pose;
  };

  for (const bone of byId.values()) resolve(bone, new Set());
  return poses;
}

// ワールド座標に最も近い関節を探す。radiusWorld はワールド換算の許容半径。
// poses（computeBonePoses の戻り値）が渡されたらポーズ座標で判定し、
// 省略時は従来通りレスト座標で判定する。
export function findBoneJointAt(bones, x, y, radiusWorld, poses = null) {
  let best = null;
  for (const bone of bones || []) {
    const pose = poses?.get?.(bone.id);
    const joints = [
      { joint: "tip", jx: pose ? pose.tipX : bone.tipX, jy: pose ? pose.tipY : bone.tipY },
      { joint: "root", jx: pose ? pose.rootX : bone.x, jy: pose ? pose.rootY : bone.y }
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
// poses が渡されたらポーズ座標で判定し、省略時はレスト座標で判定する。
export function findBoneAt(bones, x, y, radiusWorld, poses = null) {
  let best = null;
  for (const bone of bones || []) {
    const pose = poses?.get?.(bone.id);
    const rootX = pose ? pose.rootX : bone.x;
    const rootY = pose ? pose.rootY : bone.y;
    const tipX = pose ? pose.tipX : bone.tipX;
    const tipY = pose ? pose.tipY : bone.tipY;
    const dx = tipX - rootX;
    const dy = tipY - rootY;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq > 0
      ? Math.min(1, Math.max(0,
          ((x - rootX) * dx + (y - rootY) * dy) / lengthSq))
      : 0;
    const px = rootX + dx * t;
    const py = rootY + dy * t;
    const distance = Math.hypot(px - x, py - y);
    if (distance <= radiusWorld && (!best || distance < best.distance)) {
      best = { bone, distance };
    }
  }
  return best;
}
