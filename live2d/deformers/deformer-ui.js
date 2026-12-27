import { recordHistory } from "../core/history-manager.js";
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

import { resetWarp } from "./warp-deformer.js";
import {
  resizeWarpGridPreservingDeformation
} from "./warp-grid-tools.js?v=9700";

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

  addButton.parentNode.insertBefore(typeSelector, addButton);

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
      if (isDeformerDescendant(state, candidate.id, deformer.id)) continue;

      const option = document.createElement("option");
      option.value = candidate.id;
      option.textContent = `${candidate.name} (${candidate.type})`;
      select.appendChild(option);
    }

    select.value = deformer.parentId || "";
    select.addEventListener("change", () => {
      const success = setDeformerParent(
        state,
        deformer.id,
        select.value || null
      );

      if (!success) alert("この親子関係は設定できません");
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
      valueLabel.textContent = `${Number(slider.value)}°`;
    }

    updateLabel();

    let sliderHistoryStarted = false;
    slider.addEventListener("pointerdown", () => {
      if (!sliderHistoryStarted) {
        recordHistory(state);
        sliderHistoryStarted = true;
      }
    });

    slider.addEventListener("input", () => {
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

  function makeGridControls(deformer, part) {
    const container = document.createElement("div");
    Object.assign(container.style, {
      display: "flex",
      flexDirection: "column",
      gap: "8px",
      padding: "9px",
      borderRadius: "8px",
      background: "#20202d",
      border: "1px solid #68618b"
    });

    const heading = document.createElement("div");
    heading.textContent = "ワープ格子の分割数（1〜12）";
    Object.assign(heading.style, {
      color: "#eee",
      fontSize: "12px",
      fontWeight: "bold"
    });

    const warp = deformer.warp;
    const canEdit = !deformer.locked && !part?.locked &&
      Array.isArray(warp?.vertices) && warp.vertices.length > 0;

    function makeStepper(labelText, initialValue) {
      let value = Math.max(1, Math.min(30, Number(initialValue) || 1));
      const row = document.createElement("div");
      Object.assign(row.style, {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px"
      });

      const label = document.createElement("span");
      label.textContent = labelText;
      label.style.cssText = "font-size:12px;color:#ddd;min-width:34px";

      const controls = document.createElement("div");
      Object.assign(controls.style, {
        display: "flex",
        alignItems: "center",
        gap: "8px"
      });

      const valueLabel = document.createElement("span");
      valueLabel.textContent = String(value);
      Object.assign(valueLabel.style, {
        minWidth: "28px",
        textAlign: "center",
        color: "#fff",
        fontWeight: "bold",
        fontSize: "14px"
      });

      const setValue = next => {
        value = Math.max(1, Math.min(12, next));
        valueLabel.textContent = String(value);
      };

      const minus = makeButton("−", () => setValue(value - 1));
      const plus = makeButton("＋", () => setValue(value + 1));
      for (const button of [minus, plus]) {
        Object.assign(button.style, {
          width: "44px",
          minWidth: "44px",
          height: "44px",
          minHeight: "44px",
          padding: "0",
          fontSize: "18px"
        });
        button.disabled = !canEdit;
      }

      controls.append(minus, valueLabel, plus);
      row.append(label, controls);
      return { row, getValue: () => value };
    }

    const columns = makeStepper("横の分割", warp?.columns || 2);
    const rows = makeStepper("縦の分割", warp?.rows || 2);

    const current = document.createElement("div");
    current.textContent = warp
      ? `現在：${warp.columns} × ${warp.rows}（${warp.vertices?.length || 0}頂点）`
      : "格子データがありません";
    current.style.cssText = "font-size:11px;color:#aaa";

    const legacyGridNote = document.createElement("div");
    if (warp && (warp.columns > 12 || warp.rows > 12)) {
      legacyGridNote.textContent = "12分割を超える既存格子は、変更時に最大12へ縮小されます。";
      legacyGridNote.style.cssText = "font-size:11px;color:#f0c98c";
    }

    const applyButton = makeButton("格子を変更", () => {
      if (!deformer.warp) {
        alert("ワープ格子が見つかりませんでした");
        return;
      }

      const nextColumns = Math.max(1, Math.min(12, columns.getValue()));
      const nextRows = Math.max(1, Math.min(12, rows.getValue()));
      if (nextColumns === deformer.warp.columns && nextRows === deformer.warp.rows) {
        return;
      }

      const lockedCount = (deformer.warp.vertices || []).filter(vertex => vertex?.locked).length;
      if (deformer.warp.columns > 12 || deformer.warp.rows > 12) {
        const accepted = confirm(
          "現在の格子は12分割を超えています。変更すると各方向の分割数は最大12になります。\n続けますか？"
        );
        if (!accepted) return;
      }

      if (lockedCount > 0) {
        const accepted = confirm(
          `ロック中の頂点が${lockedCount}個あります。\n` +
          "格子を作り直すと頂点IDが変わるため、ロック状態は引き継げません。\n" +
          "変形の形は補間して引き継ぎます。続けますか？"
        );
        if (!accepted) return;
      }

      recordHistory(state);
      const result = resizeWarpGridPreservingDeformation(
        deformer.warp,
        nextColumns,
        nextRows
      );

      if (!result.success) {
        alert("格子を変更できませんでした。元の格子データは変更していません。");
        return;
      }
      if (!result.changed) return;

      recordHistory(state);
      if (state.project) state.project.modified = true;
      if (state.editorStatus) {
        state.editorStatus.textContent =
          `格子を${nextColumns} × ${nextRows}に変更しました（変形を補間）`;
      }
      refresh();
      state.requestRender?.();
    });

    const resetButton = makeButton("格子をリセット", () => {
      const targetWarp = deformer.warp;
      if (!targetWarp?.vertices) return;

      const deformed = targetWarp.vertices.filter(vertex =>
        vertex && Number.isFinite(vertex.originalX) && Number.isFinite(vertex.originalY) &&
        (Math.abs(vertex.x - vertex.originalX) > 0.0001 ||
          Math.abs(vertex.y - vertex.originalY) > 0.0001)
      );
      if (!deformed.length) {
        alert("リセットする変形はありません");
        return;
      }

      const lockedDeformed = deformed.filter(vertex => vertex.locked).length;
      const resettable = deformed.length - lockedDeformed;
      const accepted = confirm(
        `変形をリセットしますか？\n` +
        `リセット対象：${resettable}頂点\n` +
        `ロック中で維持：${lockedDeformed}頂点`
      );
      if (!accepted) return;

      if (resettable === 0) {
        alert("すべてロック中のため、頂点は変更されませんでした。");
        return;
      }

      recordHistory(state);
      const changed = resetWarp(targetWarp);
      if (changed) {
        recordHistory(state);
        if (state.project) state.project.modified = true;
        if (state.editorStatus) {
          state.editorStatus.textContent =
            `格子をリセットしました（ロック中${lockedDeformed}頂点は維持）`;
        }
      }
      refresh();
      state.requestRender?.();
    });

    for (const button of [applyButton, resetButton]) {
      Object.assign(button.style, {
        width: "100%",
        minHeight: "44px",
        fontSize: "13px"
      });
      button.disabled = !canEdit;
      if (!canEdit) button.style.opacity = "0.45";
    }

    container.append(
      heading,
      columns.row,
      rows.row,
      current,
      legacyGridNote,
      applyButton,
      resetButton
    );

    if (!canEdit) {
      const note = document.createElement("div");
      note.textContent = "デフォーマーまたは対象パーツがロック中です";
      note.style.cssText = "font-size:11px;color:#f0b7b7";
      container.appendChild(note);
    }

    return container;
  }

  function getDepth(deformer) {
    return getDeformerAncestors(state, deformer.id).length;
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
      const part = (state.parts || []).find(item => item.id === deformer.partId);
      const isSelected = state.deformerManager?.selectedDeformerId === deformer.id;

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
        background: isSelected ? "#454568" : "#292938"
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

      const selectButton = makeButton(deformer.name, () => {
        selectDeformer(state, deformer.id);
        refresh();
      });
      Object.assign(selectButton.style, {
        flex: "1",
        textAlign: "left",
        fontWeight: "bold"
      });
      titleRow.append(treeLabel, selectButton);

      const info = document.createElement("div");
      info.textContent =
        `${part?.name || "パーツ未設定"} / ` +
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
          setDeformerVisibility(state, deformer.id, !deformer.visible);
          refresh();
        }
      );

      const lockButton = makeButton(
        deformer.locked ? "ロック中" : "ロック",
        () => {
          setDeformerLocked(state, deformer.id, !deformer.locked);
          refresh();
        }
      );

      const renameButton = makeButton("名前変更", () => {
        const name = prompt("デフォーマー名", deformer.name);
        if (name === null) return;
        renameDeformer(state, deformer.id, name);
        refresh();
      });

      const deleteButton = makeButton("削除", () => {
        if (!confirm(`「${deformer.name}」を削除する？`)) return;
        removeDeformer(state, deformer.id);
        refresh();
      });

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

      if (isSelected && deformer.type === "warp") {
        row.appendChild(makeGridControls(deformer, part));
      }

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
    const existing = (state.deformers || []).find(
      deformer => deformer.partId === part.id && deformer.type === type
    );

    if (existing) {
      alert(
        `このパーツにはもう${type === "rotation" ? "回転" : "ワープ"}デフォーマーがあるよ。` +
        "2つ目は描画に効かないので作れないようにしたよ"
      );
      return;
    }

    const deformer = createDeformer(state, {
      partId: part.id,
      name: type === "rotation"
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
