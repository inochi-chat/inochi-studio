
import * as THREE from "three";

import {
  getSelectedFaceBoundary,
  buildBoundaryLoops,
  getBoundaryPositions
} from "./mesh-inset.js?v=100";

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

function isBevelableEdge(edge, faces) {
  if (!edge || edge.faces.length !== 2) {
    return false;
  }

  const faceA = faces[edge.faces[0]];
  const faceB = faces[edge.faces[1]];

  if (!faceA || !faceB) return false;

  if (
    faceA.normal.lengthSq() < 1e-12 ||
    faceB.normal.lengthSq() < 1e-12
  ) {
    return false;
  }

  // 同じ平面上の三角形分割線は除外
  return faceA.normal.dot(faceB.normal) < 0.9999;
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

  direction.addScaledVector(
    edgeDirection,
    -direction.dot(edgeDirection)
  );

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
    throw new Error("ベベル幅は0より大きくしてください。");
  }

  const faces = getFaceInformation(triangles);
  const selectedIds = new Set(selectedEdgeIds);
  const results = [];

  for (const edge of topology.edges) {
    if (!selectedIds.has(edge.id)) continue;
    if (!isBevelableEdge(edge, faces)) continue;

    const vertexA = topology.getVertex(edge.vertices[0]);
    const vertexB = topology.getVertex(edge.vertices[1]);

    if (!vertexA || !vertexB) continue;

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

    if (edgeDirection.lengthSq() < 1e-12) continue;

    edgeDirection.normalize();

    const midpoint = start.clone()
      .add(end)
      .multiplyScalar(0.5);

    const faceA = faces[edge.faces[0]];
    const faceB = faces[edge.faces[1]];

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

    if (!inwardA || !inwardB) continue;

    results.push({
      edgeId: edge.id,
      vertices: edge.vertices.slice(),
      adjacentFaces: edge.faces.slice(),
      start,
      end,
      edgeDirection,
      midpoint,
      inwardA,
      inwardB,
      faceA,
      faceB,
      amount
    });
  }

  return results;
}

// -------------------------
// Boundary orientation
// -------------------------

function orientBoundaryLoop(positions, referenceNormal) {
  if (positions.length < 3) return null;

  const normal = new THREE.Vector3();

  for (let i = 0; i < positions.length; i++) {
    const current = positions[i];
    const next = positions[(i + 1) % positions.length];

    normal.x += (current.y - next.y) * (current.z + next.z);
    normal.y += (current.z - next.z) * (current.x + next.x);
    normal.z += (current.x - next.x) * (current.y + next.y);
  }

  if (normal.lengthSq() < 1e-12) return null;

  if (normal.dot(referenceNormal) < 0) {
    return [...positions].reverse();
  }

  return positions;
}

// -------------------------
// Clip a face by bevel plane
// -------------------------

function clipFaceRegion(
  positions,
  midpoint,
  inward,
  amount
) {
  if (positions.length < 3) return null;

  const tolerance = 1e-7;

  const distance = point =>
    point.clone()
      .sub(midpoint)
      .dot(inward) - amount;

  const clipped = [];
  const intersections = [];

  for (let i = 0; i < positions.length; i++) {
    const current = positions[i];
    const next = positions[(i + 1) % positions.length];

    const d1 = distance(current);
    const d2 = distance(next);

    const inside1 = d1 >= -tolerance;
    const inside2 = d2 >= -tolerance;

    if (inside1 && inside2) {
      clipped.push(next.clone());
      continue;
    }

    if (inside1 && !inside2) {
      const t = d1 / (d1 - d2);

      const intersection = current.clone()
        .lerp(next, t);

      clipped.push(intersection.clone());
      intersections.push(intersection);
      continue;
    }

    if (!inside1 && inside2) {
      const t = d1 / (d1 - d2);

      const intersection = current.clone()
        .lerp(next, t);

      clipped.push(intersection.clone());
      clipped.push(next.clone());
      intersections.push(intersection);
    }
  }

  // 今回は1本の辺を切るため、交点は2つ必要
  if (intersections.length !== 2 || clipped.length < 3) {
    return null;
  }

  // 隣接する重複頂点を除去
  const clean = [];

  for (const point of clipped) {
    if (
      clean.length === 0 ||
      clean[clean.length - 1].distanceTo(point) > tolerance
    ) {
      clean.push(point);
    }
  }

  if (
    clean.length > 2 &&
    clean[0].distanceTo(clean[clean.length - 1]) <= tolerance
  ) {
    clean.pop();
  }

  if (clean.length < 3) return null;

  return {
    polygon: clean,
    cutSegment: intersections
  };
}

// -------------------------
// Clip a face by multiple bevel planes
// -------------------------

