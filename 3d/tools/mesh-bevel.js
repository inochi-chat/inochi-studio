
import * as THREE from "three";

// -------------------------
// Face information
// -------------------------

function getFaceInformation(triangles) {
  return triangles.map((triangle, index) => {
    const [a, b, c] = triangle;

    const normal = new THREE.Vector3()
      .subVectors(b, a)
      .cross(new THREE.Vector3().subVectors(c, a));

    if (normal.lengthSq() > 1e-12) {
      normal.normalize();
    }

    return {
      id: index,
      vertices: triangle,
      normal,
      center: a.clone()
        .add(b)
        .add(c)
        .multiplyScalar(1 / 3)
    };
  });
}

// -------------------------
// Bevel edge validation
// -------------------------

function isBevelableEdge(
  edge,
  faces,
  normalThreshold = 0.9999
) {
  if (!edge || edge.faces.length !== 2) {
    return false;
  }

  const faceA = faces[edge.faces[0]];
  const faceB = faces[edge.faces[1]];

  if (!faceA || !faceB) {
    return false;
  }

  if (
    faceA.normal.lengthSq() < 1e-12 ||
    faceB.normal.lengthSq() < 1e-12
  ) {
    return false;
  }

  // 同一平面上の三角形分割線は除外
  if (faceA.normal.dot(faceB.normal) >= normalThreshold) {
    return false;
  }

  return true;
}

// -------------------------
// Face inward direction
// -------------------------

function getFaceInwardDirection(
  edgeDirection,
  edgeMidpoint,
  face
) {
  const direction = face.center.clone()
    .sub(edgeMidpoint);

  // 辺と平行な成分を除去
  direction.addScaledVector(
    edgeDirection,
    -direction.dot(edgeDirection)
  );

  // 面の法線方向の成分を除去
  direction.addScaledVector(
    face.normal,
    -direction.dot(face.normal)
  );

  if (direction.lengthSq() < 1e-12) {
    return null;
  }

  return direction.normalize();
}

// -------------------------
// Bevel edge calculation
// -------------------------

function calculateBevelEdge(
  edge,
  topology,
  faces,
  amount
) {
  if (!isBevelableEdge(edge, faces)) {
    return null;
  }

  const vertexA = topology.getVertex(edge.vertices[0]);
  const vertexB = topology.getVertex(edge.vertices[1]);

  if (!vertexA || !vertexB) {
    return null;
  }

  const start = new THREE.Vector3(
    vertexA.position.x,
    vertexA.position.y,
    vertexA.position.z
  );

  const end = new THREE.Vector3(
    vertexB.position.x,
    vertexB.position.y,
    vertexB.position.z
  );

  const edgeDirection = end.clone().sub(start);

  if (edgeDirection.lengthSq() < 1e-12) {
    return null;
  }

  edgeDirection.normalize();

  const midpoint = start.clone()
    .add(end)
    .multiplyScalar(0.5);

  const faceA = faces[edge.faces[0]];
  const faceB = faces[edge.faces[1]];

  // それぞれの面の内側へ向かう方向
  const inwardA = getFaceInwardDirection(
    edgeDirection,
    midpoint,
    faceA
  );

  const inwardB = getFaceInwardDirection(
    edgeDirection,
    midpoint,
    faceB
  );

  if (!inwardA || !inwardB) {
    return null;
  }

  // 元の辺から面の内側へ移動した切断位置
  const bevelStartA = start.clone()
    .addScaledVector(inwardA, amount);

  const bevelEndA = end.clone()
    .addScaledVector(inwardA, amount);

  const bevelStartB = start.clone()
    .addScaledVector(inwardB, amount);

  const bevelEndB = end.clone()
    .addScaledVector(inwardB, amount);

  return {
    edgeId: edge.id,
    vertices: edge.vertices.slice(),
    adjacentFaces: edge.faces.slice(),

    start,
    end,
    edgeDirection,

    inwardA,
    inwardB,

    bevelStartA,
    bevelEndA,
    bevelStartB,
    bevelEndB
  };
}

// -------------------------
// Public calculation API
// -------------------------

export function calculateBevelEdges(
  triangles,
  topology,
  selectedEdgeIds,
  amount = 0.1
) {
  if (!Array.isArray(triangles)) {
    throw new Error("三角形データが必要です。");
  }

  if (
    !topology?.edges ||
    typeof topology.getVertex !== "function"
  ) {
    throw new Error("メッシュトポロジーが必要です。");
  }

  if (!Array.isArray(selectedEdgeIds)) {
    throw new Error("ベベル対象の辺が必要です。");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(
      "ベベル幅は0より大きい数値にしてください。"
    );
  }

  const faces = getFaceInformation(triangles);
  const selectedIds = new Set(selectedEdgeIds);
  const results = [];

  for (const edge of topology.edges) {
    if (!selectedIds.has(edge.id)) continue;

    const result = calculateBevelEdge(
      edge,
      topology,
      faces,
      amount
    );

    if (result) {
      results.push(result);
    }
  }

  return results;
}

// -------------------------
// Geometry creation
// -------------------------

export function createBevelStrip(
  startA,
  endA,
  startB,
  endB
) {
  const positions = [
    startA, endA, endB,
    startA, endB, startB
  ];

  const values = [];

  for (const position of positions) {
    values.push(
      position.x,
      position.y,
      position.z
    );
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
