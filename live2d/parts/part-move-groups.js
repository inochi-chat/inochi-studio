// ?v=9000: グループ化＋グループ移動（結合はしない）
// ?v=9100: グループ拡大縮小（等倍率）・回転を末尾に追加
// ?v=9200: グループ選択バーに「🖼 複製して結合」を追加
// ?v=9400: UI整理第2段階。画面下の2バーを「パーツ操作バー」
// 1本に統合（末尾。処理本体・保存形式・Undo仕様は無変更）
// （合成・プレビューは part-duplicate-merge.js。元は消さない）

import {
  openDuplicateMergeDialog
} from "./part-duplicate-merge.js?v=10100";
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

// ============================================================
// ?v=9100: グループ拡大縮小（等倍率のみ）・回転
//
// 第2段階と同じ直接焼き込み方式。永続的な親変換は持たず、
// 各メンバーの x/y・scaleX/scaleY・rotation を書き換える。
// 保存形式・メンバーIDは変えない（Chat側の解釈も不要）。
//
// 座標式は描画の正 render-utils.js partPointToScreen と同じ:
//   ワールド = (x + pivotX, y + pivotY)
//     + R(rotation) · [ (anchor − pivot)
//                       + (scaleX, scaleY) ⊙ (p − anchor) ]
// （zoom/pan・物理オフセットは除く。anchor/pivot は割合）
// パーツ中心の移動先をグループ中心まわりの回転・等倍率で決め、
// この式を逆算して x/y を決めるので、anchor/pivot が中心でない
// パーツ（口・目・頭）でもずれない。
//
// - 縦横別倍率はしない（回転パーツでせん断になり表せない）。
// - scaleX が負の反転パーツは符号を保ったまま倍率を掛ける。
// - メッシュ頂点・ワープ格子・塗りはローカル座標なので触らない。
// - デフォーマは「祖先が一緒に変換されない最上位のもの」だけ
//   変換する（子孫は祖先の変換で一緒に動く＝二重変換回避）。
//   祖先が変換されない場合は祖先の線形変換の逆変換を通す。
// - 🔒固定メンバーを含むグループは、形が崩れるため拡縮・回転
//   自体を止めて理由を返す（移動は従来仕様のまま）。
// - スライダー連動 (bindings) の出力は絶対値なので、変換に
//   合わせて出力範囲も一緒に変換する。しないと自動モーション
//   再生時に回転・大きさ・位置が変換前に戻って見える。
// ============================================================

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function partSizeOf(part) {
  return {
    width: part.width || part.image?.naturalWidth
      || part.image?.width || 0,
    height: part.height || part.image?.naturalHeight
      || part.image?.height || 0
  };
}

// パーツ変換のスナップショット（操作開始時点の値だけを使う）
function snapshotPartTransform(part) {
  const size = partSizeOf(part);
  return {
    id: part.id,
    x: finiteOr(part.x, 0),
    y: finiteOr(part.y, 0),
    rotation: finiteOr(part.rotation, 0),
    scaleX: part.scaleX === undefined || part.scaleX === null
      ? 1 : finiteOr(part.scaleX, 1),
    scaleY: part.scaleY === undefined || part.scaleY === null
      ? 1 : finiteOr(part.scaleY, 1),
    width: size.width,
    height: size.height,
    anchorX: Number.isFinite(part.anchorX) ? part.anchorX : 0.5,
    anchorY: Number.isFinite(part.anchorY) ? part.anchorY : 0.5,
    pivotX: Number.isFinite(part.pivotX) ? part.pivotX
      : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5),
    pivotY: Number.isFinite(part.pivotY) ? part.pivotY
      : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5)
  };
}

// 描画式そのまま（zoom/pan・物理オフセットなし）
function snapshotPointToWorld(snap, localX, localY) {
  const anchorX = snap.width * snap.anchorX;
  const anchorY = snap.height * snap.anchorY;
  const pivotX = snap.width * snap.pivotX;
  const pivotY = snap.height * snap.pivotY;
  const dx = anchorX - pivotX + (localX - anchorX) * snap.scaleX;
  const dy = anchorY - pivotY + (localY - anchorY) * snap.scaleY;
  const angle = snap.rotation * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: snap.x + pivotX + dx * cos - dy * sin,
    y: snap.y + pivotY + dx * sin + dy * cos
  };
}

function snapshotCenter(snap) {
  return snapshotPointToWorld(
    snap, snap.width / 2, snap.height / 2);
}

