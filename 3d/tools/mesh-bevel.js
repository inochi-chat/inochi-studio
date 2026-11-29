import * as THREE from "three";

// -------------------------
// Face information
// -------------------------

function getFaceInformation(triangles) {
  return triangles.map((triangle, index) => {
    const [a, b, c] = triangle;

    const normal = new THREE.Vector3()
      .subVectors(b, a)
      .cross(new THREE.Vector3().subVectors(c, a))
      .normalize();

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

  // 同じ平面上の三角形分割線は対象外
  if (faceA.normal.dot(faceB.normal) >= normalThreshold) {
    return false;
  }

  return true;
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

  const faceA = faces[edge.faces[0]];
  const faceB = faces[edge.faces[1]];

  const normalA = faceA.normal.clone();
  const normalB = faceB.normal.clone();

  return {
    edgeId: edge.id,
    vertices: edge.vertices.slice(),
    adjacentFaces: edge.faces.slice(),
    start,
    end,
    normalA,
    normalB,
    offsetA: normalA.clone().multiplyScalar(amount),
    offsetB: normalB.clone().multiplyScalar(amount),
    bevelStartA: start.clone().addScaledVector(normalA, amount),
    bevelEndA: end.clone().addScaledVector(normalA, amount),
    bevelStartB: start.clone().addScaledVector(normalB, amount),
    bevelEndB: end.clone().addScaledVector(normalB, amount)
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

  if (!topology?.edges || typeof topology.getVertex !== "function") {
    throw new Error("メッシュトポロジーが必要です。");
  }

  if (!Array.isArray(selectedEdgeIds)) {
    throw new Error("ベベル対象の辺が必要です。");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("ベベル幅は0より大きい数値にしてください。");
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
