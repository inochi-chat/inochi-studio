// ?v=9000: グループ化＋グループ移動（拡大縮小・回転・結合はしない）
//
// 既存のカテゴリ用グループ (state.partGroups / part.groupId) や
// 親子 (part.parentId) とは別物。こちらは「まとめて移動」専用で、
// state.moveGroups に { id, name, memberIds, visible } だけを持つ。
// 親変換は持たず、移動は各メンバーの x/y へ同じ dx/dy を直接足す
// （直接焼き込み方式）。パーツID・名前・大きさ・角度は変えない。
//
// 座標の扱い:
// - メッシュ頂点 / ワープ格子 / 塗り・マスクの線はパーツローカル座標
//   なので、part.x/y を動かすだけで一緒に動く（足さない）。
// - デフォーマの x/y はワールド側の位置なので、移動したパーツに
//   付いたデフォーマだけ同じだけ動かす。祖先デフォーマも一緒に
//   動く場合は二重に足さず、祖先が動かない場合は祖先の回転・
//   拡縮を戻してローカル差分に直してから足す。
// - anchorX/pivotX などは割合（ローカル）なので触らない。
// - 🔒固定中パーツは絶対に動かさない。グループ作成時にも入れない
//   （作成ダイアログで「除いて作る」か「やめる」を選ぶ）。

export function ensureMoveGroups(state) {
  if (!state) return [];
  if (!Array.isArray(state.moveGroups)) {
    state.moveGroups = [];
  }
  if (state.selectedMoveGroupId === undefined) {
    state.selectedMoveGroupId = null;
  }
  return state.moveGroups;
}

// 保存データ・履歴から戻すときの正規化。
// 壊れた項目・重複・消えたパーツへの参照を取り除く。
// メンバーが0個になったグループは残さない（パーツ自体は消えない）。
export function normalizeMoveGroups(list, validPartIds = null) {
  const result = [];
  const usedIds = new Set();

  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== "object") continue;

    const id = typeof item.id === "string" && item.id.trim()
      ? item.id
      : null;
    if (!id || usedIds.has(id)) continue;

    const memberIds = [];
    for (const memberId of Array.isArray(item.memberIds)
      ? item.memberIds : []) {
      if (typeof memberId !== "string" || !memberId) continue;
      if (validPartIds && !validPartIds.has(memberId)) continue;
      if (!memberIds.includes(memberId)) memberIds.push(memberId);
    }
    if (!memberIds.length) continue;

    usedIds.add(id);
    result.push({
      id,
      name: String(item.name || "グループ").trim().slice(0, 40)
        || "グループ",
      memberIds,
      visible: item.visible !== false
    });
  }

  return result;
}

// 消えたパーツのIDを取り除いてから返す
export function getMoveGroups(state) {
  const groups = ensureMoveGroups(state);
  const alive = new Set((state.parts || []).map(part => part.id));

  for (const group of groups) {
    if (!Array.isArray(group.memberIds)) group.memberIds = [];
    group.memberIds = group.memberIds.filter(id => alive.has(id));
    if (typeof group.name !== "string" || !group.name) {
      group.name = "グループ";
    }
    group.visible = group.visible !== false;
  }

  if (state.selectedMoveGroupId &&
      !groups.some(group => group.id === state.selectedMoveGroupId)) {
    state.selectedMoveGroupId = null;
  }

  return groups;
}

export function getMoveGroup(state, groupId) {
  return getMoveGroups(state).find(group => group.id === groupId)
    || null;
}

export function getSelectedMoveGroup(state) {
  ensureMoveGroups(state);
  return state.selectedMoveGroupId
    ? getMoveGroup(state, state.selectedMoveGroupId)
    : null;
}

export function isMoveGroupMember(state, groupId, partId) {
  const group = getMoveGroup(state, groupId);
  return Boolean(group && group.memberIds.includes(partId));
}

// 個別の part.visible は壊さない。描画側でこちらと AND する。
export function isPartHiddenByMoveGroup(state, partId) {
  return getMoveGroups(state).some(group =>
    group.visible === false && group.memberIds.includes(partId));
}

