
import {
  selectPart,
  createPart,
  duplicatePart,
  renamePart,
  setPartVisibility,
  setPartLocked,
  removePart,
  bringPartToFront,
  sendPartToBack,
  movePartForward,
  movePartBackward,
  setPartParent,
  getParentPart
} from "./part-manager.js";

import { recordHistory } from "../core/history-manager.js";

const PART_CATEGORIES = [
  "未分類",
  "顔",
  "前髪",
  "後ろ髪",
  "横髪",
  "眉",
  "白目",
  "虹彩",
  "瞳孔",
  "まつ毛",
  "鼻",
  "口",
  "耳",
  "首",
  "体",
  "上半身の服",
  "下半身の服",
  "手袋",
  "靴",
  "帽子",
  "しっぽ",
  "その他"
];

export function initializePartList(state) {
  state.partListElement = document.getElementById("partsList");

  if (!state.partListElement) {
    throw new Error("Parts list element was not found.");
  }

  const addButton = document.getElementById("addPartButton");

  if (addButton && !addButton.dataset.connected) {
    addButton.dataset.connected = "true";

    addButton.addEventListener("click", () => {
      const part = createPart(state, {
        name: "新しいパーツ"
      });

      if (part) {
        part.category = "未分類";
        renderPartList(state);
        state.requestRender?.();
      }
    });
  }

  renderPartList(state);

  state.refreshPartList = () => renderPartList(state);

  console.log("Part List: Ready");
}

