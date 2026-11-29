import * as THREE from "three";

// -------------------------
// Vector helpers
// -------------------------

function getVertexKey(position, precision = 5) {
  return [
    position.x.toFixed(precision),
    position.y.toFixed(precision),
    position.z.toFixed(precision)
  ].join(",");
}

function getEdgeKey(a, b) {
  const keyA = getVertexKey(a);
  const keyB = getVertexKey(b);

  return keyA < keyB
    ? `${keyA}|${keyB}`
    : `${keyB}|${keyA}`;
}

function getTriangleNormal(a, b, c) {
  return new THREE.Vector3()
    .subVectors(b, a)
    .cross(new THREE.Vector3().subVectors(c, a))
    .normalize();
}

// -------------------------
// Face information
// -------------------------

function getFaceInformation(triangles) {
  return triangles.map((triangle, index) => {
    const [a, b, c] = triangle;

    return {
      id: index,
      vertices: triangle,
      normal: getTriangleNormal(a, b, c),
      center: a.clone()
        .add(b)
        .add(c)
        .multiplyScalar(1 / 3)
    };
  });
}

// -------------------------
// Edge information
// -------------------------

function getEdgeInformation(faces) {
  const edges = new Map();

  for (const face of faces) {
    const vertices = face.vertices;

    for (let i = 0; i < 3; i++) {
      const a = vertices[i];
      const b = vertices[(i + 1) % 3];
      const key = getEdgeKey(a, b);

      if (!edges.has(key)) {
        edges.set(key, {
          key,
          vertices: [a.clone(), b.clone()],
          faces: []
        });
      }

      edges.get(key).faces.push(face.id);
    }
  }

  return [...edges.values()];
}

// -------------------------
// Bevel edge validation
// -------------------------

function isBevelableEdge(edge, faces, normalThreshold = 0.9999) {
  if (edge.faces.length !== 2) {
    return false;
  }

  const faceA = faces[edge.faces[0]];
  const faceB = faces[edge.faces[1]];

  if (!faceA || !faceB) {
    return false;
  }

  const normalDot = faceA.normal.dot(faceB.normal);

  // Ignore triangulation diagonals on flat surfaces.
  if (normalDot >= normalThreshold) {
    return false;
  }

  return true;
}

// -------------------------
// Bevel edge calculation
// -------------------------

function calculateBevelEdge(edge, faces, amount) {
  if (!isBevelableEdge(edge, faces)) {
    return null;
  }

  const [start, end] = edge.vertices;

  const direction = end.clone()
    .sub(start)
    .normalize();

  const faceA = faces[edge.faces[0]];
  const faceB = faces[edge.faces[1]];

  const normalA = faceA.normal.clone();
  const normalB = faceB.normal.clone();

  const midpoint = start.clone()
    .add(end)
    .multiplyScalar(0.5);

  const offsetA = normalA.clone()
    .multiplyScalar(amount);

  const offsetB = normalB.clone()
    .multiplyScalar(amount);

  return {
    edge: edge.key,
    start,
    end,
    direction,
    midpoint,
    normalA,
    normalB,
    offsetA,
    offsetB,
    bevelStartA: start.clone().add(offsetA),
    bevelEndA: end.clone().add(offsetA),
    bevelStartB: start.clone().add(offsetB),
    bevelEndB: end.clone().add(offsetB)
  };
}

// -------------------------
// Public API
// -------------------------

export function calculateBevelEdges(
  triangles,
  selectedEdgeKeys,
  amount = 0.1
) {
  if (!Array.isArray(triangles)) {
    throw new Error("三角形データが必要です。");
  }

  if (!Array.isArray(selectedEdgeKeys)) {
    throw new Error("ベベル対象の辺が必要です。");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("ベベル幅は0より大きい数値にしてください。");
  }

  const faces = getFaceInformation(triangles);
  const edges = getEdgeInformation(faces);

  const selectedKeys = new Set(selectedEdgeKeys);
  const results = [];

  for (const edge of edges) {
    if (!selectedKeys.has(edge.key)) continue;

    const result = calculateBevelEdge(
      edge,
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
