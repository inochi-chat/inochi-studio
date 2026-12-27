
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
} from "./part-manager.js?v=10100";

import {
  createPartGroup,
  renamePartGroup,
  deletePartGroup,
  movePartToGroup,
  togglePartGroup,
  setPartGroupVisibility
} from "./part-groups.js?v=10100";

import { recordHistory } from "../core/history-manager.js?v=10100";

// ?v=8000: カテゴリ一覧と部位認識は part-recognize.js が持つ
import {
  PART_CATEGORIES,
  classifyParts,
  applyRecognizedCategories
} from "./part-recognize.js?v=10100";

// ?v=8900: 複数選択の土台（グループ化・結合は次段階）
import {
  isMultiSelectMode,
  isMultiSelected,
  multiSelectCount,
  setMultiSelectMode,
  toggleMultiSelected,
  clearMultiSelection,
  getMultiSelectedIds,
  refreshMultiSelectBar
} from "./part-multiselect.js?v=10100";

// ?v=9000: グループ化＋グループ移動（カテゴリ用 partGroups とは別）
import {
  getMoveGroups,
  getSelectedMoveGroup,
  selectMoveGroup,
  setMoveGroupVisible,
  ungroupMoveGroup,
  openCreateMoveGroupDialog,
  refreshMoveGroupTransformBar
} from "./part-move-groups.js?v=10100";

// ?v=9300 UI整理第1段階: 「パーツ操作」枠の結合ボタン用。
// 結合の本体・プレビューは part-duplicate-merge.js のまま不変。
import {
  openDuplicateMergeDialog
} from "./part-duplicate-merge.js?v=10100";

// ?v=9000: グループ作成ダイアログを開く共通処理。
// 作ったら複数選択を抜けて、そのままドラッグで動かせる状態にする。
function openMoveGroupCreate(state) {
  try {
    openCreateMoveGroupDialog(state, {
      memberIds: state.multiSelectedPartIds || [],
      recordHistory,
      onDone: () => {
        setMultiSelectMode(state, false);
        renderPartList(state);
        state.requestRender?.();
      }
    });
  } catch (error) {
    console.error("グループ化を開けませんでした:", error);
    if (state.editorStatus) {
      state.editorStatus.textContent =
        `グループ化を開けませんでした（${error?.message || error}）`;
    }
  }
}