function clipFaceRegionByPlanes(positions, planes) {
  if (!positions || positions.length < 3) return null;
  if (!Array.isArray(planes) || planes.length === 0) return null;

  const tolerance = 1e-7;
  let polygon = positions.map(point => point.clone());

  for (const plane of planes) {
    const clipped = [];

    const distance = point =>
      point.clone()
        .sub(plane.midpoint)
        .dot(plane.inward) - plane.amount;

    for (let i = 0; i < polygon.length; i++) {
      const current = polygon[i];
      const next = polygon[(i + 1) % polygon.length];

      const d1 = distance(current);
      const d2 = distance(next);

      const inside1 = d1 >= -tolerance;
      const inside2 = d2 >= -tolerance;

      if (inside1 && inside2) {
        clipped.push(next.clone());
      } else if (inside1 && !inside2) {
        const t = d1 / (d1 - d2);
        clipped.push(current.clone().lerp(next, t));
      } else if (!inside1 && inside2) {
        const t = d1 / (d1 - d2);
        clipped.push(current.clone().lerp(next, t));
        clipped.push(next.clone());
      }
    }

    polygon = clipped;

    if (polygon.length < 3) return null;
  }

  const cutSegments = [];

  for (const plane of planes) {
    const onPlane = polygon.filter(point => {
      const distance = point.clone()
        .sub(plane.midpoint)
        .dot(plane.inward) - plane.amount;

      return Math.abs(distance) <= tolerance * 10;
    });

    if (onPlane.length < 2) return null;

    let bestA = null;
    let bestB = null;
    let bestDistance = 0;

    for (let i = 0; i < onPlane.length; i++) {
      for (let j = i + 1; j < onPlane.length; j++) {
        const distance = onPlane[i].distanceToSquared(onPlane[j]);

        if (distance > bestDistance) {
          bestDistance = distance;
          bestA = onPlane[i];
          bestB = onPlane[j];
        }
      }
    }

    if (!bestA || bestDistance < tolerance * tolerance) {
      return null;
    }

    cutSegments.push({
      edgeId: plane.edgeId,
      points: [bestA.clone(), bestB.clone()]
    });
  }

  return {
    polygon,
    cutSegments
  };
}

// -------------------------
// Build a planar face region
// -------------------------

function createClippedRegion(
  topology,
  seedFaceId,
  referenceNormal,
  bevel
) {
  const region = topology.getCoplanarFaceRegion
    ? topology.getCoplanarFaceRegion([seedFaceId])
    : [seedFaceId];

  if (!region || region.length === 0) return null;

  const boundary = getSelectedFaceBoundary(
    topology,
    region
  );

  const loops = buildBoundaryLoops(boundary);

  // 穴のない単一ループのみ対応
  if (loops.length !== 1) return null;

  let positions = getBoundaryPositions(
    topology,
    loops[0]
  );

  if (positions.length !== loops[0].length) {
    return null;
  }

  positions = orientBoundaryLoop(
    positions,
    referenceNormal
  );

  if (!positions) return null;

  const clipped = clipFaceRegion(
    positions,
    bevel.midpoint,
    referenceNormal === bevel.faceA.normal
      ? bevel.inwardA
      : bevel.inwardB,
    bevel.amount
  );

  if (!clipped) return null;

  // 切断線の両端を辺の方向に沿って並べる
  clipped.cutSegment.sort((a, b) => {
    const ta = a.clone()
      .sub(bevel.start)
      .dot(bevel.edgeDirection);

    const tb = b.clone()
      .sub(bevel.start)
      .dot(bevel.edgeDirection);

    return ta - tb;
  });

  return {
    region: new Set(region),
    polygon: clipped.polygon,
    cutSegment: clipped.cutSegment
  };
}

// -------------------------
// Triangulate clipped polygon
// -------------------------

function triangulatePolygon(polygon) {
  if (!polygon || polygon.length < 3) return [];

  const triangles = [];

  for (let i = 1; i < polygon.length - 1; i++) {
    triangles.push([
      polygon[0].clone(),
      polygon[i].clone(),
      polygon[i + 1].clone()
    ]);
  }

  return triangles;
}

// -------------------------
// Create bevel strip
// -------------------------

