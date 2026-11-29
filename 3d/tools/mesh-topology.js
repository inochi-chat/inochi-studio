
export function createMeshTopology(mesh) {
  if (!mesh?.isMesh || !mesh.geometry?.attributes?.position) {
    throw new Error("有効なメッシュを指定してください。");
  }

  const geometry = mesh.geometry;
  const position = geometry.attributes.position;
  const index = geometry.index;

  const vertices = [];
  const edges = [];
  const faces = [];

  const vertexLookup = new Map();
  const edgeLookup = new Map();

  const vertexEdges = new Map();
  const vertexFaces = new Map();

  function vertexKey(x, y, z) {
    return `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
  }

  function getVertexId(sourceIndex) {
    const x = position.getX(sourceIndex);
    const y = position.getY(sourceIndex);
    const z = position.getZ(sourceIndex);

    const key = vertexKey(x, y, z);

    if (!vertexLookup.has(key)) {
      const id = vertices.length;

      vertexLookup.set(key, id);

      vertices.push({
        id,
        position: { x, y, z },
        sourceIndices: [sourceIndex]
      });

      vertexEdges.set(id, new Set());
      vertexFaces.set(id, new Set());
    } else {
      const vertex = vertices[vertexLookup.get(key)];

      if (!vertex.sourceIndices.includes(sourceIndex)) {
        vertex.sourceIndices.push(sourceIndex);
      }
    }

    return vertexLookup.get(key);
  }

  for (let i = 0; i < position.count; i++) {
    getVertexId(i);
  }

  function getEdgeId(a, b) {
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    const key = `${start}:${end}`;

    if (!edgeLookup.has(key)) {
      const id = edges.length;

      edgeLookup.set(key, id);

      edges.push({
        id,
        vertices: [start, end],
        faces: []
      });
    }

    return edgeLookup.get(key);
  }

  function calculateFaceData(vertexIds) {
    const a = vertices[vertexIds[0]].position;
    const b = vertices[vertexIds[1]].position;
    const c = vertices[vertexIds[2]].position;

    const ab = {
      x: b.x - a.x,
      y: b.y - a.y,
      z: b.z - a.z
    };

    const ac = {
      x: c.x - a.x,
      y: c.y - a.y,
      z: c.z - a.z
    };

    const normal = {
      x: ab.y * ac.z - ab.z * ac.y,
      y: ab.z * ac.x - ab.x * ac.z,
      z: ab.x * ac.y - ab.y * ac.x
    };

    const length = Math.hypot(
      normal.x,
      normal.y,
      normal.z
    );

    if (length > 0.000001) {
      normal.x /= length;
      normal.y /= length;
      normal.z /= length;
    }

    return {
      normal,
      center: {
        x: (a.x + b.x + c.x) / 3,
        y: (a.y + b.y + c.y) / 3,
        z: (a.z + b.z + c.z) / 3
      }
    };
  }

  const elementCount = index
    ? index.count
    : position.count;

  const triangleCount = Math.floor(elementCount / 3);

  for (let i = 0; i < triangleCount; i++) {
    const sourceIndices = index
      ? [
          index.getX(i * 3),
          index.getX(i * 3 + 1),
          index.getX(i * 3 + 2)
        ]
      : [
          i * 3,
          i * 3 + 1,
          i * 3 + 2
        ];

    const vertexIds = sourceIndices.map(getVertexId);
    const faceData = calculateFaceData(vertexIds);

    const face = {
      id: faces.length,
      triangleIndex: i,
      vertices: vertexIds,
      edges: [],
      normal: faceData.normal,
      center: faceData.center
    };

    const edgePairs = [
      [vertexIds[0], vertexIds[1]],
      [vertexIds[1], vertexIds[2]],
      [vertexIds[2], vertexIds[0]]
    ];

    for (const vertexId of vertexIds) {
      vertexFaces.get(vertexId).add(face.id);
    }

    for (const [a, b] of edgePairs) {
      const edgeId = getEdgeId(a, b);

      face.edges.push(edgeId);

      const edge = edges[edgeId];

      if (!edge.faces.includes(face.id)) {
        edge.faces.push(face.id);
      }

      vertexEdges.get(a).add(edgeId);
      vertexEdges.get(b).add(edgeId);
    }

    faces.push(face);
  }

  function getVertex(id) {
    return vertices[id] ?? null;
  }

  function getEdge(id) {
    return edges[id] ?? null;
  }

  function getFace(id) {
    return faces[id] ?? null;
  }

  function getConnectedEdges(vertexId) {
    return [...(vertexEdges.get(vertexId) ?? [])]
      .map(id => edges[id]);
  }

  function getConnectedFaces(vertexId) {
    return [...(vertexFaces.get(vertexId) ?? [])]
      .map(id => faces[id]);
  }

  function getAdjacentFaces(edgeId) {
    const edge = getEdge(edgeId);

    if (!edge) return [];

    return edge.faces.map(id => faces[id]);
  }

  /**
   * 隣接する同一平面上の三角形をまとめて取得する
   */
  function getCoplanarFaceRegion(
    seedFaceIds,
    options = {}
  ) {
    const normalThreshold = options.normalThreshold ?? 0.9999;
    const distanceTolerance = options.distanceTolerance ?? 0.0001;

    const result = new Set();
    const queue = [];

    for (const id of seedFaceIds ?? []) {
      if (!faces[id] || result.has(id)) continue;

      result.add(id);
      queue.push(id);
    }

    while (queue.length > 0) {
      const currentId = queue.shift();
      const currentFace = faces[currentId];

      if (!currentFace) continue;

      for (const edgeId of currentFace.edges) {
        const edge = edges[edgeId];

        if (!edge) continue;

        for (const adjacentId of edge.faces) {
          if (result.has(adjacentId)) continue;

          const adjacentFace = faces[adjacentId];

          if (!adjacentFace) continue;

          const a = currentFace.normal;
          const b = adjacentFace.normal;

          const normalDot =
            a.x * b.x +
            a.y * b.y +
            a.z * b.z;

          // 面の向きが一致している場合のみ接続する
          if (normalDot < normalThreshold) continue;

          const origin = currentFace.center;

          let isCoplanar = true;

          for (const vertexId of adjacentFace.vertices) {
            const point = vertices[vertexId].position;

            const distance = Math.abs(
              (point.x - origin.x) * a.x +
              (point.y - origin.y) * a.y +
              (point.z - origin.z) * a.z
            );

            if (distance > distanceTolerance) {
              isCoplanar = false;
              break;
            }
          }

          if (!isCoplanar) continue;

          result.add(adjacentId);
          queue.push(adjacentId);
        }
      }
    }

    return [...result];
  }

  return {
    vertices,
    edges,
    faces,
    getVertex,
    getEdge,
    getFace,
    getConnectedEdges,
    getConnectedFaces,
    getAdjacentFaces,
    getCoplanarFaceRegion
  };
}