export function renderPartList(state) {
  const container = state.partListElement;

  if (!container) return;

  if (!state.partCategoryFilter) {
    state.partCategoryFilter = "すべて";
  }

  container.innerHTML = "";

  const filterSelect = document.createElement("select");
  filterSelect.className = "part-category-filter";

  Object.assign(filterSelect.style, {
    display: "block",
    width: "100%",
    padding: "10px",
    margin: "8px 0",
    background: "#34364b",
    color: "white",
    border: "1px solid #777",
    borderRadius: "6px"
  });

  ["すべて", ...PART_CATEGORIES].forEach(category => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    filterSelect.appendChild(option);
  });

  filterSelect.value = state.partCategoryFilter;

  filterSelect.addEventListener("change", () => {
    state.partCategoryFilter = filterSelect.value;
    renderPartList(state);
  });

  container.appendChild(filterSelect);

  if (state.parts.length === 0) {
    container.innerHTML += `
      <div class="empty-message">
        まだパーツがありません
      </div>
    `;
    return;
  }

  const filteredParts = state.parts.filter(part => {
    return (
      state.partCategoryFilter === "すべて" ||
      (part.category || "未分類") === state.partCategoryFilter
    );
  });

  filteredParts.forEach(part => {
    const item = document.createElement("div");
    item.className = "part-list-item";

    if (part.id === state.selectedPartId) {
      item.classList.add("active");
    }

    const name = document.createElement("span");
    name.className = "part-name";
    name.textContent = part.name;

    const categorySelect = document.createElement("select");
    categorySelect.className = "part-category-select";
    categorySelect.setAttribute("aria-label", `${part.name}のカテゴリ`);

    PART_CATEGORIES.forEach(category => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      categorySelect.appendChild(option);
    });

    categorySelect.value = PART_CATEGORIES.includes(part.category)
      ? part.category
      : "未分類";

    categorySelect.addEventListener("click", event => {
      event.stopPropagation();
    });

    categorySelect.addEventListener("change", event => {
      event.stopPropagation();

      const nextCategory = categorySelect.value;
      const previousCategory = part.category || "未分類";

      if (nextCategory === previousCategory) return;

      recordHistory(state);
      part.category = nextCategory;
      recordHistory(state);

      renderPartList(state);
    });

    const parentSelect = document.createElement("select");
    parentSelect.className = "part-parent-select";
    parentSelect.setAttribute("aria-label", `${part.name}の親パーツ`);

    const noParentOption = document.createElement("option");
    noParentOption.value = "";
    noParentOption.textContent = "親なし";
    parentSelect.appendChild(noParentOption);

    state.parts.forEach(candidate => {
      if (candidate.id === part.id) return;

      const option = document.createElement("option");
      option.value = candidate.id;
      option.textContent = candidate.name;
      parentSelect.appendChild(option);
    });

    const currentParent = getParentPart(state, part.id);
    parentSelect.value = currentParent ? currentParent.id : "";

    parentSelect.addEventListener("click", event => {
      event.stopPropagation();
    });

    parentSelect.addEventListener("change", event => {
      event.stopPropagation();

      const parentId = parentSelect.value || null;

      if (!setPartParent(state, part.id, parentId)) {
        window.alert("この親子関係は設定できません。");
        renderPartList(state);
        return;
      }

      renderPartList(state);
    });

    const controls = document.createElement("div");
    controls.className = "part-controls";

    const duplicateButton = createButton("複製", "duplicate-button");
    const visibilityButton = createButton(
      part.visible ? "表示" : "非表示",
      "visibility-button"
    );
    const lockButton = createButton(
      part.locked ? "🔒" : "🔓",
      "lock-button"
    );
    const frontButton = createButton("最前", "order-button");
    const forwardButton = createButton("↑", "order-button");
    const backwardButton = createButton("↓", "order-button");
    const backButton = createButton("最背", "order-button");
    const renameButton = createButton("✎", "rename-button");
    const deleteButton = createButton("×", "delete-button");

    const index = state.parts.indexOf(part);

    frontButton.disabled = index === state.parts.length - 1;
    forwardButton.disabled = index === state.parts.length - 1;
    backwardButton.disabled = index === 0;
    backButton.disabled = index === 0;

    frontButton.title = "最前面へ";
    forwardButton.title = "1つ前へ";
    backwardButton.title = "1つ後ろへ";
    backButton.title = "最背面へ";
    duplicateButton.title = "このパーツを複製";

    const changeOrder = (event, action) => {
      event.stopPropagation();
      action(state, part.id);
      renderPartList(state);
      state.requestRender?.();
    };

    frontButton.addEventListener("click", event => {
      changeOrder(event, bringPartToFront);
    });

    forwardButton.addEventListener("click", event => {
      changeOrder(event, movePartForward);
    });

    backwardButton.addEventListener("click", event => {
      changeOrder(event, movePartBackward);
    });

    backButton.addEventListener("click", event => {
      changeOrder(event, sendPartToBack);
    });

    duplicateButton.addEventListener("click", event => {
      event.stopPropagation();

      const duplicate = duplicatePart(state, part.id);

      if (duplicate) {
        renderPartList(state);
        state.requestRender?.();
      }
    });

    item.addEventListener("click", () => {
      selectPart(state, part.id);
      renderPartList(state);

      if (typeof state.onPartSelected === "function") {
        state.onPartSelected(part);
      }
    });

    visibilityButton.addEventListener("click", event => {
      event.stopPropagation();

      setPartVisibility(state, part.id, !part.visible);
      renderPartList(state);
      state.requestRender?.();
    });

    lockButton.addEventListener("click", event => {
      event.stopPropagation();

      setPartLocked(state, part.id, !part.locked);
      renderPartList(state);
    });

    renameButton.addEventListener("click", event => {
      event.stopPropagation();

      const newName = window.prompt(
        "パーツ名を入力してください",
        part.name
      );

      if (newName !== null && renamePart(state, part.id, newName)) {
        renderPartList(state);
      }
    });

    deleteButton.addEventListener("click", event => {
      event.stopPropagation();

      if (!window.confirm(`「${part.name}」を削除しますか？`)) {
        return;
      }

      removePart(state, part.id);
      renderPartList(state);
      state.requestRender?.();
    });

    controls.append(
      duplicateButton,
      frontButton,
      forwardButton,
      backwardButton,
      backButton,
      visibilityButton,
      lockButton,
      renameButton,
      deleteButton
    );

    item.append(
      name,
      categorySelect,
      parentSelect,
      controls
    );

    container.appendChild(item);
  });
}

function createButton(label, className) {
  const button = document.createElement("button");

  button.type = "button";
  button.textContent = label;
  button.className = className;

  return button;
}