function createBevelStripTriangles(
  segmentA,
  segmentB,
  inwardA,
  inwardB
) {
  if (
    segmentA.length !== 2 ||
    segmentB.length !== 2
  ) {
    return null;
  }

  const targetNormal = inwardA.clone()
    .add(inwardB)
    .negate();

  if (targetNormal.lengthSq() < 1e-12) {
    return null;
  }

  targetNormal.normalize();

  const triangles = [
    [
      segmentA[0].clone(),
      segmentA[1].clone(),
      segmentB[1].clone()
    ],
    [
      segmentA[0].clone(),
      segmentB[1].clone(),
      segmentB[0].clone()
    ]
  ];

  for (const triangle of triangles) {
    const normal = triangle[1].clone()
      .sub(triangle[0])
      .cross(
        triangle[2].clone().sub(triangle[0])
      );

    if (normal.dot(targetNormal) < 0) {
      [triangle[1], triangle[2]] = [
        triangle[2],
        triangle[1]
      ];
    }
  }

  return triangles;
}


// -------------------------
// Complete bevel geometry
// -------------------------

function getRegionKey(region) {
  return [...region]
    .sort((a, b) => a - b)
    .join(",");
}

// 同じ平面領域にある複数のベベル平面で面を切り取る
function createClippedRegionForPlanes(topology, group) {
  const region = topology.getCoplanarFaceRegion
    ? topology.getCoplanarFaceRegion([group.seedFaceId])
    : [group.seedFaceId];

  if (!region || region.length === 0) return null;

  const boundary = getSelectedFaceBoundary(
    topology,
    region
  );

  const loops = buildBoundaryLoops(boundary);

  // 穴のない単一ループのみ対応
  if (loops.length !== 1) return null;

  let positions = getBoundaryPositions(
    topology,
    loops[0]
  );

  if (positions.length !== loops[0].length) {
    return null;
  }

  positions = orientBoundaryLoop(
    positions,
    group.referenceNormal
  );

  if (!positions) return null;

  const planes = group.entries.map(entry => ({
    edgeId: entry.bevel.edgeId,
    midpoint: entry.bevel.midpoint,
    inward: entry.inward,
    amount: entry.bevel.amount,
    edgeDirection: entry.bevel.edgeDirection
  }));

  const clipped = clipFaceRegionByPlanes(
    positions,
    planes
  );

  if (!clipped) return null;

  // 隣接する重複頂点を除去
  const tolerance = 1e-7;
  const clean = [];

  for (const point of clipped.polygon) {
    if (
      clean.length === 0 ||
      clean[clean.length - 1].distanceTo(point) > tolerance
    ) {
      clean.push(point.clone());
    }
  }

  if (
    clean.length > 2 &&
    clean[0].distanceTo(clean[clean.length - 1]) <= tolerance
  ) {
    clean.pop();
  }

  if (clean.length < 3) return null;

  const cutSegments = new Map();

  for (const segment of clipped.cutSegments) {
    const entry = group.entries.find(
      item => item.bevel.edgeId === segment.edgeId
    );

    if (!entry || segment.points.length !== 2) {
      return null;
    }

    const points = segment.points.map(
      point => point.clone()
    );

    // 辺の方向に沿って交点を並べる
    points.sort((a, b) => {
      const ta = a.clone()
        .sub(entry.bevel.start)
        .dot(entry.bevel.edgeDirection);

      const tb = b.clone()
        .sub(entry.bevel.start)
        .dot(entry.bevel.edgeDirection);

      return ta - tb;
    });

    cutSegments.set(segment.edgeId, points);
  }

  return {
    region: new Set(region),
    polygon: clean,
    cutSegments
  };
}

// -------------------------
// Complete bevel geometry
// -------------------------

