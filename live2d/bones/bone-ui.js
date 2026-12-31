// ボーン Stage 1/2: 🦴骨ツール（配置・FK回転・パネル・オーバーレイ描画）
// 「✏️置く」はレスト姿勢の配置編集、「🔄回す」は角度だけを変える。
// レスト座標は回転で書き換えない。パーツはまだ曲がらない。
import {
  ensureBones,
  createBone,
  canSetBoneParent,
  deleteBone,
  moveBoneJoint,
  findBoneJointAt,
  findBoneAt,
  boneChildren,
  boneDescendantIds,
  computeBonePoses,
  wrapBoneAngle,
  setBoneRotation
} from "./bone-model.js?v=11300";
import { recordHistory } from "../core/history-manager.js?v=10100";

const SNAP_SCREEN_PX = 28;
const JOINT_SCREEN_PX = 24;
const LINE_SCREEN_PX = 22;

function editor(state) {
  if (!state.boneEditor) {
    state.boneEditor = {
      placing: false,
      root: null,
      parentId: null,
      ready: false, // Stage 1新版確認完了まで fail-closed
      rotateReady: false, // Stage 2マーカー確認完了まで回転だけ fail-closed
      mode: "place",
      rotateStart: null,
      sliderSession: null,
      confirmDeleteId: null
    };
  }
  // 旧版で作られた編集状態にも不足項目を補う（保存対象ではない）。
  const boneEditor = state.boneEditor;
  if (boneEditor.mode !== "rotate") boneEditor.mode = "place";
  if (boneEditor.rotateReady === undefined) boneEditor.rotateReady = false;
  if (boneEditor.rotateStart === undefined) boneEditor.rotateStart = null;
  if (boneEditor.sliderSession === undefined) boneEditor.sliderSession = null;
  return boneEditor;
}

function selectedBone(state) {
  return ensureBones(state).find(bone => bone.id === state.selectedBoneId) || null;
}

export function drawBones(state, context) {
  if (state.activeTool !== "bone") return;
  const bones = Array.isArray(state.bones) ? state.bones : [];
  const zoom = state.zoom || 1;
  const panX = state.panX || 0;
  const panY = state.panY || 0;
  const toScreen = (x, y) => ({ x: x * zoom + panX, y: y * zoom + panY });
  // 回すモードだけポーズ表示。置くモードは常にレスト表示。
  const poses = state.boneEditor?.mode === "rotate"
    ? computeBonePoses(bones)
    : null;

  context.save();
  for (const bone of bones) {
    const pose = poses?.get(bone.id);
    const root = toScreen(pose ? pose.rootX : bone.x, pose ? pose.rootY : bone.y);
    const tip = toScreen(pose ? pose.tipX : bone.tipX, pose ? pose.tipY : bone.tipY);
    const selected = bone.id === state.selectedBoneId;
    const color = bone.locked ? "#888888" : selected ? "#ff4d8d" : "#1faa59";
    context.globalAlpha = bone.visible === false ? 0.3 : 0.9;

    const dx = tip.x - root.x;
    const dy = tip.y - root.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const half = selected ? 7 : 5.5;

    context.beginPath();
    context.moveTo(root.x + nx * half, root.y + ny * half);
    context.lineTo(tip.x, tip.y);
    context.lineTo(root.x - nx * half, root.y - ny * half);
    context.closePath();
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 1.5;
    if (bone.visible === false) context.setLineDash([4, 4]);
    context.stroke();
    context.setLineDash([]);

    for (const [point, radius] of [[root, 7], [tip, 6]]) {
      context.beginPath();
      context.arc(point.x, point.y, radius, 0, Math.PI * 2);
      context.fillStyle = "#ffffff";
      context.fill();
      context.strokeStyle = color;
      context.lineWidth = 2.5;
      context.stroke();
    }

    if (selected) {
      context.globalAlpha = 1;
      context.font = "bold 13px sans-serif";
      context.fillStyle = "#ff4d8d";
      context.fillText(bone.name, root.x + 10, root.y - 10);
    }
  }

  const pending = state.boneEditor?.mode === "rotate"
    ? null
    : state.boneEditor?.root;
  if (pending) {
    const point = toScreen(pending.x, pending.y);
    context.globalAlpha = 1;
    context.beginPath();
    context.arc(point.x, point.y, 9, 0, Math.PI * 2);
    context.strokeStyle = "#ff4d8d";
    context.lineWidth = 3;
    context.stroke();
  }
  context.restore();
}