// 新しい中心・角度・倍率になるよう描画式を逆算して x/y を決める
function solvePartXY(snap, center, rotation, scaleX, scaleY) {
  const anchorX = snap.width * snap.anchorX;
  const anchorY = snap.height * snap.anchorY;
  const pivotX = snap.width * snap.pivotX;
  const pivotY = snap.height * snap.pivotY;
  const dx = anchorX - pivotX
    + (snap.width / 2 - anchorX) * scaleX;
  const dy = anchorY - pivotY
    + (snap.height / 2 - anchorY) * scaleY;
  const angle = rotation * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: center.x - pivotX - (dx * cos - dy * sin),
    y: center.y - pivotY - (dx * sin + dy * cos)
  };
}

// グループ中心＝メンバー四隅の外接矩形の中心（ワールド座標）
export function getMoveGroupCenter(state, groupId) {
  const group = getMoveGroup(state, groupId);
  if (!group) return null;
  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  let minX = Infinity, minY = Infinity;
  let maxX = -Infinity, maxY = -Infinity;
  let found = false;

  for (const id of group.memberIds) {
    const part = partsById.get(id);
    if (!part) continue;
    const snap = snapshotPartTransform(part);
    const corners = [
      [0, 0], [snap.width, 0],
      [snap.width, snap.height], [0, snap.height]
    ];
    for (const [lx, ly] of corners) {
      const point = snapshotPointToWorld(snap, lx, ly);
      if (!Number.isFinite(point.x)
          || !Number.isFinite(point.y)) continue;
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
      found = true;
    }
  }
  if (!found) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

// 拡縮・回転できない理由（できれば null）。UI表示にも使う。
export function moveGroupTransformBlockReason(state, groupId) {
  const group = getMoveGroup(state, groupId);
  if (!group) return "グループが見つかりません。";
  if (!group.memberIds.length) {
    return "グループにパーツがありません。";
  }
  if (group.visible === false) {
    return `「${group.name}」は非表示中なので`
      + "大きさ・回転を変えられません。表示に戻してください。";
  }
  if (state.soloLock) {
    return "🔒選択中だけ編集がONのため、"
      + "グループの大きさ・回転は変えられません。";
  }
  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  const locked = group.memberIds
    .map(id => partsById.get(id))
    .filter(part => part && part.locked);
  if (locked.length) {
    return "🔒固定中パーツ（"
      + locked.map(part => part.name || "パーツ").join("、")
      + "）を含むため、大きさ・回転は変えられません。"
      + "固定を外すか、グループから外してください。";
  }
  // 🔒固定中の非メンバーのデフォーマが、変換される
  // デフォーマの子孫だと引っ張られてしまうので止める。
  const memberIds = new Set(group.memberIds);
  const deformers = state.deformers || [];
  const deformersById = new Map(
    deformers.map(deformer => [deformer.id, deformer]));
  const candidateIds = new Set(deformers
    .filter(deformer => memberIds.has(deformer.partId))
    .map(deformer => deformer.id));
  for (const deformer of deformers) {
    const owner = partsById.get(deformer.partId);
    if (!owner || !owner.locked || memberIds.has(owner.id)) {
      continue;
    }
    const ancestors = deformerAncestors(deformer, deformersById);
    if (ancestors.some(ancestor => candidateIds.has(ancestor.id))) {
      return "🔒固定中パーツ（"
        + (owner.name || "パーツ")
        + "）がこのグループのデフォーマに付いているため、"
        + "大きさ・回転は変えられません。";
    }
  }
  return null;
}

// 祖先チェーン全体のアフィン変換（線形＋平行移動）。
// ancestors はルート側から順（deformerAncestors の戻り値）。
function ancestorAffine(ancestors) {
  let linear = { a: 1, b: 0, c: 0, d: 1 };
  let tx = 0, ty = 0;
  for (const ancestor of ancestors) {
    // ここまでの合成の内側に ancestor を足す:
    // world = L·(t_ancestor + L_ancestor·p) + t
    const local = localLinear(ancestor);
    const ax = finiteOr(ancestor.x, 0);
    const ay = finiteOr(ancestor.y, 0);
    tx += linear.a * ax + linear.b * ay;
    ty += linear.c * ax + linear.d * ay;
    linear = multiplyLinear(linear, local);
  }
  return { linear, tx, ty };
}

function applyAffine(affine, x, y) {
  return {
    x: affine.tx + affine.linear.a * x + affine.linear.b * y,
    y: affine.ty + affine.linear.c * x + affine.linear.d * y
  };
}

function invertAffinePoint(affine, x, y) {
  const { a, b, c, d } = affine.linear;
  const determinant = a * d - b * c;
  if (!Number.isFinite(determinant)
      || Math.abs(determinant) < 1e-9) {
    return null;
  }
  const dx = x - affine.tx;
  const dy = y - affine.ty;
  return {
    x: (d * dx - b * dy) / determinant,
    y: (-c * dx + a * dy) / determinant
  };
}

// 操作開始: 中心と開始時点の状態を固定する。
// できない場合は { error: 理由 } を返す（何も変えない）。
export function beginMoveGroupTransform(state, groupId) {
  const reason = moveGroupTransformBlockReason(state, groupId);
  if (reason) return { error: reason };

  const group = getMoveGroup(state, groupId);
  const center = getMoveGroupCenter(state, groupId);
  if (!center) {
    return { error: "グループの中心を計算できませんでした。" };
  }

  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  const members = group.memberIds
    .map(id => partsById.get(id))
    .filter(Boolean)
    .map(snapshotPartTransform);
  if (!members.length) {
    return { error: "グループにパーツがありません。" };
  }

  // デフォーマ: メンバーに付いたもののうち最上位だけ
  const memberIds = new Set(members.map(snap => snap.id));
  const deformers = state.deformers || [];
  const deformersById = new Map(
    deformers.map(deformer => [deformer.id, deformer]));
  const candidates = deformers.filter(deformer =>
    memberIds.has(deformer.partId));
  const candidateIds = new Set(
    candidates.map(deformer => deformer.id));
  const deformerSnaps = [];
  for (const deformer of candidates) {
    const ancestors = deformerAncestors(deformer, deformersById);
    if (ancestors.some(ancestor => candidateIds.has(ancestor.id))) {
      continue; // 祖先の変換で一緒に動く（二重変換回避）
    }
    deformerSnaps.push({
      id: deformer.id,
      x: finiteOr(deformer.x, 0),
      y: finiteOr(deformer.y, 0),
      rotation: finiteOr(deformer.rotation, 0),
      scaleX: deformer.scaleX === undefined
        || deformer.scaleX === null
        ? 1 : finiteOr(deformer.scaleX, 1),
      scaleY: deformer.scaleY === undefined
        || deformer.scaleY === null
        ? 1 : finiteOr(deformer.scaleY, 1),
      originalX: Number.isFinite(deformer.originalX)
        ? deformer.originalX : null,
      originalY: Number.isFinite(deformer.originalY)
        ? deformer.originalY : null,
      ancestors: ancestors.map(ancestor => ({
        x: finiteOr(ancestor.x, 0),
        y: finiteOr(ancestor.y, 0),
        rotation: finiteOr(ancestor.rotation, 0),
        scaleX: ancestor.scaleX === undefined
          || ancestor.scaleX === null
          ? 1 : finiteOr(ancestor.scaleX, 1),
        scaleY: ancestor.scaleY === undefined
          || ancestor.scaleY === null
          ? 1 : finiteOr(ancestor.scaleY, 1)
      }))
    });
  }

  // スライダー連動の出力範囲（絶対値）も一緒に変換する
  const bindingSnaps = [];
  for (const binding of state.bindings || []) {
    if (!memberIds.has(binding.targetId)) continue;
    if (!["rotation", "scaleX", "scaleY", "x", "y"]
        .includes(binding.property)) continue;
    if (!Number.isFinite(binding.outputMin)
        || !Number.isFinite(binding.outputMax)) continue;
    bindingSnaps.push({
      id: binding.id,
      partId: binding.targetId,
      property: binding.property,
      outputMin: binding.outputMin,
      outputMax: binding.outputMax
    });
  }

  return {
    groupId,
    center,
    members,
    deformers: deformerSnaps,
    bindings: bindingSnaps
  };
}

// 開始時点の状態から、倍率 k（等倍率）と角度 θ（度）を適用する。
// 何度呼んでも開始時点から計算し直すので累積誤差が出ない。
// 非有限値・異常な倍率/角度は適用せず false を返す。
export function applyMoveGroupTransform(state, session, k, thetaDeg) {
  if (!session || session.error) return false;
  if (!Number.isFinite(k) || !Number.isFinite(thetaDeg)) {
    return false;
  }
  if (k < 0.1 || k > 5 || Math.abs(thetaDeg) > 360) return false;

  const group = getMoveGroup(state, session.groupId);
  if (!group) return false;
  // 操作中に固定された等、条件が変わったら適用しない
  if (moveGroupTransformBlockReason(state, session.groupId)) {
    return false;
  }

  const theta = thetaDeg * Math.PI / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const center = session.center;
  const transformPoint = point => {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    return {
      x: center.x + k * (dx * cos - dy * sin),
      y: center.y + k * (dx * sin + dy * cos)
    };
  };

  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part]));
  const snapById = new Map(
    session.members.map(snap => [snap.id, snap]));
  const solvedById = new Map();

  // まず全員の新しい値を計算し、全部有限なときだけ書き込む
  const partWrites = [];
  for (const snap of session.members) {
    const part = partsById.get(snap.id);
    if (!part) continue;
    const newCenter = transformPoint(snapshotCenter(snap));
    const rotation = snap.rotation + thetaDeg;
    const scaleX = snap.scaleX * k; // 反転の符号は保持
    const scaleY = snap.scaleY * k;
    const xy = solvePartXY(snap, newCenter, rotation, scaleX, scaleY);
    if (![xy.x, xy.y, rotation, scaleX, scaleY]
        .every(Number.isFinite)) {
      return false;
    }
    solvedById.set(snap.id, { xy, rotation, scaleX, scaleY });
    partWrites.push({ part, xy, rotation, scaleX, scaleY });
  }
  if (!partWrites.length) return false;

  const deformersById = new Map(
    (state.deformers || []).map(deformer => [deformer.id, deformer]));
  const deformerWrites = [];
  for (const snap of session.deformers) {
    const deformer = deformersById.get(snap.id);
    if (!deformer) continue;
    const affine = ancestorAffine(snap.ancestors);
    const world = applyAffine(affine, snap.x, snap.y);
    const moved = transformPoint(world);
    const local = invertAffinePoint(affine, moved.x, moved.y);
    if (!local) return false;
    let original = null;
    if (snap.originalX !== null && snap.originalY !== null) {
      const originalWorld = applyAffine(
        affine, snap.originalX, snap.originalY);
      const originalMoved = transformPoint(originalWorld);
      original = invertAffinePoint(
        affine, originalMoved.x, originalMoved.y);
      if (!original) return false;
    }
    const rotation = snap.rotation + thetaDeg;
    const scaleX = snap.scaleX * k;
    const scaleY = snap.scaleY * k;
    if (![local.x, local.y, rotation, scaleX, scaleY]
        .every(Number.isFinite)) {
      return false;
    }
    deformerWrites.push({
      deformer, local, rotation, scaleX, scaleY, original
    });
  }

  // 連動の出力範囲も同じ変換を通す
  const bindingsById = new Map(
    (state.bindings || []).map(binding => [binding.id, binding]));
  const bindingWrites = [];
  for (const snap of session.bindings) {
    const binding = bindingsById.get(snap.id);
    const partSnap = snapById.get(snap.partId);
    const solved = solvedById.get(snap.partId);
    if (!binding || !partSnap || !solved) continue;
    const convert = value => {
      if (snap.property === "rotation") return value + thetaDeg;
      if (snap.property === "scaleX"
          || snap.property === "scaleY") {
        return value * k;
      }
      // x / y: その値だったときのパーツ中心を変換し、
      // 変換後の中心になる x（または y）を逆算する
      const hypothetical = { ...partSnap };
      hypothetical[snap.property] = value;
      const movedCenter = transformPoint(
        snapshotCenter(hypothetical));
      const xy = solvePartXY(
        partSnap, movedCenter,
        solved.rotation, solved.scaleX, solved.scaleY);
      return snap.property === "x" ? xy.x : xy.y;
    };
    const outputMin = convert(snap.outputMin);
    const outputMax = convert(snap.outputMax);
    if (!Number.isFinite(outputMin)
        || !Number.isFinite(outputMax)) {
      return false;
    }
    bindingWrites.push({ binding, outputMin, outputMax });
  }

  for (const write of partWrites) {
    write.part.x = write.xy.x;
    write.part.y = write.xy.y;
    write.part.rotation = write.rotation;
    write.part.scaleX = write.scaleX;
    write.part.scaleY = write.scaleY;
  }
  for (const write of deformerWrites) {
    write.deformer.x = write.local.x;
    write.deformer.y = write.local.y;
    write.deformer.rotation = write.rotation;
    write.deformer.scaleX = write.scaleX;
    write.deformer.scaleY = write.scaleY;
    if (write.original) {
      write.deformer.originalX = write.original.x;
      write.deformer.originalY = write.original.y;
    }
  }
  for (const write of bindingWrites) {
    write.binding.outputMin = write.outputMin;
    write.binding.outputMax = write.outputMax;
  }

  if (state.project) state.project.modified = true;
  return true;
}

