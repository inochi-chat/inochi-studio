// ボーン Stage 1: 🦴骨ツール（ボタン・パネル・配置タップ・オーバーレイ描画）
// この段階では骨を置いて保存できるだけ。パーツはまだ曲がらない。
import {
  ensureBones,
  createBone,
  canSetBoneParent,
  deleteBone,
  moveBoneJoint,
  findBoneJointAt,
  findBoneAt,
  boneChildren,
  boneDescendantIds
} from "./bone-model.js?v=11200";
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
      ready: false, // 最小修正: 新版確認完了まで fail-closed
      confirmDeleteId: null
    };
  }
  return state.boneEditor;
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

  context.save();
  for (const bone of bones) {
    const root = toScreen(bone.x, bone.y);
    const tip = toScreen(bone.tipX, bone.tipY);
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

  const pending = state.boneEditor?.root;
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

  function guidance() {
    const count = ensureBones(state).length;
    if (!boneEditor.ready) {
      return "更新の反映待ちです。10分ほど待って画面を再読み込みしてから骨を使ってね（古い保存処理のままだと骨が消えるため止めています）";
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

  function refresh() {
    const bones = ensureBones(state);
    const bone = selectedBone(state);
    const descendants = bone ? boneDescendantIds(bones, bone.id) : new Set();
    const childCount = bone ? boneChildren(bones, bone.id).length : 0;
    const confirming = bone && boneEditor.confirmDeleteId === bone.id;

    panel.innerHTML = `
      <div class="panel-title">🦴 骨（ボーン）</div>
      <div class="bone-status" style="font-size:13px;line-height:1.5;margin:6px 0;">${guidance()}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;">
        <button type="button" data-bone-action="place" style="${btnStyle}" ${boneEditor.ready ? "" : "disabled"}>＋骨を置く</button>
        <button type="button" data-bone-action="place-child" style="${btnStyle}" ${bone && boneEditor.ready ? "" : "disabled"}>＋子骨を足す</button>
        <button type="button" data-bone-action="finish" style="${btnStyle}">終わり</button>
        <button type="button" data-bone-action="cancel" style="${btnStyle}">✕やめる</button>
      </div>
      <div class="bone-list" style="display:flex;flex-direction:column;gap:4px;margin:6px 0;">
        ${bones.length === 0
          ? '<div style="font-size:13px;color:#888;">まだ骨がありません</div>'
          : bones.map(item => `
            <div style="display:flex;align-items:center;gap:4px;margin-left:${depthOf(item) * 16}px;">
              <button type="button" data-bone-select="${item.id}"
                style="${btnStyle};flex:1;text-align:left;${item.id === state.selectedBoneId ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">
                🦴 ${item.name}${item.locked ? " 🔒" : ""}${item.visible === false ? "（非表示）" : ""}
              </button>
              <button type="button" data-bone-visible="${item.id}" aria-label="表示切替" style="${btnStyle}">${item.visible === false ? "🙈" : "👁"}</button>
              <button type="button" data-bone-lock="${item.id}" aria-label="ロック切替" style="${btnStyle}">${item.locked ? "🔒" : "🔓"}</button>
            </div>`).join("")}
      </div>
      ${bone ? `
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
        まだ骨を置いて保存する段階です。パーツが曲がるのは次の段階から。
        非表示にしても骨データは消えません。
      </div>`;

    panel.querySelectorAll("[data-bone-select]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardReady()) return;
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
  state.isBonePlacing = () => boneEditor.placing && boneEditor.ready;

  state.handleBoneDrag = (boneId, joint, worldX, worldY) => {
    if (!boneEditor.ready) return false;
    const moved = moveBoneJoint(ensureBones(state), boneId, joint, worldX, worldY);
    if (moved && state.project) state.project.modified = true;
    return moved;
  };

  state.cancelBonePlacement = () => {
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
    refresh();
    if (!boneEditor.ready) setStatus(guidance());
  }).catch(() => {
    boneEditor.ready = false;
    refresh();
    setStatus(guidance());
  });

  refresh();
}