// グループ作成。2個未満・🔒固定中を含む場合は作らない（null）。
// パーツ自体（ID・位置・大きさ・角度・カテゴリ・親子）は変えない。
export function createMoveGroup(state, name, memberIds) {
  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  const ids = [];

  for (const id of Array.isArray(memberIds) ? memberIds : []) {
    const part = partsById.get(id);
    if (!part || ids.includes(id)) continue;
    if (part.locked) return null;
    ids.push(id);
  }
  if (ids.length < 2) return null;

  const groups = ensureMoveGroups(state);
  const group = {
    id: `mgroup-${Date.now()}-`
      + Math.random().toString(36).slice(2, 8),
    name: String(name || "").trim().slice(0, 40)
      || `グループ${groups.length + 1}`,
    memberIds: ids,
    visible: true
  };

  groups.push(group);
  state.selectedMoveGroupId = group.id;
  return group;
}

// グループ解除。登録だけ消し、パーツの位置・大きさ・角度は変えない。
export function ungroupMoveGroup(state, groupId) {
  const groups = ensureMoveGroups(state);
  const index = groups.findIndex(group => group.id === groupId);
  if (index === -1) return false;

  groups.splice(index, 1);
  if (state.selectedMoveGroupId === groupId) {
    state.selectedMoveGroupId = null;
  }
  return true;
}

export function setMoveGroupVisible(state, groupId, visible) {
  const group = getMoveGroup(state, groupId);
  if (!group) return false;
  group.visible = Boolean(visible);
  return true;
}

// グループ選択（履歴には入れない）。null で選択解除。
export function selectMoveGroup(state, groupId) {
  ensureMoveGroups(state);
  if (!groupId) {
    state.selectedMoveGroupId = null;
    return null;
  }
  const group = getMoveGroup(state, groupId);
  state.selectedMoveGroupId = group ? group.id : null;
  return group;
}

// --- デフォーマの祖先変換（線形部分だけ） ---

function localLinear(deformer) {
  const rotation = (Number(deformer?.rotation) || 0)
    * Math.PI / 180;
  const scaleX = Number.isFinite(Number(deformer?.scaleX))
    && deformer?.scaleX !== undefined && deformer?.scaleX !== null
    ? Number(deformer.scaleX) : 1;
  const scaleY = Number.isFinite(Number(deformer?.scaleY))
    && deformer?.scaleY !== undefined && deformer?.scaleY !== null
    ? Number(deformer.scaleY) : 1;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  // R * S
  return {
    a: cos * scaleX, b: -sin * scaleY,
    c: sin * scaleX, d: cos * scaleY
  };
}

function multiplyLinear(parent, child) {
  return {
    a: parent.a * child.a + parent.b * child.c,
    b: parent.a * child.b + parent.b * child.d,
    c: parent.c * child.a + parent.d * child.c,
    d: parent.c * child.b + parent.d * child.d
  };
}

// 祖先チェーン（自分は含めない）。循環していたら途中で止める。
function deformerAncestors(deformer, byId) {
  const result = [];
  const seen = new Set([deformer.id]);
  let current = deformer;

  while (current?.parentId && byId.has(current.parentId)
      && !seen.has(current.parentId)) {
    current = byId.get(current.parentId);
    seen.add(current.id);
    result.unshift(current);
  }
  return result;
}

// ワールド差分を、祖先変換の下でのローカル差分に直す
function worldDeltaToLocal(ancestors, dx, dy) {
  let linear = { a: 1, b: 0, c: 0, d: 1 };
  for (const ancestor of ancestors) {
    linear = multiplyLinear(linear, localLinear(ancestor));
  }
  const determinant = linear.a * linear.d - linear.b * linear.c;
  if (!Number.isFinite(determinant)
      || Math.abs(determinant) < 1e-9) {
    return { x: dx, y: dy };
  }
  return {
    x: (linear.d * dx - linear.b * dy) / determinant,
    y: (-linear.c * dx + linear.a * dy) / determinant
  };
}