// 1回だけ変換する便利関数（テスト・将来のボタン用）
export function transformMoveGroup(state, groupId, k, thetaDeg) {
  const session = beginMoveGroupTransform(state, groupId);
  if (session.error) return session;
  const ok = applyMoveGroupTransform(state, session, k, thetaDeg);
  return ok ? { ok: true } : { error: "変換を適用できませんでした。" };
}

// --- 画面下のパーツ操作バー（?v=9400 UI整理第2段階） ---
// 以前の「複数選択バー」と「グループ選択（大きさ・回転）バー」を
// 1本に統合した。表示は状態で切り替えるだけで、処理本体
// （グループ化・複製して結合・移動・拡縮回転・解除・表示切替）は
// 既存のものをそのまま呼ぶ。保存形式・Undo仕様は変えない。
//
// 優先順位（従来仕様のまま）: 複数選択モード中は複数選択用の
// 内容を出し、グループ選択は解除せず残す。モードを抜けると
// グループ用の内容に戻る。どちらも無ければバー自体を消す。
// recordHistory は呼び出し側から渡す（循環import回避）。
let transformBarRecordHistory = null;
let transformBarSession = null;

// 複数選択中のID（消えたパーツは取り除く）。
// part-multiselect.js の getMultiSelectedIds と同じ扱いだが、
// 循環importを避けるためここでは state を直接読む。
function operationBarMultiIds(state) {
  if (!Array.isArray(state.multiSelectedPartIds)) {
    state.multiSelectedPartIds = [];
  }
  const alive = new Set((state.parts || []).map(part => part.id));
  state.multiSelectedPartIds =
    state.multiSelectedPartIds.filter(id => alive.has(id));
  return state.multiSelectedPartIds;
}