// ?v=9000: グループ一覧（名前・個数・表示切替・選択・解除）。
// カテゴリ一覧とは別枠。解除してもパーツの位置等は変わらない。
function renderMoveGroupSection(state, container) {
  const groups = getMoveGroups(state);

  const selected = getSelectedMoveGroup(state);
  // ?v=9300: 「パーツ操作」枠の▼グループの中に入る。
  // 見出しは枠側の小見出しが担うので、ここでは付けない。
  // グループが0個でも作り方の案内を常に出す。
  const section = document.createElement("div");
  section.id = "moveGroupSection";
  section.style.cssText = "margin:4px 0;border:2px solid #00b8c9;"
    + "border-radius:8px;overflow:hidden;background:#f2fdff";

  if (!groups.length) {
    const hint = document.createElement("div");
    hint.textContent =
      "2個以上選んで「🧩 グループ化」を押すと作れます。";
    hint.style.cssText =
      "padding:8px;font-size:13px;color:#555";
    section.appendChild(hint);
  }

  for (const group of groups) {
    const isSelected = selected?.id === group.id;
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:6px;align-items:stretch;"
      + "padding:6px;border-top:1px solid #bfeef3;"
      + (isSelected ? "background:#d9f6fa" : "background:#fff");

    const selectButton = document.createElement("button");
    selectButton.type = "button";
    selectButton.textContent =
      `${isSelected ? "▶ " : ""}${group.name}`
      + `（${group.memberIds.length}個）`;
    selectButton.title = isSelected
      ? "もう一度押すとグループ選択を解除します"
      : "このグループを選択します（履歴には入りません）";
    selectButton.setAttribute(
      "aria-pressed", String(isSelected));
    Object.assign(selectButton.style, {
      flex: "1", minWidth: "0", minHeight: "44px",
      padding: "8px", boxSizing: "border-box",
      background: isSelected ? "#00b8c9" : "#fff",
      color: isSelected ? "#fff" : "#006b78",
      border: "1px solid #7fd4de", borderRadius: "8px",
      fontSize: "14px", fontWeight: "700",
      textAlign: "left", overflowWrap: "anywhere",
      touchAction: "manipulation"
    });
    selectButton.style.webkitTextFillColor =
      isSelected ? "#fff" : "#006b78";
    selectButton.addEventListener("click", () => {
      // 選択だけ。履歴は増やさない。
      selectMoveGroup(state, isSelected ? null : group.id);
      if (!isSelected && group.memberIds.length) {
        state.selectedPartId = group.memberIds[0];
      }
      renderPartList(state);
      state.requestRender?.();
    });

    const visibilityButton = document.createElement("button");
    visibilityButton.type = "button";
    visibilityButton.textContent =
      group.visible === false ? "🚫 非表示" : "👁 表示";
    visibilityButton.title =
      "グループ全体の表示を切り替えます"
      + "（パーツ個別の表示設定は変わりません）";
    Object.assign(visibilityButton.style, {
      flex: "0 0 auto", minHeight: "44px", padding: "8px 10px",
      boxSizing: "border-box", background: "#fff",
      color: "#006b78", border: "1px solid #7fd4de",
      borderRadius: "8px", fontSize: "13px", fontWeight: "700",
      touchAction: "manipulation"
    });
    visibilityButton.style.webkitTextFillColor = "#006b78";
    visibilityButton.addEventListener("click", () => {
      recordHistory(state);
      setMoveGroupVisible(
        state, group.id, group.visible === false);
      recordHistory(state);
      renderPartList(state);
      state.requestRender?.();
    });

    const ungroupButton = document.createElement("button");
    ungroupButton.type = "button";
    ungroupButton.textContent = "解除";
    ungroupButton.title =
      "グループ登録だけ消します（位置・大きさ・角度はそのまま）";
    Object.assign(ungroupButton.style, {
      flex: "0 0 auto", minHeight: "44px", padding: "8px 10px",
      boxSizing: "border-box", background: "#fff",
      color: "#a33d77", border: "1px solid #e7a8d2",
      borderRadius: "8px", fontSize: "13px", fontWeight: "700",
      touchAction: "manipulation"
    });
    ungroupButton.style.webkitTextFillColor = "#a33d77";
    ungroupButton.addEventListener("click", () => {
      if (!window.confirm(
        `「${group.name}」のグループを解除しますか？\n`
        + "パーツの位置・大きさ・角度は変わりません。"
      )) {
        return;
      }
      recordHistory(state);
      ungroupMoveGroup(state, group.id);
      recordHistory(state);
      renderPartList(state);
      state.requestRender?.();
    });

    row.append(selectButton, visibilityButton, ungroupButton);
    section.appendChild(row);
  }

  if (selected) {
    const hint = document.createElement("div");
    hint.textContent = selected.visible === false
      ? `「${selected.name}」は非表示中です。表示に戻すと`
        + "ドラッグで動かせます。"
      : `「${selected.name}」選択中：キャンバスでメンバーを`
        + "ドラッグすると全員一緒に動きます。"
        + "画面下のスライダーで大きさ・回転も変えられます。"
        + "🔒固定中メンバーは動きません。";
    hint.style.cssText = "padding:8px;font-size:13px;"
      + "color:#006b78;background:#d9f6fa";
    section.appendChild(hint);
  }

  container.appendChild(section);
  // ?v=9100: 選択中グループの大きさ・回転バーを同期する
  refreshMoveGroupTransformBar(state, { recordHistory });
}

// 🔍 部位を認識 (?v=8000): 推定結果をプレビューで見せ、
// 「適用」を押したときだけカテゴリを変える。
// 名前・位置・大きさは変えず、🔒固定中はカテゴリも変えない。
function showRecognizePreview(state) {
  document.getElementById("partRecognizePreview")?.remove();
  const results = classifyParts(state);
  const overlay = document.createElement("div");
  overlay.id = "partRecognizePreview";
  overlay.style.cssText = "position:fixed;inset:0;z-index:99995;"
    + "display:flex;align-items:center;justify-content:center;"
    + "padding:16px;background:rgba(60,30,50,.45)";
  const card = document.createElement("div");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "部位を認識");
  card.style.cssText = "width:min(440px,100%);max-height:84dvh;"
    + "display:flex;flex-direction:column;background:#fff7fb;"
    + "color:#333;border:1px solid #f3c6dd;border-radius:16px;"
    + "padding:16px;box-shadow:0 8px 32px rgba(0,0,0,.3)";
  const title = document.createElement("div");
  title.textContent = "🔍 部位を認識";
  title.style.cssText = "font-size:17px;font-weight:700;margin-bottom:6px";
  const changeCount = results.filter(
    r => r.changed && !r.locked).length;
  const lockedCount = results.filter(r => r.locked).length;
  const note = document.createElement("div");
  note.textContent = results.length
    ? `名前と位置から推定しました。適用すると${changeCount}件の`
      + "カテゴリが変わります（名前・位置は変わりません）。"
      + (lockedCount
        ? `🔒固定中${lockedCount}件は変わりません。` : "")
    : "パーツがまだありません。";
  note.style.cssText = "font-size:13px;color:#666;margin-bottom:10px";
  const list = document.createElement("div");
  list.style.cssText = "overflow-y:auto;-webkit-overflow-scrolling:touch;"
    + "border:1px solid #f0d7e6;border-radius:10px;background:#fff";
  for (const result of results) {
    const row = document.createElement("div");
    row.style.cssText = "padding:8px 10px;font-size:14px;"
      + "border-bottom:1px solid #f7e6f0;overflow-wrap:anywhere"
      + (result.locked ? ";opacity:.65" : "");
    const main = document.createElement("div");
    main.textContent = `${result.name} → ${result.category}`
      + `（${Math.round(result.confidence * 100)}%）`
      + (result.locked ? " 🔒固定中（変わりません）" : "")
      + (!result.locked && result.changed
        ? ` ※今は${result.currentCategory}` : "");
    const sub = document.createElement("div");
    sub.textContent = result.reason || "";
    sub.style.cssText = "font-size:11px;color:#999";
    row.append(main, sub);
    list.appendChild(row);
  }
  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:10px;margin-top:12px";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "キャンセル";
  const apply = document.createElement("button");
  apply.type = "button";
  apply.textContent = "適用";
  for (const b of [cancel, apply]) {
    b.style.cssText = "flex:1;min-height:48px;font-size:15px;"
      + "border-radius:999px;border:1px solid #e7a8d2;background:#fff;"
      + "color:#333;-webkit-text-fill-color:#333;font-weight:700;"
      + "touch-action:manipulation";
  }
  apply.style.background = "#ff5fd2";
  apply.style.color = "#fff";
  apply.style.webkitTextFillColor = "#fff";
  if (!changeCount) {
    apply.disabled = true;
    apply.style.background = "#ccc";
    apply.style.opacity = "0.6";
  }
  cancel.addEventListener("click", () => overlay.remove());
  overlay.addEventListener("pointerdown", event => {
    if (event.target === overlay) overlay.remove();
  });
  apply.addEventListener("click", () => {
    overlay.remove();
    recordHistory(state);
    applyRecognizedCategories(state, results);
    recordHistory(state);
    renderPartList(state);
    state.requestRender?.();
  });
  actions.append(cancel, apply);
  card.append(title, note, list, actions);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
}