// グループ移動: メンバー全員に同じ dx/dy を足す。
// 🔒固定中メンバー・非メンバーは動かさない。
// 親子 (parentId) の子は、メンバーでなければ動かさない
// （個別移動の仕様は変えない。グループは登録メンバーだけ）。
export function moveMoveGroupBy(state, groupId, dx, dy) {
  const group = getMoveGroup(state, groupId);
  const result = { movedPartIds: [], skippedLockedIds: [] };
  if (!group || !Number.isFinite(dx) || !Number.isFinite(dy)
      || (dx === 0 && dy === 0)) {
    return result;
  }

  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  const movedIds = new Set();
  const lockedIds = new Set();

  for (const id of group.memberIds) {
    const part = partsById.get(id);
    if (!part) continue;
    if (part.locked) {
      lockedIds.add(id);
      result.skippedLockedIds.push(id);
      continue;
    }
    part.x = (Number(part.x) || 0) + dx;
    part.y = (Number(part.y) || 0) + dy;
    movedIds.add(id);
    result.movedPartIds.push(id);
  }

  if (!movedIds.size) return result;

  // デフォーマ: 動いたパーツに付いたものだけ、関係が壊れない分だけ
  const deformers = state.deformers || [];
  const deformersById = new Map(
    deformers.map(deformer => [deformer.id, deformer]));
  const candidates = deformers.filter(deformer =>
    movedIds.has(deformer.partId));
  const candidateIds = new Set(
    candidates.map(deformer => deformer.id));

  for (const deformer of candidates) {
    const ancestors = deformerAncestors(deformer, deformersById);
    // 祖先も一緒に動くなら、その分でワールド位置は既にずれる。
    // ここで足すと二重移動になるので足さない。
    if (ancestors.some(ancestor => candidateIds.has(ancestor.id))) {
      continue;
    }
    const local = worldDeltaToLocal(ancestors, dx, dy);
    deformer.x = (Number(deformer.x) || 0) + local.x;
    deformer.y = (Number(deformer.y) || 0) + local.y;
    // リセット先も一緒にずらす（戻したときに元の場所へ飛ばない）
    if (Number.isFinite(deformer.originalX)) {
      deformer.originalX += local.x;
    }
    if (Number.isFinite(deformer.originalY)) {
      deformer.originalY += local.y;
    }
  }

  // 🔒固定中メンバーのデフォーマが、動くデフォーマの子孫だと
  // ワールド位置が引っ張られてしまう。打ち消して固定を守る。
  for (const deformer of deformers) {
    if (!lockedIds.has(deformer.partId)) continue;
    const ancestors = deformerAncestors(deformer, deformersById);
    if (!ancestors.some(ancestor => candidateIds.has(ancestor.id))) {
      continue;
    }
    const local = worldDeltaToLocal(ancestors, -dx, -dy);
    deformer.x = (Number(deformer.x) || 0) + local.x;
    deformer.y = (Number(deformer.y) || 0) + local.y;
    if (Number.isFinite(deformer.originalX)) {
      deformer.originalX += local.x;
    }
    if (Number.isFinite(deformer.originalY)) {
      deformer.originalY += local.y;
    }
  }

  if (state.project) state.project.modified = true;
  return result;
}