export function createBeveledTriangles(
  triangles,
  topology,
  selectedEdgeIds,
  amount = 0.1
) {
  const bevels = calculateBevelEdges(
    triangles,
    topology,
    selectedEdgeIds,
    amount
  );

  if (bevels.length === 0) return null;

  const groups = new Map();
  const bevelGroups = new Map();

  for (const bevel of bevels) {
    const sideGroups = [];

    const sides = [
      {
        faceId: bevel.adjacentFaces[0],
        normal: bevel.faceA.normal,
        inward: bevel.inwardA
      },
      {
        faceId: bevel.adjacentFaces[1],
        normal: bevel.faceB.normal,
        inward: bevel.inwardB
      }
    ];

    for (const side of sides) {
      const region = topology.getCoplanarFaceRegion
        ? topology.getCoplanarFaceRegion([side.faceId])
        : [side.faceId];

      if (!region || region.length === 0) {
        return null;
      }

      const key = getRegionKey(region);
      let group = groups.get(key);

      if (!group) {
        group = {
          key,
          seedFaceId: side.faceId,
          referenceNormal: side.normal.clone(),
          entries: []
        };

        groups.set(key, group);
      }

      if (group.referenceNormal.dot(side.normal) < 0.9999) {
        return null;
      }

      group.entries.push({
        bevel,
        inward: side.inward.clone()
      });

      sideGroups.push(key);
    }

    bevelGroups.set(bevel.edgeId, sideGroups);
  }

  const replacedFaces = new Set();
  const patches = new Map();

  for (const [key, group] of groups) {
    const patch = createClippedRegionForPlanes(
      topology,
      group
    );

    if (!patch) return null;

    for (const faceId of patch.region) {
      if (replacedFaces.has(faceId)) {
        return null;
      }
    }

    for (const faceId of patch.region) {
      replacedFaces.add(faceId);
    }

    patches.set(key, patch);
  }

  const result = [];
  const strips = [];
  const edgeData = [];

  for (const bevel of bevels) {
    const sideGroups = bevelGroups.get(bevel.edgeId);

    if (!sideGroups || sideGroups.length !== 2) {
      return null;
    }

    const patchA = patches.get(sideGroups[0]);
    const patchB = patches.get(sideGroups[1]);

    if (!patchA || !patchB) return null;

    const segmentA = patchA.cutSegments.get(bevel.edgeId);
    const segmentB = patchB.cutSegments.get(bevel.edgeId);

    if (!segmentA || !segmentB) return null;

    const strip = createBevelStripTriangles(
      segmentA,
      segmentB,
      bevel.inwardA,
      bevel.inwardB
    );

    if (!strip) return null;

    strips.push(...strip);

    edgeData.push({
      bevel,
      sideGroups,
      segmentA,
      segmentB
    });
  }

  // 3本のベベル辺が集まる頂点を集計
  const cornerGroups = new Map();

  for (const data of edgeData) {
    const {
      bevel,
      sideGroups,
      segmentA,
      segmentB
    } = data;

    for (let endpoint = 0; endpoint < 2; endpoint++) {
      const vertexId = bevel.vertices[endpoint];
      const vertex = topology.getVertex(vertexId);

      if (!vertex) continue;

      const position = new THREE.Vector3(
        vertex.position.x,
        vertex.position.y,
        vertex.position.z
      );

      const pointA = segmentA[0].distanceToSquared(position) <
        segmentA[1].distanceToSquared(position)
        ? segmentA[0]
        : segmentA[1];

      const pointB = segmentB[0].distanceToSquared(position) <
        segmentB[1].distanceToSquared(position)
        ? segmentB[0]
        : segmentB[1];

      let corner = cornerGroups.get(vertexId);

      if (!corner) {
        corner = {
          edges: new Set(),
          regions: new Map()
        };

        cornerGroups.set(vertexId, corner);
      }

      corner.edges.add(bevel.edgeId);

      const samples = [
        {
          key: sideGroups[0],
          point: pointA,
          normal: bevel.faceA.normal
        },
        {
          key: sideGroups[1],
          point: pointB,
          normal: bevel.faceB.normal
        }
      ];

      for (const sample of samples) {
        let region = corner.regions.get(sample.key);

        if (!region) {
          region = {
            points: [],
            normal: sample.normal.clone()
          };

          corner.regions.set(sample.key, region);
        }

        region.points.push(sample.point.clone());
      }
    }
  }

  // 3つの面領域を結ぶコーナー三角形を作成
  const cornerTriangles = [];

  for (const corner of cornerGroups.values()) {
    if (
      corner.edges.size !== 3 ||
      corner.regions.size !== 3
    ) {
      continue;
    }

    const points = [];
    const targetNormal = new THREE.Vector3();

    let valid = true;

    for (const region of corner.regions.values()) {
      if (region.points.length !== 2) {
        valid = false;
        break;
      }

      const center = region.points[0].clone()
        .add(region.points[1])
        .multiplyScalar(0.5);

      points.push(center);
      targetNormal.add(region.normal);
    }

    if (!valid || points.length !== 3) continue;

    const normal = points[1].clone()
      .sub(points[0])
      .cross(
        points[2].clone().sub(points[0])
      );

    if (
      normal.lengthSq() < 1e-12 ||
      targetNormal.lengthSq() < 1e-12
    ) {
      continue;
    }

    if (normal.dot(targetNormal) < 0) {
      [points[1], points[2]] = [
        points[2],
        points[1]
      ];
    }

    cornerTriangles.push([
      points[0].clone(),
      points[1].clone(),
      points[2].clone()
    ]);
  }

  // 元の面を残す
  for (let i = 0; i < triangles.length; i++) {
    if (!replacedFaces.has(i)) {
      result.push(triangles[i]);
    }
  }

  // 切り取った面を追加
  for (const patch of patches.values()) {
    result.push(...triangulatePolygon(patch.polygon));
  }

  // ベベル面を追加
  result.push(...strips);

  // コーナー面を追加
  result.push(...cornerTriangles);

  return result.length > 0 ? result : null;
}
