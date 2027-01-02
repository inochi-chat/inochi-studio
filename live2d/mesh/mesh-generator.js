
import { createMesh } from "./mesh-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=11700";

export function generateMesh(state, partId, options = {}) {
  const part = state.parts.find(
    item => item.id === partId
  );

  if (!part || !part.image) {
    throw new Error("メッシュを生成するパーツがありません");
  }

  const columns = Math.max(
    1,
    Math.min(50, Math.floor(options.columns ?? 4))
  );

  const rows = Math.max(
    1,
    Math.min(50, Math.floor(options.rows ?? 4))
  );

  const width = part.width || part.image.naturalWidth;
  const height = part.height || part.image.naturalHeight;

  if (!width || !height) {
    throw new Error("パーツの画像サイズが正しくありません");
  }

  // メッシュ作成前に履歴を保存
  // （一括生成時は呼び出し側でまとめて記録する）
  if (options.skipHistory !== true) recordHistory(state);

  // createMesh側では履歴を記録しない
  const mesh = createMesh(state, {
    name: `${part.name} メッシュ`,
    partId,
    skipHistory: true
  });

  mesh.vertices = generateVertices(
    width,
    height,
    columns,
    rows
  );

  mesh.triangles = generateTriangles(
    columns,
    rows
  );

  // 完成したメッシュを履歴に保存
  if (options.skipHistory !== true) recordHistory(state);

  state.requestRender?.();

  return mesh;
}

export function generateVertices(
  width,
  height,
  columns,
  rows
) {
  const vertices = [];

  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const positionX = (width / columns) * x;
      const positionY = (height / rows) * y;

      vertices.push({
        id: `vertex_${vertices.length + 1}`,
        x: positionX,
        y: positionY,
        originalX: positionX,
        originalY: positionY,
        u: positionX / width,
        v: positionY / height,
        locked: false
      });
    }
  }

  return vertices;
}

export function generateTriangles(columns, rows) {
  const triangles = [];

  const vertexIndex = (x, y) => {
    return y * (columns + 1) + x;
  };

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const topLeft = vertexIndex(x, y);
      const topRight = vertexIndex(x + 1, y);
      const bottomLeft = vertexIndex(x, y + 1);
      const bottomRight = vertexIndex(x + 1, y + 1);

      triangles.push({
        id: `triangle_${triangles.length + 1}`,
        vertices: [topLeft, bottomLeft, topRight]
      });

      triangles.push({
        id: `triangle_${triangles.length + 1}`,
        vertices: [topRight, bottomLeft, bottomRight]
      });
    }
  }

  return triangles;
}

// ===== 段階0b: 再生成時の引き継ぎ =====
// 対応付けの鍵は頂点id/indexではなく u/v。
// 新頂点の (u,v) が入る旧三角形の3頂点から重心座標で混合する。
// 覆えない場合は最近傍（u/v距離しきい値以内）だけコピーし、
// 超えたら引き継がない（誤って別頂点へ割り当てない）。

const INHERIT_NEAREST_LIMIT = 0.2;

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function vertexUV(vertex) {
  if (!vertex) return null;
  if (Number.isFinite(vertex.u) && Number.isFinite(vertex.v)) {
    return { u: vertex.u, v: vertex.v };
  }
  return null;
}

function sampleOldMesh(oldVertices, oldTriangles, u, v) {
  for (const triangle of oldTriangles || []) {
    const indices = triangle?.vertices;
    if (!Array.isArray(indices) || indices.length !== 3) continue;
    const points = indices.map(index => vertexUV(oldVertices[index]));
    if (points.some(point => !point)) continue;
    const [a, b, c] = points;
    const denominator =
      (b.v - c.v) * (a.u - c.u) + (c.u - b.u) * (a.v - c.v);
    if (Math.abs(denominator) < 1e-12) continue;
    const wa =
      ((b.v - c.v) * (u - c.u) + (c.u - b.u) * (v - c.v)) / denominator;
    const wb =
      ((c.v - a.v) * (u - c.u) + (a.u - c.u) * (v - c.v)) / denominator;
    const wc = 1 - wa - wb;
    const eps = -1e-9;
    if (wa >= eps && wb >= eps && wc >= eps) {
      return indices.map((index, i) => ({
        vertex: oldVertices[index],
        weight: Math.max(0, [wa, wb, wc][i])
      }));
    }
  }

  let nearest = null;
  let nearestDistance = Infinity;
  for (const vertex of oldVertices) {
    const uv = vertexUV(vertex);
    if (!uv) continue;
    const distance = Math.hypot(uv.u - u, uv.v - v);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = vertex;
    }
  }
  if (nearest && nearestDistance <= INHERIT_NEAREST_LIMIT) {
    return [{ vertex: nearest, weight: 1 }];
  }
  return null;
}

