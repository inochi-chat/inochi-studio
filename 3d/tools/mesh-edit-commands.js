
import * as THREE from "three";

import {
  getSelectedFaceBoundary,
  buildBoundaryLoops,
  getBoundaryPositions,
  createInsetGeometry
} from "./mesh-inset.js?v=100";
import { createBeveledTriangles } from "./mesh-bevel.js?v=100";
export function createMeshEditCommands({
  mesh,
  getTopology,
  getSelection,
  onChange = () => {}
}) {
  if (!mesh?.isMesh) {
    throw new Error("編集対象のメッシュが必要です。");
  }

  function getData() {
    const topology = getTopology?.();
    const selection = getSelection?.();

    if (!topology || !selection) return null;

    return { topology, selection };
  }

  function getTriangles() {
    const geometry = mesh.geometry;
    const position = geometry?.attributes?.position;

    if (!position) return [];

    const index = geometry.index;
    const count = index ? index.count : position.count;
    const triangles = [];

    for (let i = 0; i + 2 < count; i += 3) {
      const ids = index
        ? [
            index.getX(i),
            index.getX(i + 1),
            index.getX(i + 2)
          ]
        : [i, i + 1, i + 2];

      triangles.push(
        ids.map(id => new THREE.Vector3(
          position.getX(id),
          position.getY(id),
          position.getZ(id)
        ))
      );
    }

    return triangles;
  }

  function rebuildGeometry(triangles) {
    const positions = [];

    for (const triangle of triangles) {
      for (const vertex of triangle) {
        positions.push(
          vertex.x,
          vertex.y,
          vertex.z
        );
      }
    }

    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3)
    );

    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const previous = mesh.geometry;
    mesh.geometry = geometry;

    previous.dispose();

    onChange();
  }

  function midpoint(a, b) {
    return a.clone().add(b).multiplyScalar(0.5);
  }

  // 選択した辺を細分化
  function subdivideSelectedEdges() {
    const data = getData();

    if (!data) return false;

    const { topology, selection } = data;
    const selectedEdges = new Set(selection.edges || []);

    if (selectedEdges.size === 0) return false;

    const triangles = getTriangles();
    const edgeMidpoints = new Map();

    for (const edgeId of selectedEdges) {
      const edge = topology.getEdge(edgeId);

      if (!edge) continue;

      const vertexA = topology.getVertex(edge.vertices[0]);
      const vertexB = topology.getVertex(edge.vertices[1]);

      if (!vertexA || !vertexB) continue;

      const a = new THREE.Vector3(
        vertexA.position.x,
        vertexA.position.y,
        vertexA.position.z
      );

      const b = new THREE.Vector3(
        vertexB.position.x,
        vertexB.position.y,
        vertexB.position.z
      );

      edgeMidpoints.set(edgeId, midpoint(a, b));
    }

    if (edgeMidpoints.size === 0) return false;

    const result = [];

    for (let i = 0; i < triangles.length; i++) {
      const face = topology.getFace(i);
      const triangle = triangles[i];

      if (!face) {
        result.push(triangle);
        continue;
      }

      const hasSelectedEdge = face.edges.some(
        edgeId => edgeMidpoints.has(edgeId)
      );

      if (!hasSelectedEdge) {
        result.push(triangle);
        continue;
      }

      const boundary = [];

      for (let j = 0; j < 3; j++) {
        boundary.push(triangle[j].clone());

        const edgeId = face.edges[j];

        if (edgeMidpoints.has(edgeId)) {
          boundary.push(edgeMidpoints.get(edgeId).clone());
        }
      }

      const center = new THREE.Vector3();

      for (const point of boundary) {
        center.add(point);
      }

      center.divideScalar(boundary.length);

      for (let j = 0; j < boundary.length; j++) {
        const next = (j + 1) % boundary.length;

        result.push([
          boundary[j].clone(),
          boundary[next].clone(),
          center.clone()
        ]);
      }
    }

    if (result.length === triangles.length) {
      return false;
    }

    rebuildGeometry(result);
    return true;
  }

  // 選択した面をまとまりとして押し出す
  function extrudeSelectedFaces(distance = 0.2) {
    const data = getData();

    if (!data || !Number.isFinite(distance)) {
      return false;
    }

    const { topology, selection } = data;
    const triangles = getTriangles();

    const selectedFaces = new Set(
      (selection.faces || []).filter(
        id => Number.isInteger(id) &&
          id >= 0 &&
          id < triangles.length &&
          topology.getFace(id)
      )
    );

    if (selectedFaces.size === 0) return false;

    const vertexNormals = new Map();

    for (const faceId of selectedFaces) {
      const face = topology.getFace(faceId);
      const triangle = triangles[faceId];

      if (!face || !triangle) continue;

      const [a, b, c] = triangle;

      const normal = b.clone()
        .sub(a)
        .cross(c.clone().sub(a));

      if (normal.lengthSq() < 0.0000001) continue;

      normal.normalize();

      for (const vertexId of face.vertices) {
        if (!vertexNormals.has(vertexId)) {
          vertexNormals.set(
            vertexId,
            new THREE.Vector3()
          );
        }

        vertexNormals.get(vertexId).add(normal);
      }
    }

    if (vertexNormals.size === 0) return false;

    for (const normal of vertexNormals.values()) {
      normal.normalize();
    }

    function getMovedVertex(vertexId) {
      const vertex = topology.getVertex(vertexId);
      const normal = vertexNormals.get(vertexId);

      if (!vertex || !normal) return null;

      return new THREE.Vector3(
        vertex.position.x,
        vertex.position.y,
        vertex.position.z
      ).addScaledVector(normal, distance);
    }

    const result = [];

    for (let i = 0; i < triangles.length; i++) {
      const triangle = triangles[i];

      if (!selectedFaces.has(i)) {
        result.push(triangle);
        continue;
      }

      const face = topology.getFace(i);

      if (!face) continue;

      const moved = face.vertices.map(getMovedVertex);

      if (moved.some(vertex => !vertex)) {
        result.push(triangle);
        continue;
      }

      result.push(moved);
    }

    for (const faceId of selectedFaces) {
      const face = topology.getFace(faceId);

      if (!face) continue;

      for (let j = 0; j < 3; j++) {
        const edgeId = face.edges[j];
        const edge = topology.getEdge(edgeId);

        if (!edge) continue;

        const selectedAdjacentFaces = edge.faces.filter(
          id => selectedFaces.has(id)
        );

        if (selectedAdjacentFaces.length !== 1) {
          continue;
        }

        const startId = face.vertices[j];
        const endId = face.vertices[(j + 1) % 3];

        const start = topology.getVertex(startId);
        const end = topology.getVertex(endId);

        const movedStart = getMovedVertex(startId);
        const movedEnd = getMovedVertex(endId);

        if (
          !start ||
          !end ||
          !movedStart ||
          !movedEnd
        ) {
          continue;
        }

        const a = new THREE.Vector3(
          start.position.x,
          start.position.y,
          start.position.z
        );

        const b = new THREE.Vector3(
          end.position.x,
          end.position.y,
          end.position.z
        );

        result.push([
          a.clone(),
          b.clone(),
          movedEnd.clone()
        ]);

        result.push([
          a.clone(),
          movedEnd.clone(),
          movedStart.clone()
        ]);
      }
    }

    rebuildGeometry(result);
    return true;
  }

  // 面の法線を取得
  function getFaceNormal(topology, faceId) {
    const face = topology.getFace(faceId);

    if (!face) return null;

    if (face.normal) {
      const normal = new THREE.Vector3(
        face.normal.x,
        face.normal.y,
        face.normal.z
      );

      if (normal.lengthSq() > 1e-12) {
        return normal.normalize();
      }
    }

    const vertices = face.vertices.map(id => topology.getVertex(id));

    if (vertices.some(vertex => !vertex)) return null;

    const a = new THREE.Vector3(
      vertices[0].position.x,
      vertices[0].position.y,
      vertices[0].position.z
    );

    const b = new THREE.Vector3(
      vertices[1].position.x,
      vertices[1].position.y,
      vertices[1].position.z
    );

    const c = new THREE.Vector3(
      vertices[2].position.x,
      vertices[2].position.y,
      vertices[2].position.z
    );

    const normal = b.sub(a).cross(c.sub(a));

    if (normal.lengthSq() < 1e-12) return null;

    return normal.normalize();
  }

  // 面の中心を取得
  function getFaceCenter(topology, faceId) {
    const face = topology.getFace(faceId);

    if (!face) return null;

    if (face.center) {
      return new THREE.Vector3(
        face.center.x,
        face.center.y,
        face.center.z
      );
    }

    const vertices = face.vertices.map(id => topology.getVertex(id));

    if (vertices.some(vertex => !vertex)) return null;

    const center = new THREE.Vector3();

    for (const vertex of vertices) {
      center.add(new THREE.Vector3(
        vertex.position.x,
        vertex.position.y,
        vertex.position.z
      ));
    }

    return center.divideScalar(vertices.length);
  }

  // 同じ平面上でつながっている三角形をひとつの面領域として集める
  function getCoplanarRegion(topology, seedFaceId, faceCount) {
    const seedNormal = getFaceNormal(topology, seedFaceId);
    const seedCenter = getFaceCenter(topology, seedFaceId);

    if (!seedNormal || !seedCenter) return [];

    const visited = new Set();
    const queue = [seedFaceId];

    const normalThreshold = 0.9999;
    const planeTolerance = 0.0001;

    while (queue.length > 0) {
      const faceId = queue.shift();

      if (
        visited.has(faceId) ||
        faceId < 0 ||
        faceId >= faceCount
      ) {
        continue;
      }

      const face = topology.getFace(faceId);
      const normal = getFaceNormal(topology, faceId);
      const center = getFaceCenter(topology, faceId);

      if (!face || !normal || !center) continue;

      if (normal.dot(seedNormal) < normalThreshold) {
        continue;
      }

      const planeDistance = Math.abs(
        center.clone().sub(seedCenter).dot(seedNormal)
      );

      if (planeDistance > planeTolerance) {
        continue;
      }

      visited.add(faceId);

      for (const edgeId of face.edges) {
        const edge = topology.getEdge(edgeId);

        if (!edge) continue;

        for (const adjacentFaceId of edge.faces) {
          if (!visited.has(adjacentFaceId)) {
            queue.push(adjacentFaceId);
          }
        }
      }
    }

    return [...visited];
  }

  // ループの向きを面の法線に合わせる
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

    normal.normalize();

    if (normal.dot(referenceNormal) < 0) {
      return [...positions].reverse();
    }

    return positions;
  }

  // 選択した面を内側へ差し込む
  function insetSelectedFaces(amount = 0.1) {
    const data = getData();

    if (
      !data ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return false;
    }

    const { topology, selection } = data;
    const triangles = getTriangles();

    const selectedFaceIds = [
      ...new Set(
        (selection.faces || []).filter(
          id =>
            Number.isInteger(id) &&
            id >= 0 &&
            id < triangles.length &&
            topology.getFace(id)
        )
      )
    ];

    if (selectedFaceIds.length === 0) return false;

    // 選択された三角形を、同一平面の面領域へまとめる
    const processedFaces = new Set();
    const regions = [];

    for (const faceId of selectedFaceIds) {
      if (processedFaces.has(faceId)) continue;

      const region = getCoplanarRegion(
        topology,
        faceId,
        triangles.length
      );

      if (region.length === 0) return false;

      for (const id of region) {
        processedFaces.add(id);
      }

      regions.push(region);
    }

    const patches = [];

    // 各面領域のInset形状を先にすべて計算する
    for (const region of regions) {
      const boundaryEdges = getSelectedFaceBoundary(
        topology,
        region
      );

      const loops = buildBoundaryLoops(boundaryEdges);

      // 現段階では穴のない単一ループのみ対応
      if (loops.length !== 1) return false;

      let positions = getBoundaryPositions(
        topology,
        loops[0]
      );

      if (positions.length !== loops[0].length) {
        return false;
      }

      const referenceNormal = getFaceNormal(
        topology,
        region[0]
      );

      if (!referenceNormal) return false;

      positions = orientBoundaryLoop(
        positions,
        referenceNormal
      );

      if (!positions) return false;

      const patchGeometry = createInsetGeometry(
        positions,
        amount
      );

      if (!patchGeometry) return false;

      const attribute = patchGeometry.getAttribute("position");
      const patchTriangles = [];

      for (let i = 0; i + 2 < attribute.count; i += 3) {
        patchTriangles.push([
          new THREE.Vector3(
            attribute.getX(i),
            attribute.getY(i),
            attribute.getZ(i)
          ),
          new THREE.Vector3(
            attribute.getX(i + 1),
            attribute.getY(i + 1),
            attribute.getZ(i + 1)
          ),
          new THREE.Vector3(
            attribute.getX(i + 2),
            attribute.getY(i + 2),
            attribute.getZ(i + 2)
          )
        ]);
      }

      patchGeometry.dispose();

      if (patchTriangles.length === 0) return false;

      patches.push({
        region: new Set(region),
        triangles: patchTriangles
      });
    }

    // 元の面領域を取り除き、Inset形状に置き換える
    const replacedFaces = new Set();

    for (const patch of patches) {
      for (const faceId of patch.region) {
        replacedFaces.add(faceId);
      }
    }

    const result = [];

    for (let i = 0; i < triangles.length; i++) {
      if (!replacedFaces.has(i)) {
        result.push(triangles[i]);
      }
    }

    for (const patch of patches) {
      result.push(...patch.triangles);
    }

    if (result.length === 0) return false;

    rebuildGeometry(result);
    return true;
  }


    // 選択した辺をベベルする
  function bevelSelectedEdges(amount = 0.1) {
    const data = getData();

    if (
      !data ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return false;
    }

    const { topology, selection } = data;
    const triangles = getTriangles();

    const selectedEdgeIds = [
      ...new Set(
        (selection.edges || []).filter(
          id =>
            Number.isInteger(id) &&
            id >= 0 &&
            topology.getEdge(id)
        )
      )
    ];

    if (selectedEdgeIds.length === 0) {
      return false;
    }

    const result = createBeveledTriangles(
      triangles,
      topology,
      selectedEdgeIds,
      amount
    );

    if (!result || result.length === 0) {
      return false;
    }

    rebuildGeometry(result);
    return true;
  }
  
  // 選択した頂点・辺・面に接続する面を削除
  function deleteSelection() {
    const data = getData();

    if (!data) return false;

    const { topology, selection } = data;
    const triangles = getTriangles();

    const deletedFaces = new Set(
      (selection.faces || []).filter(
        id => Number.isInteger(id) &&
          id >= 0 &&
          id < triangles.length
      )
    );

    for (const edgeId of selection.edges || []) {
      const edge = topology.getEdge(edgeId);

      if (!edge) continue;

      for (const faceId of edge.faces) {
        deletedFaces.add(faceId);
      }
    }

    for (const vertexId of selection.vertices || []) {
      const connectedFaces =
        topology.getConnectedFaces(vertexId);

      for (const face of connectedFaces) {
        deletedFaces.add(face.id);
      }
    }

    if (deletedFaces.size === 0) return false;

    const result = triangles.filter(
      (_, index) => !deletedFaces.has(index)
    );

    if (result.length === triangles.length) {
      return false;
    }

    rebuildGeometry(result);
    return true;
  }

    return {
    subdivideSelectedEdges,
    extrudeSelectedFaces,
    insetSelectedFaces,
    bevelSelectedEdges,
    deleteSelection
  };
}
