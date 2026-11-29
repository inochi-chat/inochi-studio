
import * as THREE from "three";

// 選択面の外周辺を取得
export function getSelectedFaceBoundary(topology, selectedFaceIds) {
  if (!topology || !Array.isArray(selectedFaceIds)) return [];

  const selected = new Set(selectedFaceIds);
  const edgeCounts = new Map();

  for (const faceId of selected) {
    const face = topology.getFace(faceId);
    if (!face) continue;

    for (const edgeId of face.edges) {
      edgeCounts.set(edgeId, (edgeCounts.get(edgeId) || 0) + 1);
    }
  }

  const boundary = [];

  for (const [edgeId, count] of edgeCounts) {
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

// 外周辺から閉じた頂点ループを作る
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

  // Inset対象は、各頂点につながる外周辺が2本のループに限定
  for (const neighbors of adjacency.values()) {
    if (neighbors.length !== 2) return [];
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

    let closed = false;
    let guard = boundaryEdges.length + 1;

    while (guard-- > 0) {
      if (current === loop[0]) {
        closed = true;
        break;
      }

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

    if (closed && loop.length >= 3) {
      loops.push(loop);
    }
  }

  return loops;
}

// 頂点IDから3D座標を取得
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

// 2Dベクトルの外積
function cross2D(a, b) {
  return a.x * b.y - a.y * b.x;
}

// ポリゴンの符号付き面積
function getSignedArea(points) {
  let area = 0;

  for (let i = 0; i < points.length; i++) {
    const next = (i + 1) % points.length;

    area +=
      points[i].x * points[next].y -
      points[next].x * points[i].y;
  }

  return area * 0.5;
}

// 3D頂点を平面上の2D座標に変換
function projectTo2D(positions) {
  if (!Array.isArray(positions) || positions.length < 3) {
    return null;
  }

  const points = positions.map(point => {
    if (
      !point ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      !Number.isFinite(point.z)
    ) {
      return null;
    }

    return new THREE.Vector3(point.x, point.y, point.z);
  });

  if (points.some(point => !point)) return null;

  const origin = points[0].clone();

  // Newell法でポリゴン法線を計算
  const normal = new THREE.Vector3();

  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];

    normal.x += (current.y - next.y) * (current.z + next.z);
    normal.y += (current.z - next.z) * (current.x + next.x);
    normal.z += (current.x - next.x) * (current.y + next.y);
  }

  if (normal.lengthSq() < 1e-12) return null;

  normal.normalize();

  const firstEdge = points[1].clone().sub(origin);

  if (firstEdge.lengthSq() < 1e-12) return null;

  const u = firstEdge.normalize();
  const v = normal.clone().cross(u).normalize();

  if (v.lengthSq() < 1e-12) return null;

  const projected = points.map(point => {
    const relative = point.clone().sub(origin);

    return new THREE.Vector2(
      relative.dot(u),
      relative.dot(v)
    );
  });

  // 平面から大きく外れているポリゴンは対象外
  const scale = Math.max(
    1,
    ...points.map(point => point.distanceTo(origin))
  );

  const planarityTolerance = scale * 0.0001;

  for (const point of points) {
    const distance = Math.abs(
      point.clone().sub(origin).dot(normal)
    );

    if (distance > planarityTolerance) return null;
  }

  return {
    points,
    projected,
    origin,
    u,
    v,
    normal,
    scale
  };
}

