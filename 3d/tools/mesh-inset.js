
import * as THREE from "three";

/**
 * 選択された三角形群から外周の辺を取り出す
 *
 * 隣接する2つの選択三角形に共有されている辺は
 * 内部の辺として除外する。
 */
export function getSelectedFaceBoundary(topology, selectedFaceIds) {
  if (!topology || !Array.isArray(selectedFaceIds)) {
    return [];
  }

  const selected = new Set(selectedFaceIds);
  const edgeCounts = new Map();

  for (const faceId of selected) {
    const face = topology.getFace(faceId);

    if (!face) continue;

    for (const edgeId of face.edges) {
      edgeCounts.set(
        edgeId,
        (edgeCounts.get(edgeId) || 0) + 1
      );
    }
  }

  const boundary = [];

  for (const [edgeId, count] of edgeCounts) {
    // 選択範囲の外周だけを残す
    if (count !== 1) continue;

    const edge = topology.getEdge(edgeId);

    if (!edge) continue;

    boundary.push({
      edgeId,
      vertices: [...edge.vertices]
    });
  }

  return boundary;
}

/**
 * 外周の辺をつないで頂点ループを作る
 */
export function buildBoundaryLoops(boundaryEdges) {
  if (!Array.isArray(boundaryEdges) || boundaryEdges.length === 0) {
    return [];
  }

  const adjacency = new Map();

  for (const edge of boundaryEdges) {
    const [a, b] = edge.vertices;

    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);

    adjacency.get(a).push(b);
    adjacency.get(b).push(a);
  }

  const unused = new Set(
    boundaryEdges.map(edge => {
      const [a, b] = edge.vertices;
      return `${Math.min(a, b)}:${Math.max(a, b)}`;
    })
  );

  const loops = [];

  while (unused.size > 0) {
    const firstKey = unused.values().next().value;
    const [startA, startB] = firstKey.split(":").map(Number);

    const loop = [startA];
    let previous = startA;
    let current = startB;

    unused.delete(firstKey);

    let guard = boundaryEdges.length + 1;

    while (guard-- > 0) {
      if (current === loop[0]) break;

      loop.push(current);

      const neighbors = adjacency.get(current) || [];

      const next = neighbors.find(id => {
        if (id === previous) return false;

        const key = `${Math.min(current, id)}:${Math.max(current, id)}`;
        return unused.has(key);
      });

      if (next === undefined) break;

      const key = `${Math.min(current, next)}:${Math.max(current, next)}`;

      unused.delete(key);

      previous = current;
      current = next;
    }

    if (current === loop[0] && loop.length >= 3) {
      loops.push(loop);
    }
  }

  return loops;
}

/**
 * トポロジーの頂点IDから座標を取得する
 */
export function getBoundaryPositions(topology, loop) {
  return loop
    .map(id => topology.getVertex(id))
    .filter(Boolean)
    .map(vertex => new THREE.Vector3(
      vertex.position.x,
      vertex.position.y,
      vertex.position.z
    ));
}


/**
 * 頂点ループを内側へ縮めた位置を計算する
 *
 * amount: 縮める距離
 * 戻り値: 内側の頂点座標配列
 */
export function calculateInsetLoop(positions, amount = 0.1) {
  if (
    !Array.isArray(positions) ||
    positions.length < 3 ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return [];
  }

  const center = new THREE.Vector3();

  for (const point of positions) {
    center.add(point);
  }

  center.divideScalar(positions.length);

  return positions.map(point => {
    const direction = center.clone().sub(point);
    const distance = direction.length();

    if (distance < 0.000001) {
      return point.clone();
    }

    const moveDistance = Math.min(amount, distance * 0.8);

    return point.clone().add(
      direction.normalize().multiplyScalar(moveDistance)
    );
  });
}