function operationBarButton(text, color, border) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.style.cssText =
    "min-height:44px;padding:0 12px;font-size:14px;"
    + "font-weight:700;border-radius:999px;white-space:nowrap;"
    + `border:1px solid ${border};background:#fff;color:${color};`
    + `-webkit-text-fill-color:${color};`
    + "touch-action:manipulation";
  return button;
}

function buildPartOperationBar(state) {
  const bar = document.createElement("div");
  bar.id = "partOperationBar";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "パーツ操作バー");
  bar.style.cssText =
    "position:fixed;left:50%;transform:translateX(-50%);"
    + "bottom:calc(12px + env(safe-area-inset-bottom, 0px));"
    + "z-index:9990;display:flex;flex-direction:column;gap:2px;"
    + "width:min(440px,calc(100vw - 16px));"
    + "padding:8px 12px;box-sizing:border-box;color:#333;"
    + "border-radius:16px;box-shadow:0 6px 24px rgba(0,0,0,.3)";

  const needHistory = () => {
    if (transformBarRecordHistory) return true;
    alert("履歴の準備ができていないため操作できません。"
      + "画面を再読み込みしてください。");
    return false;
  };
  const refreshAll = () => {
    refreshPartOperationBar(state, {
      recordHistory: transformBarRecordHistory
    });
    state.refreshPartList?.();
    state.requestRender?.();
  };

  // ===== 複数選択中 =====
  const multiSection = document.createElement("div");
  multiSection.id = "partOperationMulti";
  multiSection.style.cssText =
    "display:flex;align-items:center;gap:8px;flex-wrap:wrap;"
    + "justify-content:center";

  const multiLabel = document.createElement("span");
  multiLabel.id = "partOperationMultiLabel";
  multiLabel.style.cssText =
    "font-size:14px;font-weight:700;white-space:nowrap;"
    + "padding:0 4px";

  const groupButton = operationBarButton(
    "🧩 グループ化", "#a33d77", "#e7a8d2");
  groupButton.id = "moveGroupCreateButton";
  groupButton.addEventListener("click", () => {
    try {
      if (!needHistory()) return;
      openCreateMoveGroupDialog(state, {
        memberIds: [...operationBarMultiIds(state)],
        recordHistory: transformBarRecordHistory,
        onDone: () => {
          // 作ったら複数選択を抜けて、そのままグループを
          // ドラッグで動かせる状態にする（選択一覧は残る）
          state.multiSelectMode = false;
          refreshAll();
        }
      });
    } catch (error) {
      console.error("グループ化を開けませんでした:", error);
      alert(`グループ化を開けませんでした（${error?.message || error}）`);
    }
  });

  const multiMergeButton = operationBarButton(
    "🖼 複製して結合", "#a33d77", "#e7a8d2");
  multiMergeButton.id = "duplicateMergeButton";
  multiMergeButton.addEventListener("click", () => {
    try {
      if (!needHistory()) return;
      openDuplicateMergeDialog(state, {
        ids: [...operationBarMultiIds(state)],
        recordHistory: transformBarRecordHistory,
        onDone: () => {
          state.multiSelectMode = false;
          refreshAll();
        }
      });
    } catch (error) {
      console.error("複製して結合を開けませんでした:", error);
      alert(`複製して結合を開けませんでした（${error?.message || error}）`);
    }
  });

  const multiClearButton = operationBarButton(
    "選択解除", "#a33d77", "#e7a8d2");
  multiClearButton.addEventListener("click", () => {
    state.multiSelectedPartIds = [];
    refreshAll();
  });

  const endButton = operationBarButton(
    "終了", "#fff", "#ff5fd2");
  endButton.style.background = "#ff5fd2";
  endButton.addEventListener("click", () => {
    // モードを抜けても選択一覧は残す（従来仕様）
    state.multiSelectMode = false;
    refreshAll();
  });

  multiSection.append(multiLabel, groupButton, multiMergeButton,
    multiClearButton, endButton);
  bar.appendChild(multiSection);

  // ===== グループ選択中 =====
  const groupSection = document.createElement("div");
  groupSection.id = "partOperationGroup";
  groupSection.style.cssText =
    "display:flex;flex-direction:column;gap:2px";

  const title = document.createElement("div");
  title.id = "moveGroupTransformTitle";
  title.style.cssText =
    "font-size:14px;font-weight:700;color:#006b78;"
    + "white-space:nowrap;overflow:hidden;"
    + "text-overflow:ellipsis";
  groupSection.appendChild(title);

  const guidance = document.createElement("div");
  guidance.id = "partOperationGroupGuidance";
  guidance.style.cssText = "font-size:12px;color:#006b78";
  groupSection.appendChild(guidance);

  const reason = document.createElement("div");
  reason.id = "moveGroupTransformReason";
  reason.style.cssText =
    "font-size:12px;color:#a33d77;overflow-wrap:anywhere";
  groupSection.appendChild(reason);

  const makeSliderRow = (id, labelText, min, max, centerValue) => {
    const row = document.createElement("label");
    row.style.cssText =
      "display:flex;align-items:center;gap:8px;"
      + "min-height:44px;font-size:14px;font-weight:700";
    const label = document.createElement("span");
    label.textContent = labelText;
    label.style.cssText = "flex:0 0 auto";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.id = id;
    slider.min = String(min);
    slider.max = String(max);
    slider.step = "1";
    slider.value = String(centerValue);
    slider.setAttribute("aria-label", labelText);
    slider.style.cssText =
      "flex:1;min-width:0;height:44px;touch-action:pan-y";
    const value = document.createElement("span");
    value.id = `${id}Value`;
    value.style.cssText =
      "flex:0 0 52px;text-align:right;"
      + "font-variant-numeric:tabular-nums";
    row.append(label, slider, value);
    groupSection.appendChild(row);
    return slider;
  };

  const sizeSlider = makeSliderRow(
    "moveGroupSizeSlider", "大きさ", 50, 200, 100);
  const rotateSlider = makeSliderRow(
    "moveGroupRotateSlider", "回転", -180, 180, 0);

  const showValues = () => {
    const sizeValue = bar.querySelector(
      "#moveGroupSizeSliderValue");
    const rotateValue = bar.querySelector(
      "#moveGroupRotateSliderValue");
    if (sizeValue) {
      sizeValue.textContent = `${sizeSlider.value}%`;
    }
    if (rotateValue) {
      rotateValue.textContent = `${rotateSlider.value}°`;
    }
  };

  const sayReason = text => {
    const reasonEl = bar.querySelector(
      "#moveGroupTransformReason");
    if (reasonEl) reasonEl.textContent = text || "";
    if (text && state.editorStatus) {
      state.editorStatus.textContent = text;
    }
  };

  const startSession = () => {
    if (transformBarSession) return true;
    const selected = getSelectedMoveGroup(state);
    if (!selected) return false;
    const session = beginMoveGroupTransform(state, selected.id);
    if (session.error) {
      sayReason(session.error);
      return false;
    }
    sayReason("");
    // 操作前の状態を履歴に1件（確定時に操作後も1件）
    transformBarRecordHistory?.(state);
    transformBarSession = session;
    return true;
  };

  const applyFromSliders = () => {
    showValues();
    if (!startSession()) return;
    const k = Number(sizeSlider.value) / 100;
    const theta = Number(rotateSlider.value);
    if (!applyMoveGroupTransform(
        state, transformBarSession, k, theta)) {
      sayReason(moveGroupTransformBlockReason(
        state, transformBarSession.groupId)
        || "変換を適用できませんでした。");
      return;
    }
    state.requestRender?.();
  };

  const finishSession = (revert) => {
    if (!transformBarSession) {
      sizeSlider.value = "100";
      rotateSlider.value = "0";
      showValues();
      return;
    }
    if (revert) {
      applyMoveGroupTransform(state, transformBarSession, 1, 0);
    }
    const changed = !revert
      && (Number(sizeSlider.value) !== 100
        || Number(rotateSlider.value) !== 0);
    // 確定: 操作後の状態を履歴に1件
    // （無変更なら同一スナップショットとして自動で除去される）
    transformBarRecordHistory?.(state);
    transformBarSession = null;
    sizeSlider.value = "100";
    rotateSlider.value = "0";
    showValues();
    if (changed) state.refreshPartList?.();
    state.requestRender?.();
  };

  for (const slider of [sizeSlider, rotateSlider]) {
    slider.addEventListener("pointerdown", () => {
      startSession();
    });
    slider.addEventListener("input", applyFromSliders);
    slider.addEventListener("change", () => finishSession(false));
    slider.addEventListener("pointercancel",
      () => finishSession(true));
  }

  // グループの見た目を1枚に複製（元パーツは消さない）
  const mergeButton = document.createElement("button");
  mergeButton.type = "button";
  mergeButton.id = "moveGroupDuplicateMergeButton";
  mergeButton.textContent = "🖼 複製して結合";
  mergeButton.title =
    "グループの見た目を1枚に複製します（元は消えません）";
  mergeButton.style.cssText =
    "min-height:48px;margin-top:4px;font-size:15px;"
    + "font-weight:800;border-radius:12px;"
    + "border:1px solid #00b8c9;background:#fff;color:#006b78;"
    + "-webkit-text-fill-color:#006b78;touch-action:manipulation";
  mergeButton.addEventListener("click", () => {
    try {
      const selected = getSelectedMoveGroup(state);
      if (!selected) {
        alert("グループが選択されていません。");
        return;
      }
      if (!needHistory()) return;
      openDuplicateMergeDialog(state, {
        ids: [...selected.memberIds],
        group: selected,
        recordHistory: transformBarRecordHistory,
        onDone: () => refreshAll()
      });
    } catch (error) {
      console.error("複製して結合を開けませんでした:", error);
      alert(`複製して結合を開けませんでした（${error?.message || error}）`);
    }
  });
  groupSection.appendChild(mergeButton);

  const groupActions = document.createElement("div");
  groupActions.style.cssText =
    "display:flex;gap:8px;flex-wrap:wrap;justify-content:center;"
    + "margin-top:6px";

  const visibilityButton = operationBarButton(
    "👁 表示", "#006b78", "#7fd4de");
  visibilityButton.id = "partOperationGroupVisibility";
  visibilityButton.title =
    "グループ全体の表示を切り替えます"
    + "（パーツ個別の表示設定は変わりません）";
  visibilityButton.addEventListener("click", () => {
    try {
      const selected = getSelectedMoveGroup(state);
      if (!selected) {
        alert("グループが選択されていません。");
        return;
      }
      if (!needHistory()) return;
      transformBarRecordHistory(state);
      setMoveGroupVisible(
        state, selected.id, selected.visible === false);
      transformBarRecordHistory(state);
      refreshAll();
    } catch (error) {
      console.error("表示切替に失敗しました:", error);
      alert(`表示切替に失敗しました（${error?.message || error}）`);
    }
  });

  const ungroupButton = operationBarButton(
    "グループ解除", "#a33d77", "#e7a8d2");
  ungroupButton.title =
    "グループ登録だけ消します（位置・大きさ・角度はそのまま）";
  ungroupButton.addEventListener("click", () => {
    try {
      const selected = getSelectedMoveGroup(state);
      if (!selected) {
        alert("グループが選択されていません。");
        return;
      }
      if (!window.confirm(
        `「${selected.name}」のグループを解除しますか？\n`
        + "パーツの位置・大きさ・角度は変わりません。"
      )) {
        return;
      }
      if (!needHistory()) return;
      transformBarRecordHistory(state);
      ungroupMoveGroup(state, selected.id);
      transformBarRecordHistory(state);
      refreshAll();
    } catch (error) {
      console.error("グループ解除に失敗しました:", error);
      alert(`グループ解除に失敗しました（${error?.message || error}）`);
    }
  });

  const deselectButton = operationBarButton(
    "選択解除", "#006b78", "#7fd4de");
  deselectButton.title = "グループ選択を解除します（履歴には入りません）";
  deselectButton.addEventListener("click", () => {
    selectMoveGroup(state, null);
    refreshAll();
  });

  groupActions.append(visibilityButton, ungroupButton,
    deselectButton);
  groupSection.appendChild(groupActions);
  bar.appendChild(groupSection);

  document.body.appendChild(bar);
  showValues();
  return bar;
}