// --- 作成ダイアログ ---
// recordHistory / onDone は呼び出し側から渡す（循環import回避）。
// 🔒固定中が含まれる場合は警告し、「除いて作る」か「やめる」だけ。
export function openCreateMoveGroupDialog(state, options = {}) {
  if (typeof document === "undefined") return null;

  const memberIds = Array.isArray(options.memberIds)
    ? options.memberIds : [];
  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  const members = memberIds
    .map(id => partsById.get(id))
    .filter(Boolean);
  const locked = members.filter(part => part.locked);
  const unlocked = members.filter(part => !part.locked);

  document.getElementById("moveGroupCreateDialog")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "moveGroupCreateDialog";
  overlay.style.cssText = "position:fixed;inset:0;z-index:99996;"
    + "display:flex;align-items:center;justify-content:center;"
    + "padding:16px;background:rgba(60,30,50,.45)";

  const card = document.createElement("div");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "グループ化");
  card.style.cssText = "width:min(440px,100%);max-height:84dvh;"
    + "overflow-y:auto;background:#fff7fb;color:#333;"
    + "border:1px solid #f3c6dd;border-radius:16px;padding:16px;"
    + "box-shadow:0 8px 32px rgba(0,0,0,.3)";

  const title = document.createElement("div");
  title.textContent = "🧩 グループ化";
  title.style.cssText =
    "font-size:17px;font-weight:700;margin-bottom:6px";

  const note = document.createElement("div");
  note.style.cssText = "font-size:13px;color:#666;margin-bottom:10px";
  note.textContent = members.length < 2
    ? "グループ化には2個以上のパーツを選んでください。"
    : `選んだ${members.length}個を、まとめて移動できる`
      + "グループにします。パーツ自体は結合されません。";

  card.append(title, note);

  if (locked.length) {
    const warning = document.createElement("div");
    warning.style.cssText = "font-size:13px;color:#a33d77;"
      + "background:#ffe3f2;border:1px solid #e7a8d2;"
      + "border-radius:10px;padding:8px 10px;margin-bottom:10px;"
      + "overflow-wrap:anywhere";
    warning.textContent =
      `🔒固定中が${locked.length}個含まれています`
      + `（${locked.map(part => part.name || "パーツ").join("、")}）。`
      + "固定中パーツはグループに入れられません。"
      + "除いて作るか、やめてください。";
    card.appendChild(warning);
  }

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value =
    `グループ${ensureMoveGroups(state).length + 1}`;
  nameInput.setAttribute("aria-label", "グループ名");
  nameInput.style.cssText = "width:100%;min-height:48px;"
    + "box-sizing:border-box;padding:8px 10px;font-size:16px;"
    + "border:1px solid #e7a8d2;border-radius:10px;background:#fff;"
    + "color:#333;margin-bottom:12px";
  card.appendChild(nameInput);

  const actions = document.createElement("div");
  actions.style.cssText =
    "display:flex;flex-direction:column;gap:10px";

  const makeButton = (text, primary) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.style.cssText = "min-height:48px;font-size:15px;"
      + "border-radius:999px;border:1px solid #e7a8d2;"
      + `background:${primary ? "#ff5fd2" : "#fff"};`
      + `color:${primary ? "#fff" : "#333"};`
      + `-webkit-text-fill-color:${primary ? "#fff" : "#333"};`
      + "font-weight:700;touch-action:manipulation";
    return button;
  };

  const close = () => overlay.remove();

  const createButton = makeButton(
    locked.length
      ? `🔒を除いて作る（${unlocked.length}個）`
      : "グループを作る",
    true
  );
  if (unlocked.length < 2) {
    createButton.disabled = true;
    createButton.style.background = "#ccc";
    createButton.style.opacity = "0.6";
    if (locked.length && members.length >= 2) {
      note.textContent +=
        " 除くと2個未満になるので作れません。";
    }
  }
  createButton.addEventListener("click", () => {
    try {
      options.recordHistory?.(state);
      const group = createMoveGroup(
        state,
        nameInput.value,
        unlocked.map(part => part.id)
      );
      if (!group) {
        note.textContent =
          "作れませんでした。2個以上選んでいるか確認してください。";
        return;
      }
      options.recordHistory?.(state);
      close();
      options.onDone?.(group);
    } catch (error) {
      console.error("グループ化に失敗しました:", error);
      note.textContent =
        `作れませんでした（${error?.message || error}）`;
    }
  });

  const cancelButton = makeButton("やめる", false);
  cancelButton.addEventListener("click", () => {
    close();
    options.onCancel?.();
  });

  actions.append(createButton, cancelButton);
  card.appendChild(actions);
  overlay.appendChild(card);
  overlay.addEventListener("pointerdown", event => {
    if (event.target === overlay) close();
  });
  document.body.appendChild(overlay);
  return overlay;
}
