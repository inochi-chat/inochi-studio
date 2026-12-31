// ボーン Stage 3: ウェイト正規化・自動ウェイト・スキニング（純粋関数のみ、DOMなし）
// 骨は state.bones（キャンバス座標レスト、rotation は親相対）。
// メッシュ頂点の x/y はパーツローカル座標、originalX/originalY がレスト位置、
// x - originalX が手動変形の差分。ウェイトは頂点の boneWeights
// （{ boneId: 0..1 }、合計 <= 1、残りは恒等変換として扱う）。
// 手動で付けたウェイトの頂点は boneWeightsManual === true で自動計算から守る。
// 座標変換は render-utils.js partPointToScreen のキャンバス変換部分
// （zoom / pan / physics を除く）と一致させる。

import { boneDescendantIds } from "./bone-model.js?v=11300";

const MAX_WEIGHT_BONES = 4;
const MIN_WEIGHT = 0.01;
const SCALE_EPSILON = 1e-6;

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// 値の降順、同値は boneId 昇順（入力順に依らず冪等にするため）。
function compareWeightEntries(a, b) {
  if (b[1] !== a[1]) return b[1] - a[1];
  if (a[0] < b[0]) return -1;
  if (a[0] > b[0]) return 1;
  return 0;
}

function entriesToWeights(entries) {
  if (!entries.length) return undefined;
  const weights = {};
  for (const [boneId, value] of entries) weights[boneId] = value;
  return weights;
}

// エントリ配列 [[boneId, value], ...] を
// 上限4 → 合計>1なら比例縮小 → 小数3桁丸め → 0.01未満剪定 の順で整える。
// 丸めで合計が1を超えた分は最大のエントリから 0.001 ずつ引く
// （合計 <= 1 を保証し、再実行しても変わらない）。
function finalizeWeightEntries(entries) {
  const sorted = [...entries].sort(compareWeightEntries)
    .slice(0, MAX_WEIGHT_BONES);
  if (!sorted.length) return [];

  const sum = sorted.reduce((total, [, value]) => total + value, 0);
  const factor = sum > 1 ? 1 / sum : 1;

  // 千分率の整数で扱い、浮動小数点の誤差で合計が1を超えないようにする。
  let thousandths = sorted.map(([boneId, value]) => [
    boneId,
    Math.round(value * factor * 1000)
  ]);
  thousandths = thousandths.filter(([, value]) => value >= MIN_WEIGHT * 1000);

  let total = thousandths.reduce((acc, [, value]) => acc + value, 0);
  while (total > 1000 && thousandths.length) {
    // 最大のエントリ（同値は boneId 昇順で先頭）から引く。
    let target = 0;
    for (let i = 1; i < thousandths.length; i += 1) {
      if (thousandths[i][1] > thousandths[target][1]) target = i;
    }
    thousandths[target][1] -= 1;
    total -= 1;
    if (thousandths[target][1] < MIN_WEIGHT * 1000) {
      total -= thousandths[target][1];
      thousandths.splice(target, 1);
    }
  }

  return thousandths
    .map(([boneId, value]) => [boneId, value / 1000])
    .sort(compareWeightEntries);
}

// ウェイトを正規化する。戻り値は undefined（空）または { boneId: number }。
// - validBoneIds（Set / 配列 / null）が渡されたら、そこに無い骨を除去
// - 非数・NaN・負・0.01未満を除去、上位4骨まで
// - 合計が1を超えた場合のみ比例縮小（合計を1へ引き上げることはしない）
// - 小数3桁に丸め、丸め後0.01未満は再剪定、合計は常に <= 1
export function normalizeBoneWeights(weights, validBoneIds = null) {
  if (!isPlainObject(weights)) return undefined;

  const valid = validBoneIds == null
    ? null
    : (validBoneIds instanceof Set ? validBoneIds : new Set(validBoneIds));

  const entries = [];
  for (const [boneId, value] of Object.entries(weights)) {
    if (!boneId) continue;
    if (valid && !valid.has(boneId)) continue;
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (value < MIN_WEIGHT) continue;
    entries.push([boneId, value]);
  }

  return entriesToWeights(finalizeWeightEntries(entries));
}

function weightsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(key => b[key] === a[key]);
}

// meshes はメッシュ配列（単一メッシュも可）。頂点配列を取り出す。
function meshList(meshes) {
  if (Array.isArray(meshes)) return meshes;
  if (meshes && Array.isArray(meshes.vertices)) return [meshes];
  return [];
}

function vertexList(mesh) {
  return mesh && Array.isArray(mesh.vertices) ? mesh.vertices : [];
}

function boneMap(bones) {
  const map = new Map();
  for (const bone of bones || []) {
    if (bone && typeof bone.id === "string" && bone.id && !map.has(bone.id)) {
      map.set(bone.id, bone);
    }
  }
  return map;
}

// 全メッシュの頂点ウェイトを正規化する（保存・復元時の孤児掃除用）。
// 存在しない骨への参照・不正値を除去し、空になったら boneWeights と
// boneWeightsManual を削除する。
// 戻り値 { removed, changed }: removed = 除去した骨参照の数、
// changed = 書き換えた頂点の数。
export function normalizeMeshesBoneWeights(meshes, bones) {
  const validBoneIds = new Set(boneMap(bones).keys());
  let removed = 0;
  let changed = 0;

  for (const mesh of meshList(meshes)) {
    for (const vertex of vertexList(mesh)) {
      if (!vertex || typeof vertex !== "object") continue;
      const before = vertex.boneWeights;
      const after = normalizeBoneWeights(before, validBoneIds);

      if (isPlainObject(before)) {
        const kept = after ? new Set(Object.keys(after)) : new Set();
        for (const boneId of Object.keys(before)) {
          if (!kept.has(boneId)) removed += 1;
        }
      }

      let vertexChanged = false;
      if (after === undefined) {
        if ("boneWeights" in vertex) {
          delete vertex.boneWeights;
          vertexChanged = true;
        }
        if ("boneWeightsManual" in vertex) {
          delete vertex.boneWeightsManual;
          vertexChanged = true;
        }
      } else if (!weightsEqual(before, after)) {
        vertex.boneWeights = after;
        vertexChanged = true;
      }
      if (vertexChanged) changed += 1;
    }
  }

  return { removed, changed };
}

// 指定した骨へのウェイトを全頂点から除去する（骨削除時）。
// ロック頂点・手動頂点も対象。空になったら boneWeights と
// boneWeightsManual を削除する。戻り値は変更した頂点数。
export function removeBoneWeights(meshes, boneId) {
  let changed = 0;
  for (const mesh of meshList(meshes)) {
    for (const vertex of vertexList(mesh)) {
      if (!vertex || typeof vertex !== "object") continue;
      if (!isPlainObject(vertex.boneWeights)) continue;
      if (!(boneId in vertex.boneWeights)) continue;

      const rest = { ...vertex.boneWeights };
      delete rest[boneId];
      const after = normalizeBoneWeights(rest);
      if (after === undefined) {
        delete vertex.boneWeights;
        delete vertex.boneWeightsManual;
      } else {
        vertex.boneWeights = after;
      }
      changed += 1;
    }
  }
  return changed;
}

// 候補骨IDを展開する。存在する骨のみ、重複除去。
// includeDescendants が真なら子孫骨も含める（候補の直後に子孫を並べる）。
// ロック骨の除外はここでは行わない（候補選択側・自動計算側で扱う）。
export function expandCandidateBoneIds(bones, candidateIds, includeDescendants) {
  const byId = boneMap(bones);
  const candidates = candidateIds instanceof Set
    ? [...candidateIds]
    : (Array.isArray(candidateIds)
      ? candidateIds
      : (typeof candidateIds === "string" ? [candidateIds] : []));

  const result = [];
  const seen = new Set();
  const push = boneId => {
    if (byId.has(boneId) && !seen.has(boneId)) {
      seen.add(boneId);
      result.push(boneId);
    }
  };

  for (const boneId of candidates) {
    if (!byId.has(boneId)) continue;
    push(boneId);
    if (includeDescendants) {
      for (const descendantId of boneDescendantIds(bones, boneId)) {
        push(descendantId);
      }
    }
  }
  return result;
}