export function refreshPartOperationBar(state, options = {}) {
  if (typeof document === "undefined") return;
  if (options.recordHistory) {
    transformBarRecordHistory = options.recordHistory;
  }

  // 旧バーの残骸があれば消す（版をまたいだ表示の二重化防止）
  document.getElementById("multiSelectBar")?.remove();
  document.getElementById("moveGroupTransformBar")?.remove();

  const multiMode = state.multiSelectMode === true;
  const group = multiMode ? null : getSelectedMoveGroup(state);
  let bar = document.getElementById("partOperationBar");

  if (!multiMode && !group) {
    bar?.remove();
    transformBarSession = null;
    return;
  }

  if (!bar) bar = buildPartOperationBar(state);

  const multiSection = bar.querySelector("#partOperationMulti");
  const groupSection = bar.querySelector("#partOperationGroup");
  if (multiSection) {
    multiSection.style.display = multiMode ? "flex" : "none";
  }
  if (groupSection) {
    groupSection.style.display = multiMode ? "none" : "flex";
  }
  bar.style.background = multiMode ? "#fff7fb" : "#f2fdff";
  bar.style.border = multiMode
    ? "2px solid #ff5fd2" : "2px solid #00b8c9";

  if (multiMode) {
    // グループ用スライダーの操作途中ならセッションを畳む
    // （従来も複数選択モード中はグループバーを消していた）
    transformBarSession = null;
    const count = operationBarMultiIds(state).length;
    const label = bar.querySelector("#partOperationMultiLabel");
    if (label) {
      label.textContent = `☑ 複数選択中：${count}個`;
    }
    const groupButton = bar.querySelector("#moveGroupCreateButton");
    if (groupButton) {
      groupButton.disabled = count < 2;
      groupButton.style.opacity = count < 2 ? "0.5" : "1";
      groupButton.title = count < 2
        ? "2個以上選ぶとグループ化できます"
        : "選んだパーツをまとめて移動できるグループにします";
    }
    const mergeButton = bar.querySelector("#duplicateMergeButton");
    if (mergeButton) {
      mergeButton.disabled = count < 2;
      mergeButton.style.opacity = count < 2 ? "0.5" : "1";
      mergeButton.title = count < 2
        ? "2個以上選ぶと複製して結合できます"
        : "選んだパーツの見た目を1枚に複製します（元は消えません）";
    }
    return;
  }

  const title = bar.querySelector("#moveGroupTransformTitle");
  if (title) {
    title.textContent =
      `🧩 ${group.name}（${group.memberIds.length}個）`
      + " 大きさ・回転";
  }
  const guidance = bar.querySelector(
    "#partOperationGroupGuidance");
  if (guidance) {
    guidance.textContent = group.visible === false
      ? "非表示中です。「👁 表示」に戻すとドラッグで動かせます。"
      : "キャンバスでメンバーをドラッグすると全員一緒に"
        + "動きます（🔒固定中メンバーは動きません）。";
  }
  const visibilityButton = bar.querySelector(
    "#partOperationGroupVisibility");
  if (visibilityButton) {
    visibilityButton.textContent =
      group.visible === false ? "👁 表示" : "🚫 非表示";
  }
  const reasonText = moveGroupTransformBlockReason(state, group.id);
  const reasonEl = bar.querySelector("#moveGroupTransformReason");
  if (reasonEl && !transformBarSession) {
    reasonEl.textContent = reasonText || "";
  }
  for (const id of ["moveGroupSizeSlider", "moveGroupRotateSlider"]) {
    const slider = bar.querySelector(`#${id}`);
    if (slider) {
      slider.disabled = Boolean(reasonText);
      slider.style.opacity = reasonText ? "0.5" : "1";
    }
  }
}

// 従来の入口名はそのまま残す（呼び出し側は無変更）。
// どちらも同じ「パーツ操作バー」を状態に合わせて更新する。
export function refreshMoveGroupTransformBar(state, options = {}) {
  refreshPartOperationBar(state, options);
}