export function initializePartList(state) {
  state.partListElement = document.getElementById("partsList");

  if (!state.partListElement) {
    throw new Error("Parts list element was not found.");
  }

  if (!Array.isArray(state.partGroups)) {
    state.partGroups = [];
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
        part.groupId = null;
        renderPartList(state);
        state.requestRender?.();
      }
    });
  }

renderPartList(state);

state.refreshPartList = () => {
  renderPartList(state);
  state.refreshMaskUI?.();
  state.refreshPartTransformUI?.();
  state.refreshColorAdjustmentUI?.();
};

  console.log("Part List: Ready");
}

export function renderPartList(state) {
  const container = state.partListElement;
  if (!container) return;

  if (!Array.isArray(state.partGroups)) {
    state.partGroups = [];
  }

  if (!state.partCategoryFilter) {
    state.partCategoryFilter = "すべて";
  }

  container.innerHTML = "";

  // ?v=9300 UI整理第1段階: 先頭に「パーツ操作」枠。
  // 既存ボタン（複数選択・グループ化・グループ一覧・部位認識）を
  // ▼選択／▼グループ／▼結合／▼認識 の小見出しで寄せただけ。
  // 処理・無効条件・履歴・保存形式は従来どおり。
  // 一覧は毎回作り直すので枠もボタンも常に1組だけ。
  // 状態は state 側にあるので、再描画で消えるものはない。
  // ※スマホCSSが .parts-list > section を2列グリッド化するため
  //   枠は section ではなく div にする。
  const multiMode = isMultiSelectMode(state);
  const multiCount = multiSelectCount(state);
  const selectedGroup = getSelectedMoveGroup(state);

  const frame = document.createElement("div");
  frame.id = "partOpsFrame";
  frame.style.cssText = "margin:8px 0;padding:8px;"
    + "border:2px solid #e7a8d2;border-radius:10px;"
    + "background:#fff7fb;box-sizing:border-box;max-width:100%";

  const frameTitle = document.createElement("div");
  frameTitle.textContent = "パーツ操作";
  frameTitle.style.cssText = "font-size:15px;font-weight:800;"
    + "color:#a33d77";
  frame.appendChild(frameTitle);

  const addSubhead = text => {
    const subhead = document.createElement("div");
    subhead.textContent = text;
    subhead.style.cssText = "margin:10px 0 4px;font-size:13px;"
      + "font-weight:700;color:#a33d77";
    frame.appendChild(subhead);
  };

  // ▼選択: 複数選択の開始・終了＋個数表示＋選択解除
  addSubhead("▼選択");
  {
    const multiRow = document.createElement("div");
    multiRow.style.cssText =
      "display:flex;gap:6px;margin:4px 0;align-items:stretch;"
      + "flex-wrap:wrap";

    const multiToggle = document.createElement("button");
    multiToggle.id = "multiSelectToggleButton";
    multiToggle.type = "button";
    multiToggle.textContent = multiMode
      ? `☑ 複数選択中：${multiCount}個（押すと終了）`
      : "☑ 複数選択";
    multiToggle.title = multiMode
      ? "複数選択モードを終了します（選択は残ります）"
      : "チェックボックスやキャンバスのタップで、"
        + "複数のパーツを選べるようにします";
    multiToggle.setAttribute("aria-pressed", String(multiMode));
    Object.assign(multiToggle.style, {
      flex: "1", minWidth: "0", minHeight: "44px", padding: "8px",
      boxSizing: "border-box",
      background: multiMode ? "#ff5fd2" : "#ffe3f2",
      color: multiMode ? "#fff" : "#a33d77",
      border: "1px solid #e7a8d2", borderRadius: "8px",
      fontSize: "14px", fontWeight: "700",
      touchAction: "manipulation"
    });
    multiToggle.style.webkitTextFillColor =
      multiMode ? "#fff" : "#a33d77";
    multiToggle.addEventListener("click", () => {
      setMultiSelectMode(state, !isMultiSelectMode(state));
      renderPartList(state);
      state.requestRender?.();
    });
    multiRow.appendChild(multiToggle);

    const countLabel = document.createElement("span");
    countLabel.id = "multiSelectCountLabel";
    countLabel.textContent = `選択中：${multiCount}個`;
    countLabel.style.cssText = "display:flex;align-items:center;"
      + "min-height:44px;padding:0 4px;font-size:13px;"
      + "font-weight:700;color:#a33d77;white-space:nowrap";
    multiRow.appendChild(countLabel);

    const multiClear = document.createElement("button");
    multiClear.id = "multiSelectClearButton";
    multiClear.type = "button";
    multiClear.textContent = "選択解除";
    multiClear.disabled = multiCount === 0;
    multiClear.title = "複数選択をすべて外します";
    Object.assign(multiClear.style, {
      flex: "0 0 auto", minHeight: "44px", padding: "8px 14px",
      boxSizing: "border-box",
      background: "#fff", color: "#a33d77",
      border: "1px solid #e7a8d2", borderRadius: "8px",
      fontSize: "14px", fontWeight: "700",
      opacity: multiCount === 0 ? "0.5" : "1",
      touchAction: "manipulation"
    });
    multiClear.style.webkitTextFillColor = "#a33d77";
    multiClear.addEventListener("click", () => {
      clearMultiSelection(state);
      refreshMultiSelectBar(state);
      renderPartList(state);
      state.requestRender?.();
    });
    multiRow.appendChild(multiClear);

    frame.appendChild(multiRow);
  }

  // ▼グループ: グループ化（複数選択から）＋既存のグループ一覧
  // （選択・👁表示切替・解除）。まとめて移動できる新グループ。
  addSubhead("▼グループ");
  {
    const groupCreate = document.createElement("button");
    groupCreate.id = "moveGroupCreateListButton";
    groupCreate.type = "button";
    groupCreate.textContent = "🧩 グループ化";
    groupCreate.disabled = multiCount < 2;
    groupCreate.title = multiCount < 2
      ? "複数選択で2個以上選ぶとグループ化できます"
      : "選んだパーツをまとめて移動できるグループにします";
    Object.assign(groupCreate.style, {
      width: "100%", minHeight: "44px", padding: "8px 14px",
      margin: "4px 0", boxSizing: "border-box",
      background: multiCount < 2 ? "#eee" : "#00b8c9",
      color: multiCount < 2 ? "#999" : "#fff",
      border: "1px solid #7fd4de", borderRadius: "8px",
      fontSize: "14px", fontWeight: "700",
      opacity: multiCount < 2 ? "0.6" : "1",
      touchAction: "manipulation"
    });
    groupCreate.style.webkitTextFillColor =
      multiCount < 2 ? "#999" : "#fff";
    groupCreate.addEventListener("click", () => {
      openMoveGroupCreate(state);
    });
    frame.appendChild(groupCreate);
  }
  renderMoveGroupSection(state, frame);

  // ▼結合: 複製して結合。対象は画面下バーと同じ判定
  // （複数選択2個以上、またはグループ選択中）。
  // 対象がなければ無効。画面下バーのボタンはこの段階ではそのまま。
  addSubhead("▼結合");
  {
    const mergeFromMulti = multiMode && multiCount >= 2;
    const mergeFromGroup = !multiMode && Boolean(selectedGroup);
    const mergeButton = document.createElement("button");
    mergeButton.id = "duplicateMergeListButton";
    mergeButton.type = "button";
    mergeButton.textContent = "🖼 複製して結合";
    mergeButton.disabled = !(mergeFromMulti || mergeFromGroup);
    mergeButton.title = mergeFromMulti
      ? "選んだパーツの見た目を1枚に複製します（元は消えません）"
      : mergeFromGroup
        ? "グループの見た目を1枚に複製します（元は消えません）"
        : "複数選択で2個以上選ぶか、グループを選ぶと"
          + "複製して結合できます";
    Object.assign(mergeButton.style, {
      width: "100%", minHeight: "44px", padding: "8px",
      margin: "4px 0", boxSizing: "border-box",
      background: mergeButton.disabled ? "#eee" : "#ffe3f2",
      color: mergeButton.disabled ? "#999" : "#a33d77",
      border: "1px solid #e7a8d2", borderRadius: "8px",
      fontSize: "14px", fontWeight: "700",
      opacity: mergeButton.disabled ? "0.6" : "1",
      touchAction: "manipulation"
    });
    mergeButton.style.webkitTextFillColor =
      mergeButton.disabled ? "#999" : "#a33d77";
    mergeButton.addEventListener("click", () => {
      try {
        openDuplicateMergeDialog(state, {
          ids: mergeFromMulti
            ? [...getMultiSelectedIds(state)]
            : [...selectedGroup.memberIds],
          group: mergeFromGroup ? selectedGroup : null,
          recordHistory,
          onDone: () => {
            if (mergeFromMulti) {
              setMultiSelectMode(state, false);
            }
            refreshMoveGroupTransformBar(state, { recordHistory });
            renderPartList(state);
            state.requestRender?.();
          }
        });
      } catch (error) {
        console.error("複製して結合を開けませんでした:", error);
        alert(`複製して結合を開けませんでした（${error?.message || error}）`);
      }
    });
    frame.appendChild(mergeButton);
  }

  // ▼認識: 🔍 部位を認識 (?v=8000)
  addSubhead("▼認識");
  {
    const recognizeButton = document.createElement("button");
    recognizeButton.id = "partRecognizeButton";
    recognizeButton.type = "button";
    recognizeButton.textContent = "🔍 部位を認識";
    recognizeButton.title =
      "名前と位置から各パーツのカテゴリを推定して、確認してから反映します";
    Object.assign(recognizeButton.style, {
      width: "100%", minHeight: "44px", padding: "8px",
      margin: "4px 0", boxSizing: "border-box",
      background: "#ffe3f2", color: "#a33d77",
      border: "1px solid #e7a8d2", borderRadius: "8px",
      fontSize: "14px", fontWeight: "700",
      touchAction: "manipulation"
    });
    recognizeButton.addEventListener("click", () => {
      showRecognizePreview(state);
    });
    frame.appendChild(recognizeButton);
  }

  container.appendChild(frame);
  refreshMultiSelectBar(state);

  // カテゴリフィルター
  const filterSelect = document.createElement("select");
  filterSelect.className = "part-category-filter";
  filterSelect.setAttribute("aria-label", "カテゴリフィルター");
  styleSelect(filterSelect);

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

  // 名前・カテゴリ検索
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.placeholder = "🔍 パーツ名で検索";
  searchInput.className = "part-search-input";
  searchInput.value = state.partSearchQuery || "";
  Object.assign(searchInput.style, {
    width: "100%", minHeight: "44px", padding: "8px",
    margin: "4px 0", boxSizing: "border-box",
    background: "#34364b", color: "white",
    border: "1px solid #777", borderRadius: "6px"
  });
  searchInput.addEventListener("input", () => {
    state.partSearchQuery = searchInput.value;
    const pos = searchInput.selectionStart;
    renderPartList(state);
    const again = container.querySelector(".part-search-input");
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });
  container.appendChild(searchInput);

  // カテゴリ作成（旧グループ。保存項目 partGroups / groupId は不変）
  const groupCreateArea = document.createElement("div");
  // スマホCSSの .group-create-area と合わせる（内部名は不変）。
  // プレースホルダ名で当てる旧CSS規則は使わず、ここで直接指定する。
  groupCreateArea.className = "group-create-area";
  groupCreateArea.style.display = "flex";
  groupCreateArea.style.gap = "6px";
  groupCreateArea.style.margin = "8px 0";
  groupCreateArea.style.minWidth = "0";
  groupCreateArea.style.maxWidth = "100%";

  const groupNameInput = document.createElement("input");
  groupNameInput.type = "text";
  groupNameInput.placeholder = "新しいカテゴリ名";
  groupNameInput.style.minWidth = "0";
  groupNameInput.style.flex = "1 1 auto";
  groupNameInput.style.width = "auto";
  groupNameInput.style.minHeight = "44px";
  groupNameInput.style.padding = "8px";
  groupNameInput.style.boxSizing = "border-box";

  const createGroupButton = createButton(
    "＋ カテゴリ",
    "wide-button"
  );
  Object.assign(createGroupButton.style, {
    flex: "0 0 auto", width: "auto", minWidth: "0",
    minHeight: "44px", padding: "0 14px",
    whiteSpace: "nowrap", boxSizing: "border-box"
  });

  createGroupButton.addEventListener("click", () => {
    const name = groupNameInput.value.trim();

    if (!name) {
      window.alert("カテゴリ名を入力してください。");
      return;
    }

    recordHistory(state);
    const group = createPartGroup(state, name);

    if (group) {
      recordHistory(state);
      renderPartList(state);
    }
  });

  groupNameInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      createGroupButton.click();
    }
  });

  groupCreateArea.append(groupNameInput, createGroupButton);
  container.appendChild(groupCreateArea);

  if (!state.parts || state.parts.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-message";
    empty.textContent = "まだパーツがありません";
    container.appendChild(empty);
    return;
  }

  const query = (state.partSearchQuery || "").trim().toLowerCase();
  const filteredParts = state.parts.filter(part => {
    if (state.partCategoryFilter !== "すべて" &&
        (part.category || "未分類") !== state.partCategoryFilter) {
      return false;
    }
    if (!query) return true;
    return (part.name || "").toLowerCase().includes(query) ||
           (part.category || "").toLowerCase().includes(query);
  });

  // カテゴリごとに表示（旧グループ）
  for (const group of state.partGroups) {
    const groupParts = filteredParts.filter(
      part => part.groupId === group.id
    );

    const section = document.createElement("section");
    section.className = "part-group-section";
    section.style.marginBottom = "10px";
    section.style.border = "1px solid #555";
    section.style.borderRadius = "6px";
    section.style.overflow = "hidden";

    const header = document.createElement("div");
    header.style.display = "flex";
    header.style.alignItems = "center";
    header.style.gap = "5px";
    header.style.padding = "8px";
    header.style.background = "#34364b";

    const collapseButton = createButton(
      group.collapsed ? "▶" : "▼",
      "group-collapse-button"
    );

    collapseButton.title = "カテゴリを開閉";

    collapseButton.addEventListener("click", () => {
      togglePartGroup(state, group.id);
      renderPartList(state);
    });

    const groupTitle = document.createElement("strong");
    groupTitle.textContent = `${group.name} (${groupParts.length})`;
    groupTitle.style.flex = "1";
    groupTitle.style.minWidth = "0";

    const visibilityButton = createButton(
      group.visible === false ? "非表示" : "表示",
      "visibility-button"
    );

    visibilityButton.addEventListener("click", () => {
      recordHistory(state);
      setPartGroupVisibility(
        state,
        group.id,
        group.visible === false
      );
      recordHistory(state);
      renderPartList(state);
      state.requestRender?.();
    });

    const renameGroupButton = createButton("✎", "rename-button");

    renameGroupButton.title = "カテゴリ名を変更";

    renameGroupButton.addEventListener("click", () => {
      const newName = window.prompt(
        "カテゴリ名を入力してください",
        group.name
      );

      if (newName === null) return;

      recordHistory(state);

      if (renamePartGroup(state, group.id, newName)) {
        recordHistory(state);
        renderPartList(state);
      }
    });

    const deleteGroupButton = createButton("×", "delete-button");

    deleteGroupButton.title = "カテゴリを削除";

    deleteGroupButton.addEventListener("click", () => {
      if (!window.confirm(
        `「${group.name}」を削除しますか？\n中のパーツは未分類になります。`
      )) {
        return;
      }

      recordHistory(state);
      deletePartGroup(state, group.id);
      recordHistory(state);
      renderPartList(state);
      state.requestRender?.();
    });

    header.append(
      collapseButton,
      groupTitle,
      visibilityButton,
      renameGroupButton,
      deleteGroupButton
    );

    section.appendChild(header);

    if (!group.collapsed) {
      for (const part of groupParts) {
        section.appendChild(createPartItem(state, part));
      }
    }

    container.appendChild(section);
  }

  // 未分類パーツ
  const ungroupedParts = filteredParts.filter(
    part => !state.partGroups.some(
      group => group.id === part.groupId
    )
  );

  const ungroupedSection = document.createElement("section");
  ungroupedSection.style.marginBottom = "10px";

  const ungroupedTitle = document.createElement("strong");
  ungroupedTitle.textContent =
    `未分類 (${ungroupedParts.length})`;

  ungroupedTitle.style.display = "block";
  ungroupedTitle.style.padding = "8px";
  ungroupedSection.appendChild(ungroupedTitle);

  for (const part of ungroupedParts) {
    ungroupedSection.appendChild(createPartItem(state, part));
  }

  container.appendChild(ungroupedSection);

  const active = container.querySelector(".part-list-item.active");
  if (active && !container.querySelector(".part-search-input:focus")) {
    active.scrollIntoView({ block: "nearest" });
  }
}