// パーツの anchor / pivot / scale / rotation を取り出す。
// anchor は拡縮の中心、pivot は回転の中心（既定は anchor、どちらも割合）。
function partGeometry(part, width, height) {
  const safePart = part && typeof part === "object" ? part : {};
  const w = finiteOr(width, 0);
  const h = finiteOr(height, 0);
  const anchorFracX = Number.isFinite(safePart.anchorX) ? safePart.anchorX : 0.5;
  const anchorFracY = Number.isFinite(safePart.anchorY) ? safePart.anchorY : 0.5;
  const pivotFracX = Number.isFinite(safePart.pivotX)
    ? safePart.pivotX : anchorFracX;
  const pivotFracY = Number.isFinite(safePart.pivotY)
    ? safePart.pivotY : anchorFracY;
  return {
    x: finiteOr(safePart.x, 0),
    y: finiteOr(safePart.y, 0),
    anchorX: w * anchorFracX,
    anchorY: h * anchorFracY,
    pivotX: w * pivotFracX,
    pivotY: h * pivotFracY,
    scaleX: Number.isFinite(safePart.scaleX) ? safePart.scaleX : 1,
    scaleY: Number.isFinite(safePart.scaleY) ? safePart.scaleY : 1,
    rotation: finiteOr(safePart.rotation, 0)
  };
}

// パーツローカル座標 → キャンバス座標。
// partPointToScreen から zoom / pan / physics を除いたものと一致する。
export function partLocalToCanvas(part, width, height, x, y) {
  const geom = partGeometry(part, width, height);
  const dx = geom.anchorX - geom.pivotX +
    (finiteOr(x, 0) - geom.anchorX) * geom.scaleX;
  const dy = geom.anchorY - geom.pivotY +
    (finiteOr(y, 0) - geom.anchorY) * geom.scaleY;
  const rad = geom.rotation * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: geom.x + geom.pivotX + dx * cos - dy * sin,
    y: geom.y + geom.pivotY + dx * sin + dy * cos
  };
}