function blendWeights(samples) {
  const totals = {};
  let manual = false;
  for (const { vertex, weight } of samples) {
    if (weight <= 0) continue;
    const weights = vertex.boneWeights;
    if (weights && typeof weights === "object") {
      for (const [boneId, value] of Object.entries(weights)) {
        if (!Number.isFinite(value) || value <= 0) continue;
        totals[boneId] = (totals[boneId] || 0) + value * weight;
      }
      if (vertex.boneWeightsManual) manual = true;
    }
  }
  let entries = Object.entries(totals)
    .filter(([, value]) => value >= 0.01)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const sum = entries.reduce((total, [, value]) => total + value, 0);
  if (sum > 1) {
    entries = entries.map(([boneId, value]) => [boneId, value / sum]);
  }
  if (!entries.length) return null;
  const boneWeights = {};
  for (const [boneId, value] of entries) {
    boneWeights[boneId] = Math.round(value * 1000) / 1000;
  }
  return { boneWeights, manual };
}

function inheritVertexData(samples) {
  let dx = 0;
  let dy = 0;
  let lockedScore = 0;
  for (const { vertex, weight } of samples) {
    dx += (finiteOr(vertex.x, vertex.originalX || 0) -
      finiteOr(vertex.originalX, vertex.x || 0)) * weight;
    dy += (finiteOr(vertex.y, vertex.originalY || 0) -
      finiteOr(vertex.originalY, vertex.y || 0)) * weight;
    if (vertex.locked) lockedScore += weight;
  }
  return {
    dx,
    dy,
    locked: lockedScore >= 0.5,
    weights: blendWeights(samples)
  };
}

function resampleBindingBases(state, mesh, oldVertices, oldTriangles, newVertices) {
  const updates = [];
  for (const binding of state.bindings || []) {
    if (!binding || binding.targetType !== "mesh" ||
        binding.targetId !== mesh.id ||
        !Array.isArray(binding.meshBaseVertices)) continue;
    // 旧基準座標を旧頂点の u/v に結び付ける（id優先、無ければindex）
    const baseByVertex = new Map();
    binding.meshBaseVertices.forEach((entry, entryIndex) => {
      if (!entry) return;
      let vertexIndex = oldVertices.findIndex(
        vertex => entry.id != null && vertex?.id === entry.id);
      if (vertexIndex < 0 && Number.isInteger(entry.index)) {
        vertexIndex = entry.index;
      }
      if (vertexIndex >= 0 && oldVertices[vertexIndex] &&
          Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
        baseByVertex.set(vertexIndex, entry);
      }
    });
    if (!baseByVertex.size) continue;

    const baseVertices = oldVertices.map((vertex, index) => {
      const entry = baseByVertex.get(index);
      return entry
        ? { ...vertex, x: entry.x, y: entry.y }
        : null;
    });
    const usableTriangles = (oldTriangles || []).filter(triangle =>
      Array.isArray(triangle?.vertices) &&
      triangle.vertices.every(index => baseVertices[index]));

    const nextBase = newVertices.map((vertex, index) => {
      const samples = sampleOldMesh(
        baseVertices.filter(Boolean),
        usableTriangles.map(triangle => ({
          vertices: triangle.vertices.map(oldIndex =>
            baseVertices.slice(0, oldIndex).filter(Boolean).length)
        })),
        vertex.u, vertex.v);
      if (!samples) {
        return { id: vertex.id, index, x: vertex.x, y: vertex.y };
      }
      let x = 0;
      let y = 0;
      for (const sample of samples) {
        x += sample.vertex.x * sample.weight;
        y += sample.vertex.y * sample.weight;
      }
      return { id: vertex.id, index, x, y };
    });
    updates.push({ binding, nextBase });
  }
  return updates;
}