const thumbnailCache = new WeakMap();

function createPartItem(state, part) {
  const item = document.createElement("div");
  item.className = "part-list-item";

  const isSelected = part.id === state.selectedPartId;
  // ?v=8900: 複数選択に入っているカードはピンク枠で分かるように
  const multiMode = isMultiSelectMode(state);
  const inMulti = multiMode && isMultiSelected(state, part.id);

  if (isSelected) {
    item.classList.add("active");
  }
  if (inMulti) {
    item.classList.add("multi-selected");
  }

  Object.assign(item.style, {
    border: inMulti
      ? "3px solid #ff5fd2"
      : isSelected
        ? "2px solid #72a7ff"
        : "1px solid #555",
    background: inMulti
      ? "rgba(255, 95, 210, 0.18)"
      : isSelected
        ? "rgba(75, 125, 210, 0.22)"
        : "#292b3d",
    borderRadius: "8px",
    padding: "8px",
    margin: "6px 0",
    boxSizing: "border-box"
  });

  item.dataset.partId = part.id;

  const thumb = document.createElement("img");
  thumb.className = "part-thumb";
  thumb.alt = "";
  thumb.loading = "lazy";
  try {
    if (part.image?.src) {
      thumb.src = part.image.src;
    } else if (part.image?.toDataURL) {
      // キャンバスのPNG化は重いので、同じ画像なら控えを使う
      let cached = thumbnailCache.get(part.image);
      if (!cached) {
        cached = part.image.toDataURL("image/png");
        thumbnailCache.set(part.image, cached);
      }
      thumb.src = cached;
    }
  } catch (_) { thumb.src = ""; }
  Object.assign(thumb.style, {
    width: "44px", height: "44px", objectFit: "contain",
    flex: "0 0 44px", borderRadius: "6px",
    background: "repeating-conic-gradient(#3a3d55 0% 25%, #2c2f45 0% 50%) 0 0/12px 12px"
  });

  const name = document.createElement("span");
  name.className = "part-name";

  const stateIcon = [
    part.visible === false ? "🙈" : "",
    part.locked ? "🔒" : ""
  ].filter(Boolean).join(" ");

const maskIcon = part.maskStrokes?.length ? "◐" : "";

const icons = [
  stateIcon,
  maskIcon
].filter(Boolean).join(" ");

name.textContent = icons
  ? `${icons} ${part.name || "パーツ"}`
  : (part.name || "パーツ");

  Object.assign(name.style, {
    flex: "1",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    opacity: part.visible === false ? "0.5" : "1"
  });

  // ?v=8100: 固定トグルはカード上段に常時表示
  // (操作ボタン行は非選択カードで隠れるため)
  const headerLock = document.createElement("button");
  headerLock.type = "button";
  headerLock.className = "part-lock-toggle";
  headerLock.textContent = part.locked ? "🔒" : "🔓";
  headerLock.title = part.locked
    ? "固定中: 自動では動きません。押すと解除"
    : "固定する: 自動では動かなくなります";
  headerLock.setAttribute("aria-label",
    `${part.name || "パーツ"}を${part.locked ? "固定解除" : "固定"}`);
  headerLock.setAttribute("aria-pressed", String(Boolean(part.locked)));
  Object.assign(headerLock.style, {
    flex: "0 0 44px", width: "44px", minWidth: "44px",
    minHeight: "44px", fontSize: "19px", lineHeight: "1",
    borderRadius: "10px", cursor: "pointer",
    border: part.locked ? "2px solid #ff5fd2" : "1px solid #777",
    background: part.locked ? "#ffe3f4" : "#34364b",
    color: "#fff", touchAction: "manipulation"
  });
  headerLock.addEventListener("click", event => {
    event.stopPropagation();
    setPartLocked(state, part.id, !part.locked);
    renderPartList(state);
  });

  // カテゴリ
  const categorySelect = document.createElement("select");
  categorySelect.className = "part-category-select";
  categorySelect.setAttribute("aria-label", `${part.name}のカテゴリ`);
  styleSelect(categorySelect);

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

    recordHistory(state);
    part.category = categorySelect.value;
    recordHistory(state);

    renderPartList(state);
  });

  // 所属カテゴリ選択（旧グループ。groupId は不変）
  const groupSelect = document.createElement("select");
  groupSelect.className = "part-group-select";
  groupSelect.title = "所属カテゴリを選ぶ";
  groupSelect.setAttribute("aria-label", `${part.name}の所属カテゴリ`);
  styleSelect(groupSelect);

  const noGroup = document.createElement("option");
  noGroup.value = "";
  noGroup.textContent = "カテゴリなし";
  groupSelect.appendChild(noGroup);

  for (const group of state.partGroups || []) {
    const option = document.createElement("option");
    option.value = group.id;
    option.textContent = group.name;
    groupSelect.appendChild(option);
  }

  groupSelect.value = part.groupId || "";

  groupSelect.addEventListener("click", event => {
    event.stopPropagation();
  });

  groupSelect.addEventListener("change", event => {
    event.stopPropagation();

    recordHistory(state);

    const groupId = groupSelect.value || null;
    movePartToGroup(state, part.id, groupId);

    recordHistory(state);
    renderPartList(state);
  });

  // 親パーツ
  const parentSelect = document.createElement("select");
  parentSelect.className = "part-parent-select";
  parentSelect.setAttribute("aria-label", `${part.name}の親パーツ`);
  styleSelect(parentSelect);

  const noParent = document.createElement("option");
  noParent.value = "";
  noParent.textContent = "親なし";
  parentSelect.appendChild(noParent);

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

  
  // パーツの不透明度
  const opacityArea = document.createElement("div");
  opacityArea.className = "part-opacity-control";

  Object.assign(opacityArea.style, {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    width: "100%",
    padding: "6px 4px",
    boxSizing: "border-box"
  });

  const opacityLabel = document.createElement("span");
  opacityLabel.textContent = "不透明度";
  opacityLabel.style.fontSize = "12px";
  opacityLabel.style.whiteSpace = "nowrap";

  const opacitySlider = document.createElement("input");
  opacitySlider.type = "range";
  opacitySlider.min = "0";
  opacitySlider.max = "100";
  opacitySlider.step = "1";
  opacitySlider.value = String(
    Math.round((part.opacity ?? 1) * 100)
  );

  Object.assign(opacitySlider.style, {
    flex: "1",
    minWidth: "0",
    minHeight: "32px",
    touchAction: "pan-y"
  });

  const opacityValue = document.createElement("span");
  opacityValue.textContent = `${opacitySlider.value}%`;
  opacityValue.style.fontSize = "12px";
  opacityValue.style.minWidth = "38px";
  opacityValue.style.textAlign = "right";

  opacitySlider.addEventListener("pointerdown", () => {
    recordHistory(state);
  });

  opacitySlider.addEventListener("input", () => {
    part.opacity = Number(opacitySlider.value) / 100;
    opacityValue.textContent = `${opacitySlider.value}%`;
    state.requestRender?.();
  });

  opacitySlider.addEventListener("change", () => {
    recordHistory(state);
  });

  opacitySlider.addEventListener("click", event => {
    event.stopPropagation();
  });

  opacityArea.append(
    opacityLabel,
    opacitySlider,
    opacityValue
  );

  
  // 操作ボタン
  const controls = document.createElement("div");
  controls.className = "part-controls";

  const duplicateButton = createButton("複製", "duplicate-button");
  const visibilityButton = createButton(
    part.visible ? "表示" : "非表示",
    "visibility-button"
  );
  const lockButton = createButton(
    part.locked ? "🔒固定中" : "🔓固定",
    "lock-button"
  );
  lockButton.title = part.locked
    ? "固定中: 自動の位置合わせ・口の再配置・一括トリム・部位認識では動きません。押すと解除"
    : "固定する: 自動では動かなくなります";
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
    renameButton,
    deleteButton
  );

