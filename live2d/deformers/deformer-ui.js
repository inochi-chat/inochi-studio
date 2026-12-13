
import {
  createDeformer,
  getAllDeformers,
  selectDeformer,
  removeDeformer,
  renameDeformer,
  setDeformerVisibility,
  setDeformerLocked
} from "./deformer-manager.js";

export function initializeDeformerUI(state) {
  const list = document.getElementById("deformerList");
  const addButton = document.getElementById("addDeformerButton");

  if (!list || !addButton) {
    console.warn("デフォーマUIが見つかりません");
    return;
  }

  if (state.deformerUIInitialized) return;
  state.deformerUIInitialized = true;

  function makeButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;

    Object.assign(button.style, {
      padding: "7px",
      fontSize: "12px",
      borderRadius: "6px",
      border: "1px solid #555",
      background: "#303044",
      color: "#fff"
    });

    button.addEventListener("click", action);

    return button;
  }

  function refresh() {
    list.replaceChildren();

    const deformers = getAllDeformers(state);

    if (deformers.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-message";
      empty.textContent = "デフォーマはまだありません";
      list.appendChild(empty);
      return;
    }

    for (const deformer of deformers) {
      const row = document.createElement("div");

      Object.assign(row.style, {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        padding: "8px",
        marginBottom: "7px",
        borderRadius: "8px",
        border: "1px solid #555",
        background:
          state.deformerManager?.selectedDeformerId === deformer.id
            ? "#454568"
            : "#292938"
      });

      const selectButton = makeButton(
        deformer.name,
        () => {
          selectDeformer(state, deformer.id);
          refresh();
        }
      );

      selectButton.style.textAlign = "left";
      selectButton.style.fontWeight = "bold";

      const info = document.createElement("div");
      info.textContent =
        `${deformer.type} / ${deformer.width} × ${deformer.height}`;

      info.style.fontSize = "11px";
      info.style.color = "#bbb";

      const actions = document.createElement("div");

      Object.assign(actions.style, {
        display: "flex",
        flexWrap: "wrap",
        gap: "5px"
      });

      const visibilityButton = makeButton(
        deformer.visible ? "表示中" : "非表示",
        () => {
          setDeformerVisibility(
            state,
            deformer.id,
            !deformer.visible
          );
          refresh();
        }
      );

      const lockButton = makeButton(
        deformer.locked ? "ロック中" : "ロック",
        () => {
          setDeformerLocked(
            state,
            deformer.id,
            !deformer.locked
          );
          refresh();
        }
      );

      const renameButton = makeButton(
        "名前変更",
        () => {
          const name = prompt(
            "デフォーマー名",
            deformer.name
          );

          if (name === null) return;

          renameDeformer(state, deformer.id, name);
          refresh();
        }
      );

      const deleteButton = makeButton(
        "削除",
        () => {
          if (!confirm(`「${deformer.name}」を削除する？`)) {
            return;
          }

          removeDeformer(state, deformer.id);
          refresh();
        }
      );

      actions.append(
        visibilityButton,
        lockButton,
        renameButton,
        deleteButton
      );

      row.append(
        selectButton,
        info,
        actions
      );

      list.appendChild(row);
    }
  }

  addButton.addEventListener("click", () => {
    const part = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (!part) {
      alert("先にデフォーマーを付けたいパーツを選択してね！");
      return;
    }

    const deformer = createDeformer(state, {
      partId: part.id,
      name: `${part.name || "パーツ"}のデフォーマー`,
      columns: 2,
      rows: 2
    });

    if (!deformer) {
      alert("デフォーマーを作成できませんでした");
      return;
    }

    refresh();
    state.requestRender?.();
  });

  state.refreshDeformerList = refresh;

  refresh();

  console.log("Deformer UI: Ready");
}
