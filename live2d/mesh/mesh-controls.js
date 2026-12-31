
import {
  generatePartMesh,
  enableMeshEditor,
  resetSelectedVertex,
  resetMeshVertices,
  addMeshTriangle,
  deleteSelectedTriangle,
  selectTriangle
} from "./mesh-editor.js?v=10100";

import {
  regenerateMesh
} from "./mesh-generator.js?v=11400";

export function initializeMeshControls(state) {
  const meshButton = document.querySelector(
    '.tool-button[data-tool="mesh"]'
  );

  if (!meshButton) return;

  const buttonArea = meshButton.parentElement;

  if (!buttonArea) return;

  function createMeshButton(id, label) {
    const button = document.createElement("button");

    button.id = id;
    button.type = "button";
    button.textContent = label;
    button.className = "wide-button";
    button.style.marginTop = "8px";

    buttonArea.appendChild(button);

    return button;
  }

  const detailButton = createMeshButton(
    "meshDetailButton",
    "メッシュ細分化"
  );

  const resetButton = createMeshButton(
    "resetVertexButton",
    "選択頂点をリセット"
  );

  const resetAllButton = createMeshButton(
    "resetAllVerticesButton",
    "全頂点をリセット"
  );

  const addTriangleButton = createMeshButton(
    "addTriangleButton",
    "三角形を追加"
  );

  const deleteTriangleButton = createMeshButton(
    "deleteTriangleButton",
    "選択三角形を削除"
  );

  const multiButton = createMeshButton("meshMultiButton", "複数選択: OFF");
  multiButton.addEventListener("click", () => {
    if (!state.meshEditor) return;
    state.meshEditor.multiSelect = !state.meshEditor.multiSelect;
    multiButton.textContent = `複数選択: ${state.meshEditor.multiSelect ? "ON" : "OFF"}`;
  });
  const brushButton = createMeshButton("meshBrushButton", "ブラシ変形: OFF");
  brushButton.addEventListener("click", () => {
    if (!state.meshEditor) return;
    state.meshEditor.brushMode = !state.meshEditor.brushMode;
    brushButton.textContent = `ブラシ変形: ${state.meshEditor.brushMode ? "ON" : "OFF"}`;
  });

  meshButton.addEventListener("click", () => {
    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (!part || !part.image) {
      alert("先にメッシュを作りたいパーツを選択してね！");
      return;
    }

    let mesh = state.meshes.find(
      item => item.partId === part.id
    );

    if (!mesh) {
      mesh = generatePartMesh(state, part.id, {
        columns: 4,
        rows: 4
      });
    }

    if (!mesh) {
      alert("メッシュを作成できませんでした。");
      return;
    }

    enableMeshEditor(state, mesh.id);

    state.activeTool = "mesh";
    state.requestRender?.();
  });

  detailButton.addEventListener("click", () => {
    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (!part || !part.image) {
      alert("先にパーツを選択してね！");
      return;
    }

    const mesh = state.meshes.find(
      item => item.partId === part.id
    );

    if (!mesh) {
      alert("先にメッシュを作成してね！");
      return;
    }

    const columnsInput = prompt(
      "横の分割数を入力してね（1〜50）",
      "8"
    );

    if (columnsInput === null) return;

    const columns = Number(columnsInput);

    if (!Number.isInteger(columns) || columns < 1 || columns > 50) {
      alert("分割数は1〜50の整数にしてね！");
      return;
    }

    const rowsInput = prompt(
      "縦の分割数を入力してね（1〜50）",
      "8"
    );

    if (rowsInput === null) return;

    const rows = Number(rowsInput);

    if (!Number.isInteger(rows) || rows < 1 || rows > 50) {
      alert("分割数は1〜50の整数にしてね！");
      return;
    }

    const vertices = mesh.vertices || [];
    const deformed = vertices.filter(vertex =>
      vertex.x !== vertex.originalX || vertex.y !== vertex.originalY).length;
    const lockedVertices = vertices.filter(vertex => vertex.locked).length;
    const weighted = vertices.filter(vertex =>
      vertex.boneWeights && Object.keys(vertex.boneWeights).length).length;
    if (!confirm(
      `メッシュを ${columns}×${rows} に作り直します。
` +
      `今の頂点${vertices.length}個（変形${deformed}・🔒${lockedVertices}` +
      `・ウェイト${weighted}）は位置に合わせて引き継がれます。
` +
      "よろしいですか？（undoで戻せます）")) {
      return;
    }

    let result = null;
    try {
      const regenerated = regenerateMesh(state, mesh.id, { columns, rows });
      result = regenerated.regenerateResult || null;
    } catch (error) {
      alert(error.message);
      return;
    }

    if (state.meshEditor) {
      state.meshEditor.selectedVertexIndex = null;
      state.meshEditor.selectedTriangleId = null;
    }

    state.requestRender?.();

    alert(
      "メッシュを作り直したよ！" +
      (result
        ? `（引き継ぎ${result.inherited}頂点` +
          (result.notInherited
            ? `・引き継げなかった${result.notInherited}頂点は初期位置`
            : "") + "）"
        : ""));
  });

  resetButton.addEventListener("click", () => {
    const success = resetSelectedVertex(state);

    if (!success) {
      alert("先にリセットしたい頂点を選択してね！");
      return;
    }

    state.requestRender?.();
    alert("頂点を元の位置に戻したよ！");
  });

  resetAllButton.addEventListener("click", () => {
    const success = resetMeshVertices(state);

    if (!success) {
      alert("先にメッシュを作成して選択してね！");
      return;
    }

    state.meshEditor.selectedVertexIndex = null;
    state.requestRender?.();

    alert("すべての頂点を元の位置に戻したよ！");
  });

  addTriangleButton.addEventListener("click", () => {
    const mesh = state.meshes.find(
      item => item.id === state.meshManager?.selectedMeshId
    );

    if (!mesh) {
      alert("先にメッシュツールを選択してね！");
      return;
    }

    const askIndex = label => {
      const value = prompt(
        `${label}の頂点番号を入力してね（0から開始）`
      );

      if (value === null || value.trim() === "") return null;

      const index = Number(value);

      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= mesh.vertices.length
      ) {
        alert("存在する頂点番号を入力してね！");
        return null;
      }

      return index;
    };

    const a = askIndex("1つ目");
    if (a === null) return;

    const b = askIndex("2つ目");
    if (b === null) return;

    const c = askIndex("3つ目");
    if (c === null) return;

    if (new Set([a, b, c]).size !== 3) {
      alert("3つの異なる頂点番号を入力してね！");
      return;
    }

    const triangle = addMeshTriangle(state, a, b, c);

    if (!triangle) {
      alert("三角形を追加できませんでした。");
      return;
    }

    selectTriangle(state, triangle.id);

    state.meshEditor.selectedVertexIndex = null;
    state.requestRender?.();

    alert("三角形を追加したよ！");
  });

  deleteTriangleButton.addEventListener("click", () => {
    const success = deleteSelectedTriangle(state);

    if (!success) {
      alert("先に削除したい三角形をタップして選択してね！");
      return;
    }

    state.requestRender?.();
    alert("選択した三角形を削除したよ！");
  });
}