item.addEventListener("click", () => {
  // ?v=8900: 複数選択モードではカードのタップでも入れる/外す。
  // 中のボタン・セレクトは各自 stopPropagation するので誤爆しない。
  if (isMultiSelectMode(state)) {
    const added = toggleMultiSelected(state, part.id);
    if (added) {
      selectPart(state, part.id);
    }
    refreshMultiSelectBar(state);
    renderPartList(state);
    state.requestRender?.();
    if (added) {
      state.refreshMaskUI?.();
      state.refreshPartTransformUI?.();
      state.refreshColorAdjustmentUI?.();
      state.onPartSelected?.(part);
    }
    return;
  }

  selectPart(state, part.id);
  renderPartList(state);

  state.refreshMaskUI?.();
  state.refreshPartTransformUI?.();
  state.refreshColorAdjustmentUI?.();

  if (typeof state.onPartSelected === "function") {
    state.onPartSelected(part);
  }
});

  // ?v=8900: 複数選択モードのときだけ出すチェックボックス行。
  // 指で押しやすいよう行全体が44px以上のタップ範囲。
  let multiCheckRow = null;
  if (multiMode) {
    multiCheckRow = document.createElement("label");
    multiCheckRow.className = "part-multi-check";
    Object.assign(multiCheckRow.style, {
      display: "flex", alignItems: "center", gap: "10px",
      width: "100%", minHeight: "44px", padding: "4px 6px",
      boxSizing: "border-box", cursor: "pointer",
      borderRadius: "8px",
      background: inMulti ? "#ffe3f4" : "#34364b",
      color: inMulti ? "#a33d77" : "#fff",
      fontSize: "14px", fontWeight: "700",
      touchAction: "manipulation"
    });

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = inMulti;
    checkbox.setAttribute("aria-label",
      `${part.name || "パーツ"}を複数選択に${inMulti ? "含めない" : "含める"}`);
    Object.assign(checkbox.style, {
      flex: "0 0 26px", width: "26px", height: "26px",
      margin: "0", accentColor: "#ff5fd2"
    });

    const checkText = document.createElement("span");
    checkText.textContent = inMulti ? "☑ 選択中" : "☐ 選択する";

    // label経由でもカード経由でも二重に切り替わらないよう、
    // ここでは伝播を止めて1回だけ切り替える
    multiCheckRow.addEventListener("click", event => {
      // preventDefault で label の自動チェック切替を止め、
      // 1タップで2回切り替わるのを防ぐ
      event.preventDefault();
      event.stopPropagation();
      const added = toggleMultiSelected(state, part.id);
      if (added) {
        selectPart(state, part.id);
        state.onPartSelected?.(part);
      }
      refreshMultiSelectBar(state);
      renderPartList(state);
      state.requestRender?.();
    });

    multiCheckRow.append(checkbox, checkText);
  }

  item.append(
    ...(multiCheckRow ? [multiCheckRow] : []),
    thumb,
    name,
    headerLock,
    categorySelect,
    groupSelect,
    parentSelect,
    opacityArea,
    controls
  );

  return item;
}

function createButton(label, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.className = className;
  return button;
}

function styleSelect(select) {
  Object.assign(select.style, {
    width: "100%",
    minHeight: "44px",
    boxSizing: "border-box",
    padding: "8px",
    margin: "4px 0",
    background: "#34364b",
    color: "white",
    border: "1px solid #777",
    borderRadius: "6px"
  });
}