// 各辺を内側へ平行移動し、隣り合う辺の交点を求める
export function calculateInsetLoop(positions, amount = 0.1) {
  if (
    !Array.isArray(positions) ||
    positions.length < 3 ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return [];
  }

  const plane = projectTo2D(positions);
  if (!plane) return [];

  const points = plane.projected;
  const count = points.length;

  const area = getSignedArea(points);

  if (Math.abs(area) < 1e-10) return [];

  // CCWなら+1、CWなら-1
  const orientation = area > 0 ? 1 : -1;

  const edges = [];

  for (let i = 0; i < count; i++) {
    const start = points[i];
    const end = points[(i + 1) % count];

    const direction = end.clone().sub(start);

    if (direction.lengthSq() < 1e-12) return [];

    direction.normalize();

    // ポリゴンの内側を向く法線
    const inward = new THREE.Vector2(
      -direction.y * orientation,
      direction.x * orientation
    );

    const shiftedStart = start.clone().addScaledVector(
      inward,
      amount
    );

    edges.push({
      start: shiftedStart,
      direction
    });
  }

  // 凸ポリゴン以外は現在のInset対象外
  let turnSign = 0;

  for (let i = 0; i < count; i++) {
    const previous = points[i];
    const current = points[(i + 1) % count];
    const next = points[(i + 2) % count];

    const a = current.clone().sub(previous);
    const b = next.clone().sub(current);

    const turn = cross2D(a, b);

    if (Math.abs(turn) < 1e-10) continue;

    const sign = Math.sign(turn);

    if (turnSign !== 0 && sign !== turnSign) {
      return [];
    }

    turnSign = sign;
  }

  if (turnSign === 0 || turnSign !== orientation) {
    return [];
  }

  const inner2D = [];

  for (let i = 0; i < count; i++) {
    const previousEdge = edges[(i - 1 + count) % count];
    const currentEdge = edges[i];

    const denominator = cross2D(
      previousEdge.direction,
      currentEdge.direction
    );

    if (Math.abs(denominator) < 1e-8) {
      return [];
    }

    const difference = currentEdge.start
      .clone()
      .sub(previousEdge.start);

    const t = cross2D(
      difference,
      currentEdge.direction
    ) / denominator;

    const intersection = previousEdge.start
      .clone()
      .addScaledVector(previousEdge.direction, t);

    if (
      !Number.isFinite(intersection.x) ||
      !Number.isFinite(intersection.y)
    ) {
      return [];
    }

    inner2D.push(intersection);
  }

  // 内側の頂点が、すべてのオフセット辺の内側にあるか確認
  const tolerance = plane.scale * 1e-6;

  for (const point of inner2D) {
    for (const edge of edges) {
      const relative = point.clone().sub(edge.start);

      const side = cross2D(
        edge.direction,
        relative
      ) * orientation;

      if (side < -tolerance) {
        return [];
      }
    }
  }

  // 2D座標を元の3D平面へ戻す
  return inner2D.map(point => {
    return plane.origin.clone()
      .addScaledVector(plane.u, point.x)
      .addScaledVector(plane.v, point.y);
  });
}

/**
 * 内側の面と周囲の枠を作るGeometryを生成する。
 * 単一の凸な閉じた平面ポリゴンを対象とする。
 */
export function createInsetGeometry(positions, amount = 0.1) {
  if (!Array.isArray(positions) || positions.length < 3) {
    return null;
  }

  const inner = calculateInsetLoop(positions, amount);

  if (inner.length !== positions.length) {
    return null;
  }

  const triangles = [];

  // 内側の面
  for (let i = 1; i < inner.length - 1; i++) {
    triangles.push([
      inner[0].clone(),
      inner[i].clone(),
      inner[i + 1].clone()
    ]);
  }

  // 外周と内周の間に枠を作る
  for (let i = 0; i < positions.length; i++) {
    const next = (i + 1) % positions.length;

    const outerA = positions[i].clone();
    const outerB = positions[next].clone();
    const innerA = inner[i].clone();
    const innerB = inner[next].clone();

    triangles.push([
      outerA,
      outerB,
      innerB
    ]);

    triangles.push([
      outerA.clone(),
      innerB.clone(),
      innerA
    ]);
  }

  const values = [];

  for (const triangle of triangles) {
    for (const point of triangle) {
      values.push(point.x, point.y, point.z);
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(values, 3)
  );

  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}
