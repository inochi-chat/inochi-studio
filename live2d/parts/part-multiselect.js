// ?v=8900: グループ化 第1段階「複数選択の土台」
//
// - 複数選択モードのON/OFFと、選択中パーツIDの一覧だけを持つ。
// - ?v=9000: バーに「🧩 グループ化」を追加（作成は
//   part-move-groups.js。結合・拡大縮小・回転はしない）。
// - ?v=9400: UI整理第2段階。画面下バーは「パーツ操作バー」に
//   統合され、本体は part-move-groups.js へ移った。
// - 選択状態は保存データにもUndo履歴にも入れない
//   (project-serializer / history-manager は項目を明示して
//    保存するので、この2項目は自然に対象外になる)。
// - 🔒固定状態やパーツ自体には一切触らない。
//   固定中パーツも「選択」だけはできる（動かす操作ではない）。

import { recordHistory } from "../core/history-manager.js?v=10100";
import {
  refreshMoveGroupTransformBar,
  refreshPartOperationBar
} from "./part-move-groups.js?v=11700";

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
  refreshMoveGroupTransformBar(state, { recordHistory });
  return state.multiSelectMode;
}

// 画面下のバー（?v=9400 UI整理第2段階で「パーツ操作バー」に統合）。
// 複数選択中は選択数・グループ化・複製して結合・選択解除・終了を
// 同じ1本のバーに出す。本体は part-move-groups.js 側にあり、
// ここは従来の入口名のまま呼ぶだけ（呼び出し側は無変更）。
export function refreshMultiSelectBar(state) {
  refreshPartOperationBar(state, { recordHistory });
}