// キャンバス座標 → パーツローカル座標（partLocalToCanvas の逆変換）。
// scaleX / scaleY の絶対値が 1e-6 未満なら逆変換できないので null。
export function canvasToPartLocal(part, width, height, x, y) {
  const geom = partGeometry(part, width, height);
  if (Math.abs(geom.scaleX) < SCALE_EPSILON ||
      Math.abs(geom.scaleY) < SCALE_EPSILON) {
    return null;
  }
  const dx = finiteOr(x, 0) - geom.x - geom.pivotX;
  const dy = finiteOr(y, 0) - geom.y - geom.pivotY;
  const rad = -geom.rotation * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return {
    x: (rx - (geom.anchorX - geom.pivotX)) / geom.scaleX + geom.anchorX,
    y: (ry - (geom.anchorY - geom.pivotY)) / geom.scaleY + geom.anchorY
  };
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq > 0
    ? Math.min(1, Math.max(0, ((px - x1) * dx + (py - y1) * dy) / lengthSq))
    : 0;
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

// 自動ウェイトを計算する。戻り値は頂点と同順の配列（undefined | weights）。
// 頂点自体は書き換えない（反映は applyAutoBoneWeights）。
//
// - レスト幾何のみ使う（originalX/Y → キャンバス座標、骨はレスト線分）。
//   ポーズや手動変形には影響されないので、何度実行しても同じ結果（冪等）。
// - 点と骨線分の距離 d、影響半径 R = clamp(骨長 * spread, 32, 600)、
//   score = (1 - (d/R)^2)^2（d >= R は 0）。
// - ロック骨は候補から除外する。ロック頂点・手動頂点は既存ウェイトを
//   正規化してそのまま返す。
// - 既存ウェイトのうち候補外の骨（ロック骨を含む）の分は確保質量として
//   保持し、候補分だけを置換する。候補ウェイトは
//   w_i = score_i / max(1, Σscore) を残り容量 (1 - 確保質量) 倍して配分し、
//   合計 <= 1 を保証する。上位4骨（確保分を含む）・剪定・丸めは
//   normalizeBoneWeights と同じ規則。
export function computeAutoBoneWeights({
  part, width, height, mesh, bones, candidateIds, spread = 1
} = {}) {
  const vertices = vertexList(mesh);
  const byId = boneMap(bones);
  const validBoneIds = new Set(byId.keys());
  const safeSpread = Number.isFinite(spread) ? spread : 1;

  const candidateList = candidateIds instanceof Set
    ? [...candidateIds]
    : (Array.isArray(candidateIds) ? candidateIds : []);
  const effectiveCandidates = [];
  const effectiveIds = new Set();
  for (const boneId of candidateList) {
    const bone = byId.get(boneId);
    if (!bone || bone.locked || effectiveIds.has(boneId)) continue;
    effectiveIds.add(boneId);
    effectiveCandidates.push(bone);
  }

  return vertices.map(vertex => {
    if (!vertex || typeof vertex !== "object") return undefined;

    if (vertex.locked || vertex.boneWeightsManual) {
      return normalizeBoneWeights(vertex.boneWeights, validBoneIds);
    }

    // 候補外の既存ウェイトを確保質量として保持する。
    const reservedRaw = {};
    if (isPlainObject(vertex.boneWeights)) {
      for (const [boneId, value] of Object.entries(vertex.boneWeights)) {
        if (!effectiveIds.has(boneId)) reservedRaw[boneId] = value;
      }
    }
    const reserved = normalizeBoneWeights(reservedRaw, validBoneIds);
    const reservedEntries = reserved ? Object.entries(reserved) : [];
    const reservedMass = reservedEntries
      .reduce((total, [, value]) => total + value, 0);
    const capacity = Math.max(0, 1 - reservedMass);
    const slots = MAX_WEIGHT_BONES - reservedEntries.length;

    if (!effectiveCandidates.length || slots <= 0 || capacity <= 0) {
      return reserved;
    }

    const originalX = Number.isFinite(vertex.originalX)
      ? vertex.originalX : finiteOr(vertex.x, 0);
    const originalY = Number.isFinite(vertex.originalY)
      ? vertex.originalY : finiteOr(vertex.y, 0);
    const point = partLocalToCanvas(part, width, height, originalX, originalY);

    const scores = [];
    let scoreSum = 0;
    for (const bone of effectiveCandidates) {
      const rootX = finiteOr(bone.x, 0);
      const rootY = finiteOr(bone.y, 0);
      const tipX = finiteOr(bone.tipX, rootX);
      const tipY = finiteOr(bone.tipY, rootY);
      const boneLength = Math.hypot(tipX - rootX, tipY - rootY);
      const radius = Math.min(600, Math.max(32, boneLength * safeSpread));
      const distance = distanceToSegment(
        point.x, point.y, rootX, rootY, tipX, tipY);
      const score = distance < radius
        ? (1 - (distance / radius) ** 2) ** 2
        : 0;
      if (score > 0) {
        scores.push([bone.id, score]);
        scoreSum += score;
      }
    }
    if (!scores.length) return reserved;

    const denominator = Math.max(1, scoreSum);
    const candidateEntries = scores
      .map(([boneId, score]) => [boneId, score / denominator * capacity])
      .filter(([, value]) => value >= MIN_WEIGHT)
      .sort(compareWeightEntries)
      .slice(0, slots);

    if (!candidateEntries.length) return reserved;

    // 確保分は丸め済みなのでそのまま、候補分だけ丸めて合流する。
    // 丸めで合計が1を超えたら候補分から引く（確保分は削らない）。
    const roundedCandidates = candidateEntries
      .map(([boneId, value]) => [boneId, Math.round(value * 1000)])
      .filter(([, value]) => value >= MIN_WEIGHT * 1000);
    if (!roundedCandidates.length) return reserved;

    const reservedThousandths = reservedEntries
      .reduce((total, [, value]) => total + Math.round(value * 1000), 0);
    let candidateTotal = roundedCandidates
      .reduce((total, [, value]) => total + value, 0);
    while (reservedThousandths + candidateTotal > 1000 &&
           roundedCandidates.length) {
      let target = 0;
      for (let i = 1; i < roundedCandidates.length; i += 1) {
        if (roundedCandidates[i][1] > roundedCandidates[target][1]) {
          target = i;
        }
      }
      roundedCandidates[target][1] -= 1;
      candidateTotal -= 1;
      if (roundedCandidates[target][1] < MIN_WEIGHT * 1000) {
        candidateTotal -= roundedCandidates[target][1];
        roundedCandidates.splice(target, 1);
      }
    }

    const merged = [
      ...reservedEntries,
      ...roundedCandidates.map(([boneId, value]) => [boneId, value / 1000])
    ].sort(compareWeightEntries);
    return entriesToWeights(merged);
  });
}

// computeAutoBoneWeights の結果を頂点へ反映する。
// undefined の頂点は boneWeights を削除する。boneWeightsManual は触らない。
// 戻り値は変更した頂点数。
export function applyAutoBoneWeights(mesh, weightsArray) {
  const vertices = vertexList(mesh);
  if (!Array.isArray(weightsArray)) return 0;
  let changed = 0;
  const count = Math.min(vertices.length, weightsArray.length);
  for (let i = 0; i < count; i += 1) {
    const vertex = vertices[i];
    if (!vertex || typeof vertex !== "object") continue;
    const after = normalizeBoneWeights(weightsArray[i]);
    if (after === undefined) {
      if ("boneWeights" in vertex) {
        delete vertex.boneWeights;
        changed += 1;
      }
    } else if (!weightsEqual(vertex.boneWeights, after)) {
      vertex.boneWeights = after;
      changed += 1;
    }
  }
  return changed;
}

// メッシュに有効なウェイトを持つ頂点があるか。
export function hasBoneWeights(mesh) {
  return vertexList(mesh).some(vertex =>
    vertex && typeof vertex === "object" &&
    normalizeBoneWeights(vertex.boneWeights) !== undefined);
}

function poseOf(poses, boneId) {
  if (!poses) return null;
  if (typeof poses.get === "function") return poses.get(boneId) || null;
  return poses[boneId] || null;
}

// スキニング（LBS）した新しい頂点配列を返す。元頂点は書き換えない。
// 次の場合は null（呼び出し側は元の頂点をそのまま使う＝完全一致で無変形）:
// - 骨が無い / ウェイトが無い / part.locked / mesh.locked
// - 影響骨（ウェイトが参照する実在の骨）が全て恒等
//   （pose root = レスト root かつ worldRotation = 0）
// - part の scale がほぼ0で逆変換できない
// 非表示骨も有効。存在しない骨のウェイトは恒等として扱う。
// ロック頂点は元の x/y のまま。手動変形差分 (x - originalX) は加算して残す。
export function skinMeshVertices({ part, width, height, mesh, bones, poses } = {}) {
  const vertices = vertexList(mesh);
  if (!vertices.length) return null;
  if (part && part.locked) return null;
  if (mesh && mesh.locked) return null;

  const byId = boneMap(bones);
  if (!byId.size) return null;

  const geom = partGeometry(part, width, height);
  if (Math.abs(geom.scaleX) < SCALE_EPSILON ||
      Math.abs(geom.scaleY) < SCALE_EPSILON) {
    return null;
  }

  // 頂点ごとの正規化済みウェイトと、影響骨の恒等判定。
  const normalizedList = vertices.map(vertex =>
    vertex && typeof vertex === "object"
      ? normalizeBoneWeights(vertex.boneWeights)
      : undefined);
  if (!normalizedList.some(weights => weights !== undefined)) return null;

  const influencingIds = new Set();
  for (const weights of normalizedList) {
    if (!weights) continue;
    for (const boneId of Object.keys(weights)) {
      if (byId.has(boneId)) influencingIds.add(boneId);
    }
  }
  const allIdentity = [...influencingIds].every(boneId => {
    const bone = byId.get(boneId);
    const pose = poseOf(poses, boneId);
    if (!pose) return true;
    return pose.rootX === finiteOr(bone.x, 0) &&
      pose.rootY === finiteOr(bone.y, 0) &&
      finiteOr(pose.worldRotation, 0) === 0;
  });
  if (allIdentity) return null;

  // 骨ごとの変換 T_i(p) = poseRoot + R(worldRotation) * (p - restRoot)
  const transforms = new Map();
  for (const boneId of influencingIds) {
    const bone = byId.get(boneId);
    const pose = poseOf(poses, boneId);
    if (!pose) continue;
    const rad = finiteOr(pose.worldRotation, 0) * Math.PI / 180;
    transforms.set(boneId, {
      restRootX: finiteOr(bone.x, 0),
      restRootY: finiteOr(bone.y, 0),
      poseRootX: finiteOr(pose.rootX, finiteOr(bone.x, 0)),
      poseRootY: finiteOr(pose.rootY, finiteOr(bone.y, 0)),
      cos: Math.cos(rad),
      sin: Math.sin(rad)
    });
  }

  return vertices.map((vertex, index) => {
    if (!vertex || typeof vertex !== "object") return vertex;
    const weights = normalizedList[index];
    if (!weights || vertex.locked) return { ...vertex };

    const originalX = Number.isFinite(vertex.originalX)
      ? vertex.originalX : finiteOr(vertex.x, 0);
    const originalY = Number.isFinite(vertex.originalY)
      ? vertex.originalY : finiteOr(vertex.y, 0);
    const rest = partLocalToCanvas(part, width, height, originalX, originalY);

    let weightSum = 0;
    let blendedX = 0;
    let blendedY = 0;
    for (const [boneId, weight] of Object.entries(weights)) {
      weightSum += weight;
      const transform = transforms.get(boneId);
      if (!transform) {
        // 存在しない骨・ポーズの無い骨は恒等。
        blendedX += weight * rest.x;
        blendedY += weight * rest.y;
        continue;
      }
      const dx = rest.x - transform.restRootX;
      const dy = rest.y - transform.restRootY;
      blendedX += weight * (transform.poseRootX +
        dx * transform.cos - dy * transform.sin);
      blendedY += weight * (transform.poseRootY +
        dx * transform.sin + dy * transform.cos);
    }
    // 残り質量は恒等変換。
    const restWeight = Math.max(0, 1 - weightSum);
    blendedX += restWeight * rest.x;
    blendedY += restWeight * rest.y;

    const local = canvasToPartLocal(part, width, height, blendedX, blendedY);
    if (!local) return { ...vertex };
    return {
      ...vertex,
      x: local.x + (finiteOr(vertex.x, originalX) - originalX),
      y: local.y + (finiteOr(vertex.y, originalY) - originalY)
    };
  });
}

// ワープ変形済みの baseVertices にスキニング変位
// （skin結果 - 元頂点）を加算した新しい配列を返す。
// スキニングが null（無変形）なら null。
export function skinDisplacementVertices({
  part, width, height, mesh, bones, poses, baseVertices
} = {}) {
  if (!Array.isArray(baseVertices)) return null;
  const skinned = skinMeshVertices({ part, width, height, mesh, bones, poses });
  if (!skinned) return null;

  const vertices = vertexList(mesh);
  return baseVertices.map((base, index) => {
    if (!base || typeof base !== "object") return base;
    const skinVertex = skinned[index];
    const sourceVertex = vertices[index];
    if (!skinVertex || !sourceVertex) return { ...base };
    return {
      ...base,
      x: finiteOr(base.x, 0) +
        (finiteOr(skinVertex.x, 0) - finiteOr(sourceVertex.x, 0)),
      y: finiteOr(base.y, 0) +
        (finiteOr(skinVertex.y, 0) - finiteOr(sourceVertex.y, 0))
    };
  });
}