export function regenerateMesh(state, meshId, options = {}) {
  const mesh = state.meshes.find(
    item => item.id === meshId
  );

  if (!mesh) {
    throw new Error("メッシュが見つかりません");
  }

  const part = state.parts.find(
    item => item.id === mesh.partId
  );

  if (!part || !part.image) {
    throw new Error("元のパーツが見つかりません");
  }

  const columns = Math.max(
    1,
    Math.min(50, Math.floor(options.columns ?? 4))
  );

  const rows = Math.max(
    1,
    Math.min(50, Math.floor(options.rows ?? 4))
  );

  const width = part.width || part.image.naturalWidth;
  const height = part.height || part.image.naturalHeight;

  if (!width || !height) {
    throw new Error("パーツの画像サイズが正しくありません");
  }

  // 🔒メッシュ／🔒パーツは作り直さない（状態無変更で拒否）
  if (mesh.locked || part.locked) {
    throw new Error("🔒ロック中のためメッシュを作り直せません");
  }

  const oldVertices = Array.isArray(mesh.vertices) ? mesh.vertices : [];
  const oldTriangles = Array.isArray(mesh.triangles) ? mesh.triangles : [];
  const newVertices = generateVertices(width, height, columns, rows);
  const newTriangles = generateTriangles(columns, rows);

  // 同一分割数（u/vが完全一致）はそのまま引き継ぐ＝冪等
  const identical = oldVertices.length === newVertices.length &&
    newVertices.every((vertex, index) => {
      const uv = vertexUV(oldVertices[index]);
      return uv && Math.abs(uv.u - vertex.u) < 1e-9 &&
        Math.abs(uv.v - vertex.v) < 1e-9;
    });

  let inherited = 0;
  let notInherited = 0;
  newVertices.forEach((vertex, index) => {
    if (identical) {
      const old = oldVertices[index];
      vertex.x = vertex.originalX +
        (finiteOr(old.x, old.originalX || 0) -
          finiteOr(old.originalX, old.x || 0));
      vertex.y = vertex.originalY +
        (finiteOr(old.y, old.originalY || 0) -
          finiteOr(old.originalY, old.y || 0));
      vertex.locked = Boolean(old.locked);
      if (old.boneWeights && typeof old.boneWeights === "object" &&
          Object.keys(old.boneWeights).length) {
        vertex.boneWeights = { ...old.boneWeights };
        if (old.boneWeightsManual) vertex.boneWeightsManual = true;
      }
      inherited++;
      return;
    }
    const samples = oldVertices.length
      ? sampleOldMesh(oldVertices, oldTriangles, vertex.u, vertex.v)
      : null;
    if (!samples) {
      notInherited++;
      return;
    }
    const data = inheritVertexData(samples);
    vertex.x = vertex.originalX + data.dx;
    vertex.y = vertex.originalY + data.dy;
    vertex.locked = data.locked;
    if (data.weights) {
      vertex.boneWeights = data.weights.boneWeights;
      if (data.weights.manual) vertex.boneWeightsManual = true;
    }
    inherited++;
  });

  // 連動の基準座標も u/v で再サンプリング（id照合で跳ばない）
  const bindingUpdates = resampleBindingBases(
    state, mesh, oldVertices, oldTriangles, newVertices);

  // ここまで計算のみ。差し替えは原子的に行う
  if (options.skipHistory !== true) recordHistory(state);

  mesh.vertices = newVertices;
  mesh.triangles = newTriangles;
  for (const { binding, nextBase } of bindingUpdates) {
    binding.meshBaseVertices = nextBase;
  }

  if (options.skipHistory !== true) recordHistory(state);

  state.requestRender?.();

  Object.defineProperty(mesh, "regenerateResult", {
    value: { inherited, notInherited, identical },
    enumerable: false,
    configurable: true,
    writable: true
  });

  return mesh;
}
