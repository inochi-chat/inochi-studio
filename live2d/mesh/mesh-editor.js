
import {
  selectMesh,
  getSelectedMesh
} from "./mesh-manager.js?v=10100";

import {
  moveVertex,
  moveVertexBy,
  resetVertex,
  resetAllVertices,
  findNearestVertex
} from "./vertex-manager.js?v=10100";

import {
  addTriangle,
  removeTriangle,
  getTriangleCount
} from "./triangle-manager.js?v=10100";

import { generateMesh } from "./mesh-generator.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";

export function initializeMeshEditor(state) {
  state.meshEditor = {
    enabled: false,
    activeTool: "vertex",
    selectedVertexIndex: null,
    selectedVertexIndices: [],
    multiSelect: false,
    brushMode: false,
    brushRadius: 60,
    selectedTriangleId: null,
    dragging: false
  };

  console.log("Mesh Editor: Ready");
}

export function enableMeshEditor(state, meshId = null) {
  if (meshId && !selectMesh(state, meshId)) {
    return false;
  }

  if (!getSelectedMesh(state)) {
    return false;
  }

  state.meshEditor.enabled = true;
  return true;
}

export function disableMeshEditor(state) {
  if (!state.meshEditor) return false;

  state.meshEditor.enabled = false;
  state.meshEditor.dragging = false;
  state.meshEditor.selectedVertexIndex = null;
  state.meshEditor.selectedTriangleId = null;

  return true;
}

export function setMeshTool(state, tool) {
  const availableTools = ["vertex", "triangle", "select", "brush"];

  if (!availableTools.includes(tool)) return false;

  state.meshEditor.activeTool = tool;
  return true;
}

export function generatePartMesh(state, partId, options = {}) {
  return generateMesh(state, partId, options);
}

export function selectVertex(state, vertexIndex) {
  const mesh = getSelectedMesh(state);

  if (!mesh || !mesh.vertices[vertexIndex]) return false;

  state.meshEditor.selectedVertexIndex = vertexIndex;
  return true;
}

export function moveSelectedVertex(state, x, y) {
  const mesh = getSelectedMesh(state);
  const index = state.meshEditor.selectedVertexIndex;

  if (!mesh || index === null) return false;

  return moveVertex(mesh, index, x, y);
}

export function moveSelectedVertexBy(state, deltaX, deltaY) {
  const mesh = getSelectedMesh(state);
  const index = state.meshEditor.selectedVertexIndex;

  if (!mesh || index === null) return false;

  return moveVertexBy(mesh, index, deltaX, deltaY);
}

export function findVertexAt(state, x, y, maxDistance = 20) {
  const mesh = getSelectedMesh(state);

  if (!mesh) return null;

  return findNearestVertex(mesh, x, y, maxDistance);
}

export function resetSelectedVertex(state) {
  const mesh = getSelectedMesh(state);
  const index = state.meshEditor.selectedVertexIndex;

  if (!mesh || index === null) return false;

  const vertex = mesh.vertices[index];

  if (!vertex) return false;

  if (
    vertex.x === vertex.originalX &&
    vertex.y === vertex.originalY
  ) {
    return false;
  }

  recordHistory(state);

  const result = resetVertex(mesh, index);

  if (result) recordHistory(state);

  return result;
}

export function resetMeshVertices(state) {
  const mesh = getSelectedMesh(state);

  if (!mesh) return false;

  const hasChanges = mesh.vertices.some(
    vertex =>
      vertex.x !== vertex.originalX ||
      vertex.y !== vertex.originalY
  );

  if (!hasChanges) return false;

  recordHistory(state);

  const result = resetAllVertices(mesh);

  if (result) recordHistory(state);

  return result;
}

export function addMeshTriangle(state, a, b, c) {
  const mesh = getSelectedMesh(state);

  if (!mesh) return null;

  const indices = [a, b, c];

  const valid =
    indices.every(
      index =>
        Number.isInteger(index) &&
        index >= 0 &&
        index < mesh.vertices.length
    ) &&
    new Set(indices).size === 3;

  if (!valid) return null;

  recordHistory(state);

  const triangle = addTriangle(mesh, a, b, c);

  if (triangle) {
    recordHistory(state);
  }

  return triangle;
}

export function deleteSelectedTriangle(state) {
  const mesh = getSelectedMesh(state);
  const triangleId = state.meshEditor.selectedTriangleId;

  if (!mesh || !triangleId) return false;

  const exists = mesh.triangles.some(
    triangle => triangle.id === triangleId
  );

  if (!exists) return false;

  recordHistory(state);

  const removed = removeTriangle(mesh, triangleId);

  if (removed) {
    state.meshEditor.selectedTriangleId = null;
    recordHistory(state);
  }

  return removed;
}

export function selectTriangle(state, triangleId) {
  const mesh = getSelectedMesh(state);

  if (
    !mesh ||
    !mesh.triangles.some(
      triangle => triangle.id === triangleId
    )
  ) {
    return false;
  }

  state.meshEditor.selectedTriangleId = triangleId;
  return true;
}

export function getMeshEditorInfo(state) {
  const mesh = getSelectedMesh(state);

  if (!mesh) return null;

  return {
    meshId: mesh.id,
    meshName: mesh.name,
    vertexCount: mesh.vertices.length,
    triangleCount: getTriangleCount(mesh),
    selectedVertexIndex: state.meshEditor.selectedVertexIndex,
    selectedTriangleId: state.meshEditor.selectedTriangleId
  };
}
