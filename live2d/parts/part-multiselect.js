// ?v=8900: グループ化 第1段階「複数選択の土台」
//
// - 複数選択モードのON/OFFと、選択中パーツIDの一覧だけを持つ。
// - グループ化・結合・変形はまだしない（次段階）。
// - 選択状態は保存データにもUndo履歴にも入れない
//   (project-serializer / history-manager は項目を明示して
//    保存するので、この2項目は自然に対象外になる)。
// - 🔒固定状態やパーツ自体には一切触らない。
//   固定中パーツも「選択」だけはできる（動かす操作ではない）。

export function ensureMultiSelect(state) {
  if (!state) return state;
  if (typeof state.multiSelectMode !== "boolean") {
    state.multiSelectMode = false;
  }
  if (!Array.isArray(state.multiSelectedPartIds)) {
    state.multiSelectedPartIds = [];
  }
  return state;
}

// 消えたパーツのIDを取り除いてから返す
// (削除・Undo復元・読み込み直しの後でも壊れないように)
export function getMultiSelectedIds(state) {
  ensureMultiSelect(state);
  const alive = new Set((state.parts || []).map(part => part.id));
  state.multiSelectedPartIds =
    state.multiSelectedPartIds.filter(id => alive.has(id));
  return state.multiSelectedPartIds;
}

export function isMultiSelectMode(state) {
  ensureMultiSelect(state);
  return state.multiSelectMode;
}

export function isMultiSelected(state, partId) {
  return getMultiSelectedIds(state).includes(partId);
}

export function multiSelectCount(state) {
  return getMultiSelectedIds(state).length;
}

// 選択に入れる/外す。入れたら true、外したら false。
export function toggleMultiSelected(state, partId) {
  const ids = getMultiSelectedIds(state);
  const index = ids.indexOf(partId);
  if (index >= 0) {
    ids.splice(index, 1);
    return false;
  }
  if (!(state.parts || []).some(part => part.id === partId)) {
    return false;
  }
  ids.push(partId);
  return true;
}

export function clearMultiSelection(state) {
  ensureMultiSelect(state);
  state.multiSelectedPartIds = [];
}

// モード切替。ONにしたときは、今の単一選択を最初の1個として引き継ぐ。
// OFFにしても選択一覧は残す（次にONにしたとき続きから選べる）。
export function setMultiSelectMode(state, on) {
  ensureMultiSelect(state);
  state.multiSelectMode = Boolean(on);
  if (state.multiSelectMode && state.selectedPartId &&
      !isMultiSelected(state, state.selectedPartId)) {
    toggleMultiSelected(state, state.selectedPartId);
  }
  refreshMultiSelectBar(state);
  return state.multiSelectMode;
}

// 画面下のバー: 「☑ 複数選択中：N個」＋選択解除＋終了。
// モードOFFのときは消える。キャンバス操作の邪魔をしないよう
// バー自体以外はタップを通す（バーは小さい横長1行）。
export function refreshMultiSelectBar(state) {
  if (typeof document === "undefined") return;
  ensureMultiSelect(state);

  let bar = document.getElementById("multiSelectBar");

  if (!state.multiSelectMode) {
    bar?.remove();
    return;
  }

  if (!bar) {
    bar = document.createElement("div");
    bar.id = "multiSelectBar";
    bar.setAttribute("role", "status");
    bar.style.cssText =
      "position:fixed;left:50%;transform:translateX(-50%);"
      + "bottom:calc(12px + env(safe-area-inset-bottom, 0px));"
      + "z-index:9990;display:flex;align-items:center;gap:8px;"
      + "max-width:calc(100vw - 16px);padding:6px 8px;"
      + "background:#fff7fb;color:#333;border:2px solid #ff5fd2;"
      + "border-radius:999px;box-shadow:0 6px 24px rgba(0,0,0,.3)";

    const label = document.createElement("span");
    label.id = "multiSelectBarLabel";
    label.style.cssText =
      "font-size:14px;font-weight:700;white-space:nowrap;"
      + "padding:0 4px";

    const makeButton = (text, onClick) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.style.cssText =
        "min-height:44px;padding:0 14px;font-size:14px;"
        + "font-weight:700;border-radius:999px;white-space:nowrap;"
        + "border:1px solid #e7a8d2;background:#fff;color:#a33d77;"
        + "-webkit-text-fill-color:#a33d77;touch-action:manipulation";
      button.addEventListener("click", onClick);
      return button;
    };

    const clearButton = makeButton("選択解除", () => {
      clearMultiSelection(state);
      refreshMultiSelectBar(state);
      state.refreshPartList?.();
      state.requestRender?.();
    });

    const endButton = makeButton("終了", () => {
      setMultiSelectMode(state, false);
      state.refreshPartList?.();
      state.requestRender?.();
    });
    endButton.style.background = "#ff5fd2";
    endButton.style.color = "#fff";
    endButton.style.webkitTextFillColor = "#fff";

    bar.append(label, clearButton, endButton);
    document.body.appendChild(bar);
  }

  const label = bar.querySelector("#multiSelectBarLabel");
  if (label) {
    label.textContent =
      `☑ 複数選択中：${multiSelectCount(state)}個`;
  }
}
