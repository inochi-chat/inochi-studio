
import {
  createDeformer,
  getAllDeformers,
  selectDeformer,
  removeDeformer,
  renameDeformer,
  setDeformerVisibility,
  setDeformerLocked
} from "./deformer-manager.js";

import {
  setDeformerParent,
  getDeformerAncestors,
  isDeformerDescendant
} from "./deformer-hierarchy.js";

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
      color: "#fff",
      cursor: "pointer"
    });

    button.addEventListener("click", action);

    return button;
  }

  function makeParentSelector(deformer) {
    const select = document.createElement("select");

    Object.assign(select.style, {
      width: "100%",
      padding: "7px",
      borderRadius: "6px",
      background: "#20202d",
      color: "#fff",
      border: "1px solid #555",
      fontSize: "12px"
    });

    const noneOption = document.createElement("option");
    noneOption.value = "";
    noneOption.textContent = "親なし（最上位）";

    select.appendChild(noneOption);

    const deformers = getAllDeformers(state);

    for (const candidate of deformers) {
      if (candidate.id === deformer.id) continue;

      // 自分の子孫を親にすることは禁止
      if (
        isDeformerDescendant(
          state,
          candidate.id,
          deformer.id
        )
      ) {
        continue;
      }

      const option = document.createElement("option");

      option.value = candidate.id;
      option.textContent =
        `${candidate.name} (${candidate.type})`;

      select.appendChild(option);
    }

    select.value = deformer.parentId || "";

    select.addEventListener("change", () => {
      const parentId = select.value || null;

      const success = setDeformerParent(
        state,
        deformer.id,
        parentId
      );

      if (!success) {
        alert("この親子関係は設定できません");
      }

      refresh();
      state.requestRender?.();
    });

    return select;
  }

  function getDepth(deformer) {
    return getDeformerAncestors(
      state,
      deformer.id
    ).length;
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

    // 親が先に表示されるよう階層順に並べる
    const sorted = [...deformers].sort((a, b) => {
      return getDepth(a) - getDepth(b);
    });

    for (const deformer of sorted) {
      const depth = getDepth(deformer);

      const row = document.createElement("div");

      Object.assign(row.style, {
        display: "flex",
        flexDirection: "column",
        gap: "7px",
        padding: "8px",
        marginBottom: "7px",
        marginLeft: `${Math.min(depth, 8) * 12}px`,
        borderRadius: "8px",
        border: "1px solid #555",
        background:
          state.deformerManager?.selectedDeformerId === deformer.id
            ? "#454568"
            : "#292938"
      });

      const titleRow = document.createElement("div");

      Object.assign(titleRow.style, {
        display: "flex",
        alignItems: "center",
        gap: "6px"
      });

      const treeLabel = document.createElement("span");

      treeLabel.textContent =
        depth > 0 ? "└" : "◆";

      treeLabel.style.color = "#aaa";
      treeLabel.style.fontSize = "12px";

      const selectButton = makeButton(
        deformer.name,
        () => {
          selectDeformer(state, deformer.id);
          refresh();
        }
      );

      Object.assign(selectButton.style, {
        flex: "1",
        textAlign: "left",
        fontWeight: "bold"
      });

      titleRow.append(treeLabel, selectButton);

      const info = document.createElement("div");

      info.textContent =
        `${deformer.type} / ${deformer.width} × ${deformer.height}`;

      Object.assign(info.style, {
        fontSize: "11px",
        color: "#bbb"
      });

      const parentLabel = document.createElement("label");

      parentLabel.textContent = "親デフォーマー";

      Object.assign(parentLabel.style, {
        fontSize: "11px",
        color: "#ccc"
      });

      const parentSelector = makeParentSelector(deformer);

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

          renameDeformer(
            state,
            deformer.id,
            name
          );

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
        titleRow,
        info,
        parentLabel,
        parentSelector,
        actions
      );

      list.appendChild(row);
    }
  }

  addButton.addEventListener("click", () => {
    const part = (state.parts || []).find(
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