export function initializeBoneUI(state) {
  ensureBones(state);
  const boneEditor = editor(state);
  const toolGrid = document.querySelector(".tool-grid");
  if (!toolGrid) {
    console.warn("Bone UI: ツール欄が見つかりません");
    return;
  }

  if (!toolGrid.querySelector('[data-tool="bone"]')) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tool-button";
    button.dataset.tool = "bone";
    button.innerHTML = "🦴<span>骨</span>";
    toolGrid.appendChild(button);
  }

  document.getElementById("boneSettings")?.remove();
  const panel = document.createElement("section");
  panel.id = "boneSettings";
  panel.className = "panel-section";
  panel.style.display = "none";
  const toolSection = toolGrid.closest("section") || toolGrid.parentElement;
  toolSection.appendChild(panel);

  const btnStyle =
    "min-height:44px;padding:8px 10px;border-radius:10px;" +
    "border:1px solid #ccc;background:#fff;font-size:14px;";

  function setStatus(message) {
    const status = panel.querySelector(".bone-status");
    if (status) status.textContent = message;
    if (state.editorStatus) state.editorStatus.textContent = message;
  }
  state.setBoneStatus = setStatus;

  // 最小修正: 更新反映待ちの間は編集操作をイベント側でも止める。
  function guardReady() {
    if (boneEditor.ready) return true;
    refresh();
    setStatus(guidance());
    return false;
  }

  // Stage 2: history/serializer の BONE_STAGE2 確認までは回転だけ止める。
  // Stage 1の配置・編集は止めない（中間挿入で骨ツール全体が死なないため）。
  function guardRotate() {
    if (!guardReady()) return false;
    if (boneEditor.rotateReady) return true;
    refresh();
    setStatus("回転機能の更新反映待ちです。10分ほど待って画面を再読み込みしてね（置く・編集はそのまま使えます）");
    return false;
  }

  function guidance() {
    const count = ensureBones(state).length;
    if (!boneEditor.ready) {
      return "更新の反映待ちです。10分ほど待って画面を再読み込みしてから骨を使ってね（古い保存処理のままだと骨が消えるため止めています）";
    }
    if (boneEditor.mode === "rotate") {
      if (!boneEditor.rotateReady) {
        return `回転機能の更新反映待ちです（骨 ${count}個）。置く・編集は使えます`;
      }
      const rotateBone = selectedBone(state);
      return rotateBone
        ? `🔄 ${rotateBone.name}: ${Math.round(wrapBoneAngle(rotateBone.rotation))}°。スライダーか骨の線ドラッグで回せます`
        : `骨を選んで回してね（骨 ${count}個）`;
    }
    if (boneEditor.placing && !boneEditor.root) {
      return `①根をタップしてね（骨 ${count}個）`;
    }
    if (boneEditor.placing) {
      return `②先端をタップすると骨ができます（骨 ${count}個）`;
    }
    const bone = selectedBone(state);
    return bone
      ? `選択中: ${bone.name}（骨 ${count}個）。関節ドラッグで位置調整`
      : `「＋骨を置く」で配置開始（骨 ${count}個）`;
  }

  function depthOf(bone) {
    const bones = ensureBones(state);
    let depth = 0;
    let current = bone;
    const seen = new Set();
    while (current?.parentId && !seen.has(current.id)) {
      seen.add(current.id);
      current = bones.find(item => item.id === current.parentId);
      if (current) depth += 1;
    }
    return depth;
  }

  // スライダー1操作＝Undo1回。最初のinput直前に変更前を1回だけ記録し、
  // change / pointercancel / ツール切替などの確定経路は全てここを通す。
  // 確定済みセッションは先に消すので二重登録しない。
  function finishSliderSession(refreshPanel = true) {
    const session = boneEditor.sliderSession;
    if (!session) return false;
    boneEditor.sliderSession = null;
    const target = ensureBones(state).find(item => item.id === session.boneId);
    if (target && wrapBoneAngle(target.rotation) !== session.startRotation) {
      recordHistory(state);
      if (state.project) state.project.modified = true;
    }
    if (refreshPanel) refresh();
    state.requestRender?.();
    return true;
  }
  state.finishBoneSliderSession = finishSliderSession;

  function refresh() {
    const bones = ensureBones(state);
    const bone = selectedBone(state);
    const descendants = bone ? boneDescendantIds(bones, bone.id) : new Set();
    const childCount = bone ? boneChildren(bones, bone.id).length : 0;
    const confirming = bone && boneEditor.confirmDeleteId === bone.id;

    panel.innerHTML = `
      <div class="panel-title">🦴 骨（ボーン）</div>
      <div class="bone-status" style="font-size:13px;line-height:1.5;margin:6px 0;">${guidance()}</div>
      <div style="display:flex;gap:6px;margin:6px 0;">
        <button type="button" data-bone-action="mode-place" style="${btnStyle};flex:1;${boneEditor.mode === "place" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">✏️ 置く</button>
        <button type="button" data-bone-action="mode-rotate" style="${btnStyle};flex:1;${boneEditor.mode === "rotate" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🔄 回す</button>
      </div>
      ${boneEditor.mode === "place" ? `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;">
        <button type="button" data-bone-action="place" style="${btnStyle}" ${boneEditor.ready ? "" : "disabled"}>＋骨を置く</button>
        <button type="button" data-bone-action="place-child" style="${btnStyle}" ${bone && boneEditor.ready ? "" : "disabled"}>＋子骨を足す</button>
        <button type="button" data-bone-action="finish" style="${btnStyle}">終わり</button>
        <button type="button" data-bone-action="cancel" style="${btnStyle}">✕やめる</button>
      </div>` : ""}
      <div class="bone-list" style="display:flex;flex-direction:column;gap:4px;margin:6px 0;">
        ${bones.length === 0
          ? '<div style="font-size:13px;color:#888;">まだ骨がありません</div>'
          : bones.map(item => `
            <div style="display:flex;align-items:center;gap:4px;margin-left:${depthOf(item) * 16}px;">
              <button type="button" data-bone-select="${item.id}"
                style="${btnStyle};flex:1;text-align:left;${item.id === state.selectedBoneId ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">
                🦴 ${item.name}${wrapBoneAngle(item.rotation) !== 0 ? `　${Math.round(wrapBoneAngle(item.rotation))}°` : ""}${item.locked ? " 🔒" : ""}${item.visible === false ? "（非表示）" : ""}
              </button>
              <button type="button" data-bone-visible="${item.id}" aria-label="表示切替" style="${btnStyle}">${item.visible === false ? "🙈" : "👁"}</button>
              <button type="button" data-bone-lock="${item.id}" aria-label="ロック切替" style="${btnStyle}">${item.locked ? "🔒" : "🔓"}</button>
            </div>`).join("")}
      </div>
      ${bone && boneEditor.mode === "rotate" ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
        <div style="font-size:14px;">🦴 ${bone.name} の角度
          <span class="bone-angle-value" style="font-weight:bold;">${Math.round(wrapBoneAngle(bone.rotation))}°</span>
        </div>
        <input type="range" class="bone-angle" min="-180" max="180" step="1"
          value="${Math.round(wrapBoneAngle(bone.rotation))}"
          ${bone.locked || !boneEditor.rotateReady ? "disabled" : ""}
          style="width:100%;min-height:44px;">
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" data-bone-angle="-10" style="${btnStyle}" ${bone.locked || !boneEditor.rotateReady ? "disabled" : ""}>−10°</button>
          <button type="button" data-bone-angle="-1" style="${btnStyle}" ${bone.locked || !boneEditor.rotateReady ? "disabled" : ""}>−1°</button>
          <button type="button" data-bone-action="angle-zero" style="${btnStyle}" ${bone.locked || !boneEditor.rotateReady ? "disabled" : ""}>0°に戻す</button>
          <button type="button" data-bone-angle="1" style="${btnStyle}" ${bone.locked || !boneEditor.rotateReady ? "disabled" : ""}>+1°</button>
          <button type="button" data-bone-angle="10" style="${btnStyle}" ${bone.locked || !boneEditor.rotateReady ? "disabled" : ""}>+10°</button>
        </div>
        ${bone.locked ? '<div style="font-size:13px;color:#888;">🔒 固定中は角度を変えられません（親を回すとついて回ります）</div>' : ""}
      </div>` : ""}
      ${boneEditor.mode === "rotate" ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
        <button type="button" data-bone-action="angle-all-zero" style="${btnStyle}" ${boneEditor.rotateReady ? "" : "disabled"}>全部の骨を0°に戻す</button>
        <div style="font-size:12px;color:#888;line-height:1.5;">骨の線をドラッグしても回せます。🔒の骨は角度固定（親を回すとついて回ります）。</div>
      </div>` : ""}
      ${bone && boneEditor.mode === "place" ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
        <label style="font-size:13px;">名前
          <input type="text" class="bone-name" value="${bone.name.replace(/"/g, "&quot;")}"
            style="width:100%;min-height:44px;font-size:16px;box-sizing:border-box;">
        </label>
        <label style="font-size:13px;">親の骨
          <select class="bone-parent" style="width:100%;min-height:44px;font-size:16px;">
            <option value="">なし（根）</option>
            ${bones.filter(item => item.id !== bone.id && !descendants.has(item.id))
              .map(item => `<option value="${item.id}" ${item.id === bone.parentId ? "selected" : ""}>${item.name}</option>`)
              .join("")}
          </select>
        </label>
        <button type="button" data-bone-action="delete"
          style="${btnStyle};${confirming ? "background:#ffe3ec;border-color:#ff4d8d;color:#c2185b;font-weight:bold;" : ""}">
          ${confirming
            ? `本当に消す？子骨${childCount}個は親へ付け替わります`
            : `🗑 この骨を消す（子骨${childCount}個）`}
        </button>
      </div>` : ""}
      <div style="font-size:12px;color:#888;line-height:1.5;">
        ${boneEditor.mode === "place"
          ? "置くモードは元の姿勢で表示中（角度は保持されます）。"
          : "回すモードでは角度だけが変わります。"}
        パーツが曲がるのは次の段階から。非表示にしても骨データは消えません。
      </div>`;

    panel.querySelectorAll("[data-bone-select]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardReady()) return;
        finishSliderSession(false);
        state.selectedBoneId = element.dataset.boneSelect;
        boneEditor.confirmDeleteId = null;
        refresh();
        state.requestRender?.();
      });
    });
    panel.querySelectorAll("[data-bone-visible]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardReady()) return;
        const target = bones.find(item => item.id === element.dataset.boneVisible);
        if (!target) return;
        recordHistory(state);
        target.visible = target.visible === false ? true : false;
        recordHistory(state);
        refresh();
        state.requestRender?.();
      });
    });
    panel.querySelectorAll("[data-bone-lock]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardReady()) return;
        const target = bones.find(item => item.id === element.dataset.boneLock);
        if (!target) return;
        recordHistory(state);
        target.locked = !target.locked;
        recordHistory(state);
        setStatus(target.locked
          ? `🔒 ${target.name}を固定しました`
          : `🔓 ${target.name}の固定を外しました`);
        refresh();
        state.requestRender?.();
      });
    });
    panel.querySelectorAll("[data-bone-action]").forEach(element => {
      element.addEventListener("click", () => handleAction(element.dataset.boneAction));
    });
    panel.querySelectorAll("[data-bone-angle]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardRotate()) return;
        if (!bone) return;
        if (bone.locked) {
          setStatus("🔒 固定中の骨は角度を変えられません（親を回すとついて回ります）");
          return;
        }
        finishSliderSession(false);
        const next = wrapBoneAngle(
          wrapBoneAngle(bone.rotation) + Number(element.dataset.boneAngle));
        if (next === wrapBoneAngle(bone.rotation)) return;
        recordHistory(state);
        setBoneRotation(bones, bone.id, next);
        recordHistory(state);
        if (state.project) state.project.modified = true;
        refresh();
        setStatus(`🔄 ${bone.name}: ${Math.round(next)}°`);
        state.requestRender?.();
      });
    });

    const angleSlider = panel.querySelector(".bone-angle");
    angleSlider?.addEventListener("input", () => {
      // input中はパネル再構築しない（要素が作り直されると指ドラッグが切れる）。
      if (!boneEditor.ready || !boneEditor.rotateReady || !bone) return;
      if (bone.locked) {
        setStatus("🔒 固定中の骨は角度を変えられません（親を回すとついて回ります）");
        return;
      }
      const next = wrapBoneAngle(Number(angleSlider.value));
      if (!boneEditor.sliderSession) {
        if (next === wrapBoneAngle(bone.rotation)) return;
        boneEditor.sliderSession = {
          boneId: bone.id,
          startRotation: wrapBoneAngle(bone.rotation)
        };
        recordHistory(state); // 変更前を1回だけ
      }
      if (boneEditor.sliderSession.boneId !== bone.id) return;
      setBoneRotation(bones, bone.id, next);
      const label = panel.querySelector(".bone-angle-value");
      if (label) label.textContent = `${Math.round(next)}°`;
      setStatus(`🔄 ${bone.name}: ${Math.round(next)}°`);
      state.requestRender?.();
    });
    angleSlider?.addEventListener("change", () => finishSliderSession(true));
    angleSlider?.addEventListener("pointercancel", () => finishSliderSession(true));
    angleSlider?.addEventListener("lostpointercapture", () => finishSliderSession(true));

    const nameInput = panel.querySelector(".bone-name");
    nameInput?.addEventListener("change", () => {
      if (!guardReady()) return;
      if (!bone) return;
      if (bone.locked) {
        setStatus("🔒 固定中の骨は名前を変えられません");
        refresh();
        return;
      }
      const name = nameInput.value.trim().slice(0, 40);
      if (!name || name === bone.name) { refresh(); return; }
      recordHistory(state);
      bone.name = name;
      recordHistory(state);
      refresh();
      state.requestRender?.();
    });

    const parentSelect = panel.querySelector(".bone-parent");
    parentSelect?.addEventListener("change", () => {
      if (!guardReady()) return;
      if (!bone) return;
      if (bone.locked) {
        setStatus("🔒 固定中の骨は親を変えられません");
        refresh();
        return;
      }
      const parentId = parentSelect.value || null;
      if (!canSetBoneParent(bones, bone.id, parentId)) {
        setStatus("その骨は親にできません（循環になります）");
        refresh();
        return;
      }
      recordHistory(state);
      bone.parentId = parentId;
      recordHistory(state);
      setStatus(parentId ? "親の骨を付け替えました" : "根の骨にしました");
      refresh();
      state.requestRender?.();
    });
  }
  state.refreshBoneUI = refresh;

  function handleAction(action) {
    const bones = ensureBones(state);
    const bone = selectedBone(state);
    if (action === "mode-place" || action === "mode-rotate") {
      finishSliderSession(false);
      boneEditor.rotateStart = null;
      boneEditor.mode = action === "mode-rotate" ? "rotate" : "place";
      if (boneEditor.mode === "rotate") {
        boneEditor.placing = false;
        boneEditor.root = null;
        boneEditor.parentId = null;
      }
      boneEditor.confirmDeleteId = null;
      refresh();
      setStatus(guidance());
      state.requestRender?.();
      return;
    }
    if (action === "angle-zero") {
      if (!guardRotate()) return;
      if (!bone) return;
      if (bone.locked) {
        setStatus("🔒 固定中の骨は角度を変えられません（親を回すとついて回ります）");
        return;
      }
      finishSliderSession(false);
      if (wrapBoneAngle(bone.rotation) === 0) {
        setStatus(`🔄 ${bone.name}はすでに0°です`);
        return;
      }
      recordHistory(state);
      setBoneRotation(bones, bone.id, 0);
      recordHistory(state);
      if (state.project) state.project.modified = true;
      refresh();
      setStatus(`🔄 ${bone.name}を0°に戻しました`);
      state.requestRender?.();
      return;
    }
    if (action === "angle-all-zero") {
      if (!guardRotate()) return;
      finishSliderSession(false);
      // 🔒だけ除外し、非表示骨は対象に含める。
      const targets = bones.filter(item =>
        !item.locked && wrapBoneAngle(item.rotation) !== 0);
      const lockedCount = bones.filter(item =>
        item.locked && wrapBoneAngle(item.rotation) !== 0).length;
      if (targets.length === 0) {
        setStatus(lockedCount
          ? `🔒 固定中の${lockedCount}個以外はすでに全部0°です`
          : "すでに全部0°です");
        return;
      }
      recordHistory(state);
      for (const target of targets) setBoneRotation(bones, target.id, 0);
      recordHistory(state);
      if (state.project) state.project.modified = true;
      refresh();
      setStatus(`${targets.length}個を0°に戻しました` +
        (lockedCount ? `（🔒${lockedCount}個はそのまま）` : ""));
      state.requestRender?.();
      return;
    }
    if (action === "place" || action === "place-child") {
      if (!guardReady()) return;
      boneEditor.placing = true;
      boneEditor.root = null;
      boneEditor.parentId = action === "place-child" && bone ? bone.id : null;
      if (action === "place-child" && bone) {
        boneEditor.root = { x: bone.tipX, y: bone.tipY };
      }
      refresh();
      state.requestRender?.();
      return;
    }
    if (action === "finish") {
      boneEditor.placing = false;
      boneEditor.root = null;
      boneEditor.parentId = null;
      refresh();
      state.requestRender?.();
      return;
    }
    if (action === "cancel") {
      const wasPlacing = boneEditor.placing;
      boneEditor.placing = false;
      boneEditor.root = null;
      boneEditor.parentId = null;
      boneEditor.confirmDeleteId = null;
      refresh();
      setStatus(wasPlacing
        ? (bones.length
          ? `配置をやめました（作りかけの根は破棄。作成済みの骨 ${bones.length}個はそのまま残ります）`
          : "配置をやめました（何も作られていません）")
        : guidance());
      state.requestRender?.();
      return;
    }
    if (action === "delete" && bone) {
      if (!guardReady()) return;
      if (bone.locked) {
        setStatus("🔒 固定中の骨は消せません。先に🔓を押してね");
        return;
      }
      if (boneEditor.confirmDeleteId !== bone.id) {
        boneEditor.confirmDeleteId = bone.id;
        refresh();
        return;
      }
      recordHistory(state);
      const reparented = deleteBone(bones, bone.id);
      state.selectedBoneId = null;
      boneEditor.confirmDeleteId = null;
      recordHistory(state);
      refresh();
      setStatus(`骨を消しました（子骨${reparented}個を付け替え、パーツはそのままです）`);
      state.requestRender?.();
    }
  }

  // キャンバスタップ（event-pointer-down から呼ばれる）
  state.handleBonePointerDown = (worldX, worldY) => {
    const bones = ensureBones(state);
    const zoom = state.zoom || 1;
    if (!boneEditor.ready) {
      setStatus(guidance());
      return { handled: true, mutated: false };
    }
    if (boneEditor.mode === "rotate") {
      const poses = computeBonePoses(bones);
      const jointHit = findBoneJointAt(
        bones, worldX, worldY, JOINT_SCREEN_PX / zoom, poses);
      const lineHit = jointHit
        ? null
        : findBoneAt(bones, worldX, worldY, LINE_SCREEN_PX / zoom, poses);
      const hitBone = jointHit?.bone || lineHit?.bone || null;
      if (!hitBone) return { handled: false, mutated: false };
      finishSliderSession(false);
      state.selectedBoneId = hitBone.id;
      boneEditor.confirmDeleteId = null;
      refresh();
      if (jointHit?.joint === "root") {
        setStatus(`選択中: ${hitBone.name}。骨の線か先端をドラッグすると回せます`);
        return { handled: true, mutated: false };
      }
      if (!boneEditor.rotateReady) {
        setStatus("回転機能の更新反映待ちです。10分ほど待って画面を再読み込みしてね（置く・編集はそのまま使えます）");
        return { handled: true, mutated: false };
      }
      if (hitBone.locked) {
        setStatus(`🔒 ${hitBone.name}は固定中です（親を回すとついて回ります）`);
        return { handled: true, mutated: false };
      }
      const pose = poses.get(hitBone.id);
      boneEditor.rotateStart = {
        boneId: hitBone.id,
        rootX: pose.rootX,
        rootY: pose.rootY,
        pointerAngle: Math.atan2(worldY - pose.rootY, worldX - pose.rootX) * 180 / Math.PI,
        startRotation: wrapBoneAngle(hitBone.rotation)
      };
      setStatus(`🔄 ${hitBone.name}: ${Math.round(wrapBoneAngle(hitBone.rotation))}°`);
      return {
        handled: true,
        mutated: false,
        dragBoneId: hitBone.id,
        dragJoint: "rotate"
      };
    }
    if (boneEditor.placing) {
      if (!boneEditor.root) {
        const snap = findBoneJointAt(bones, worldX, worldY, SNAP_SCREEN_PX / zoom);
        if (snap && snap.joint === "tip") {
          boneEditor.root = { x: snap.bone.tipX, y: snap.bone.tipY };
          boneEditor.parentId = snap.bone.id;
        } else {
          boneEditor.root = { x: worldX, y: worldY };
        }
        refresh();
        return { handled: true, mutated: false };
      }
      const root = boneEditor.root;
      if (Math.hypot(worldX - root.x, worldY - root.y) < 8 / zoom) {
        setStatus("短すぎます。もう少し離れた場所をタップしてね");
        return { handled: true, mutated: false };
      }
      const bone = createBone(bones, {
        x: root.x, y: root.y, tipX: worldX, tipY: worldY,
        parentId: boneEditor.parentId
      });
      bones.push(bone);
      state.selectedBoneId = bone.id;
      boneEditor.root = { x: bone.tipX, y: bone.tipY };
      boneEditor.parentId = bone.id;
      refresh();
      setStatus(`🦴 ${bone.name}を作りました（骨 ${bones.length}個）。続けて先端をタップすると子骨になります。「終わり」で終了`);
      return { handled: true, mutated: true };
    }

    const jointHit = findBoneJointAt(bones, worldX, worldY, JOINT_SCREEN_PX / zoom);
    if (jointHit) {
      state.selectedBoneId = jointHit.bone.id;
      boneEditor.confirmDeleteId = null;
      refresh();
      if (jointHit.bone.locked) {
        setStatus(`🔒 ${jointHit.bone.name}は固定中です`);
        return { handled: true, mutated: false };
      }
      return {
        handled: true,
        mutated: false,
        dragBoneId: jointHit.bone.id,
        dragJoint: jointHit.joint
      };
    }
    const lineHit = findBoneAt(bones, worldX, worldY, LINE_SCREEN_PX / zoom);
    if (lineHit) {
      state.selectedBoneId = lineHit.bone.id;
      boneEditor.confirmDeleteId = null;
      refresh();
      setStatus(guidance());
      return { handled: true, mutated: true };
    }
    return { handled: false, mutated: false };
  };

  // 配置タップは pointerup で確定する（event-manager 側が参照）。
  state.isBonePlacing = () =>
    boneEditor.mode === "place" && boneEditor.placing && boneEditor.ready;

  state.handleBoneDrag = (boneId, joint, worldX, worldY) => {
    if (!boneEditor.ready) return false;
    if (joint === "rotate") {
      if (!boneEditor.rotateReady) return false;
      const start = boneEditor.rotateStart;
      if (!start || start.boneId !== boneId) return false;
      const bones = ensureBones(state);
      const bone = bones.find(item => item.id === boneId);
      if (!bone || bone.locked) return false;
      const zoom = state.zoom || 1;
      // 根に近すぎると角度が不安定なため更新しない。
      if (Math.hypot(worldX - start.rootX, worldY - start.rootY) * zoom < 12) {
        return false;
      }
      const pointerAngle =
        Math.atan2(worldY - start.rootY, worldX - start.rootX) * 180 / Math.PI;
      // 開始時からの差分で計算し、±180°またぎも正規化して跳ばせない。
      const next = wrapBoneAngle(
        start.startRotation + wrapBoneAngle(pointerAngle - start.pointerAngle));
      if (!setBoneRotation(bones, boneId, next)) return false;
      if (state.project) state.project.modified = true;
      setStatus(`🔄 ${bone.name}: ${Math.round(next)}°`);
      return true;
    }
    const moved = moveBoneJoint(ensureBones(state), boneId, joint, worldX, worldY);
    if (moved && state.project) state.project.modified = true;
    return moved;
  };

  state.cancelBonePlacement = () => {
    // ツール切替: スライダーセッションを確定し、回転開始情報を破棄する。
    finishSliderSession(false);
    boneEditor.rotateStart = null;
    boneEditor.placing = false;
    boneEditor.root = null;
    boneEditor.parentId = null;
    boneEditor.confirmDeleteId = null;
    const interaction = state.canvasInteraction;
    if (interaction) {
      interaction.pendingBoneTap = null;
      if (interaction.draggingBone) interaction.dragging = false;
      interaction.draggingBone = false;
      interaction.boneId = null;
      interaction.boneJoint = null;
    }
  };

  // ツール切替でパネル表示を同期（既存のclick結線に相乗り）
  document.addEventListener("click", event => {
    const button = event.target.closest?.(".tool-button");
    if (!button) return;
    setTimeout(() => {
      const active = state.activeTool === "bone";
      panel.style.display = active ? "" : "none";
      if (!active) {
        // 最小修正: 他ツールへ切り替えたら配置・ドラッグを残さない。
        // 履歴gestureは selectTool 側で終了済み。
        state.cancelBonePlacement();
      }
      if (active) {
        refresh();
        state.requestRender?.();
      }
    }, 0);
  });

  // 保存・履歴側が新版に更新されているか確認（キャッシュ待ち対策）。
  // 古いままだと骨が保存で消えるため、配置を止めて知らせる。
  Promise.all([
    import("../core/history-manager.js?v=10100"),
    import("../core/project-serializer.js?v=10100"),
    import("../ui/light-export.js?v=10100")
  ]).then(([history, serializer, lightExport]) => {
    boneEditor.ready = Boolean(
      history.BONE_STAGE1 &&
      serializer.BONE_STAGE1 &&
      lightExport.BONE_STAGE1_LIGHT);
    // Stage 2マーカーが無い間は回転だけ止める（Stage 1編集は止めない）。
    boneEditor.rotateReady = Boolean(
      boneEditor.ready &&
      history.BONE_STAGE2 &&
      serializer.BONE_STAGE2);
    refresh();
    if (!boneEditor.ready) setStatus(guidance());
  }).catch(() => {
    boneEditor.ready = false;
    boneEditor.rotateReady = false;
    refresh();
    setStatus(guidance());
  });

  refresh();
}
