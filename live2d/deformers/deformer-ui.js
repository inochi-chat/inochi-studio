
import { recordHistory } from "../core/history-manager.js?v=11700";
import {
  createDeformer,
  getAllDeformers,
  selectDeformer,
  removeDeformer,
  renameDeformer,
  setDeformerVisibility,
  setDeformerLocked
} from "./deformer-manager.js?v=10100";

import {
  setDeformerParent,
  getDeformerAncestors,
  isDeformerDescendant
} from "./deformer-hierarchy.js?v=10100";

import {
  setDeformerRotation
} from "./deformer-transform.js?v=10100";

export function initializeDeformerUI(state) {
  const list = document.getElementById("deformerList");
  const addButton = document.getElementById("addDeformerButton");

  if (!list || !addButton) {
    console.warn("デフォーマUIが見つかりません");
    return;
  }

  if (state.deformerUIInitialized) return;
  state.deformerUIInitialized = true;

  // デフォーマーの種類選択
  const typeSelector = document.createElement("select");

  typeSelector.id = "deformerTypeSelector";

  Object.assign(typeSelector.style, {
    width: "100%",
    padding: "9px",
    marginBottom: "8px",
    borderRadius: "7px",
    background: "#20202d",
    color: "#fff",
    border: "1px solid #666",
    fontSize: "13px"
  });

  const typeOptions = [
    { value: "warp", label: "ワープデフォーマー" },
    { value: "rotation", label: "回転デフォーマー" }
  ];

  for (const item of typeOptions) {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    typeSelector.appendChild(option);
  }

  addButton.parentNode.insertBefore(
    typeSelector,
    addButton
  );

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
      const success = setDeformerParent(
        state,
        deformer.id,
        select.value || null
      );

      if (!success) {
        alert("この親子関係は設定できません");
      }

      refresh();
      state.requestRender?.();
    });

    return select;
  }

  function makeRotationControl(deformer) {
    const container = document.createElement("div");

    Object.assign(container.style, {
      display: "flex",
      flexDirection: "column",
      gap: "5px",
      padding: "8px",
      borderRadius: "7px",
      background: "#20202d"
    });

    const heading = document.createElement("div");

    Object.assign(heading.style, {
      display: "flex",
      justifyContent: "space-between",
      fontSize: "12px",
      color: "#ddd"
    });

    const label = document.createElement("span");
    label.textContent = "回転角度";

    const valueLabel = document.createElement("span");

    const slider = document.createElement("input");

    slider.type = "range";
    slider.min = "-180";
    slider.max = "180";
    slider.step = "1";
    slider.value = String(deformer.rotation || 0);
    slider.disabled = Boolean(deformer.locked);

    slider.style.width = "100%";
    slider.style.accentColor = "#a78bfa";

    function updateLabel() {
      valueLabel.textContent =
        `${Number(slider.value)}°`;
    }

    updateLabel();

    let sliderHistoryStarted = false;
    slider.addEventListener("pointerdown", () => {
      if (!sliderHistoryStarted) { recordHistory(state); sliderHistoryStarted = true; }
    });
    slider.addEventListener("input", () => {
      // 直接代入してリスト再構築でスライダーが消えないようにする
      if (!deformer.locked) {
        deformer.rotation = Number(slider.value);
        if (state.project) state.project.modified = true;
      }
      updateLabel();
      state.requestRender?.();
    });
    slider.addEventListener("change", () => {
      recordHistory(state);
      sliderHistoryStarted = false;
    });

    heading.append(label, valueLabel);
    container.append(heading, slider);

    return container;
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

    const sorted = [...deformers].sort(
      (a, b) => getDepth(a) - getDepth(b)
    );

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

      treeLabel.textContent = depth > 0 ? "└" : "◆";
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
        `${deformer.type === "rotation" ? "回転" : "ワープ"} / ` +
        `${deformer.width} × ${deformer.height}`;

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

      const rotationControl = makeRotationControl(deformer);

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
        rotationControl,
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

    const type = typeSelector.value;
    const existing = (state.deformers || []).find(d => d.partId === part.id && d.type === type);
    if (existing) {
      alert(`このパーツにはもう${type === "rotation" ? "回転" : "ワープ"}デフォーマーがあるよ。2つ目は描画に効かないので作れないようにしたよ`);
      return;
    }

    const deformer = createDeformer(state, {
      partId: part.id,
      name:
        type === "rotation"
          ? `${part.name || "パーツ"}の回転デフォーマー`
          : `${part.name || "パーツ"}のワープデフォーマー`,
      type,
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
