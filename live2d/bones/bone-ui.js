// ボーン Stage 1/2/3/4/5: 🦴骨ツール（配置・FK回転・自動/手動ウェイト・連動・パネル・描画）
// 「🔗連動」はパラメータ値から描画時オフセットを計算するだけで、
// bone.rotation・レスト座標・ウェイトは書き換えない（基準値で0°）。
// 「✏️置く」はレスト姿勢の配置編集、「🔄回す」は角度だけを変える。
// 「🎨ウェイト」自動はプレビュー→適用、手動ブラシは差分→指を離して一括適用。
// どちらも確定までは実データを書き換えない。
// レスト座標は回転で書き換えない。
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
import {
  normalizeMeshesBoneWeights,
  removeBoneWeights,
  expandCandidateBoneIds,
  computeAutoBoneWeights,
  applyAutoBoneWeights,
  hasBoneWeights,
  skinMeshVertices
} from "./bone-skinning.js?v=11600";
// Stage 4: 新関数は名前空間経由で確認する。古い bone-skinning が
// キャッシュに残っていても名前付き import でモジュール全体が落ちず、
// 手動モードだけ止める分離ガードにできる。
import * as boneSkinning from "./bone-skinning.js?v=11600";
// Stage 5: 連動の新関数・マーカーは名前空間経由で確認する。古い
// parameter-binding / bone-model がキャッシュに残っていても名前付き
// import でモジュール全体が落ちず、連動モードだけ止める分離ガードにする。
import * as boneModel from "./bone-model.js?v=11300";
import * as parameterBinding from "../parameters/parameter-binding.js?v=10100";

function linkFns() {
  const names = ["createBinding", "removeBinding", "setBindingEnabled",
    "setBindingRange", "computeBoneRotationOffsets"];
  return parameterBinding.BONE_BINDING_STAGE5 === true &&
      boneModel.BONE_STAGE5 === true &&
      names.every(name => typeof parameterBinding[name] === "function")
    ? parameterBinding : null;
}

function escHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function manualWeightFns() {
  const names = ["manualWeightState", "buildManualWeightDiff",
    "buildManualReleaseDiff", "applyManualWeightDiff"];
  return names.every(name => typeof boneSkinning[name] === "function")
    ? boneSkinning : null;
}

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
      weightReady: false, // Stage 3マーカー確認完了までウェイト適用だけ fail-closed
      manualReady: false, // Stage 4新関数確認完了まで手動モードだけ fail-closed
      linkReady: false, // Stage 5マーカー確認完了まで連動モードだけ fail-closed
      link: null, // Stage 5連動フォーム状態（保存対象ではない）
      mode: "place",
      rotateStart: null,
      sliderSession: null,
      confirmDeleteId: null
    };
  }
  // 旧版で作られた編集状態にも不足項目を補う（保存対象ではない）。
  const boneEditor = state.boneEditor;
  if (!["place", "rotate", "weight", "link"].includes(boneEditor.mode)) boneEditor.mode = "place";
  if (boneEditor.rotateReady === undefined) boneEditor.rotateReady = false;
  if (boneEditor.weightReady === undefined) boneEditor.weightReady = false;
  boneEditor.manualReady = manualWeightFns() !== null;
  if (boneEditor.linkReady === undefined) boneEditor.linkReady = false;
  // 同期マーカーが揃えば即有効。serializer側は非同期確認で後から絞る。
  if (linkFns()) boneEditor.linkReady = true;
  if (boneEditor.link === undefined) boneEditor.link = null;
  if (boneEditor.weight === undefined) boneEditor.weight = null;
  if (boneEditor.rotateStart === undefined) boneEditor.rotateStart = null;
  if (boneEditor.sliderSession === undefined) boneEditor.sliderSession = null;
  return boneEditor;
}

function selectedBone(state) {
  return ensureBones(state).find(bone => bone.id === state.selectedBoneId) || null;
}

// canvas/render-utils.js の partPointToScreen と同じ式（ヒートマップ用）。
function partPointToScreen(state, part, localX, localY) {
  const scale = state.zoom || 1;
  const width = part.width || part.image?.naturalWidth || part.image?.width || 0;
  const height = part.height || part.image?.naturalHeight || part.image?.height || 0;
  const anchorX = width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const anchorY = height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pivotX = width * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pivotY = height * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
  const dx = anchorX - pivotX + (localX - anchorX) * (part.scaleX ?? 1);
  const dy = anchorY - pivotY + (localY - anchorY) * (part.scaleY ?? 1);
  const angle = ((part.rotation || 0) + (part.physicsRotation || 0)) * Math.PI / 180;
  const rotatedX = dx * Math.cos(angle) - dy * Math.sin(angle);
  const rotatedY = dx * Math.sin(angle) + dy * Math.cos(angle);
  return {
    x: ((part.x || 0) + (part.physicsOffsetX || 0) + pivotX + rotatedX) * scale + (state.panX || 0),
    y: ((part.y || 0) + (part.physicsOffsetY || 0) + pivotY + rotatedY) * scale + (state.panY || 0)
  };
}

export function drawBones(state, context) {
  if (state.activeTool !== "bone") return;
  const bones = Array.isArray(state.bones) ? state.bones : [];
  const zoom = state.zoom || 1;
  const panX = state.panX || 0;
  const panY = state.panY || 0;
  const toScreen = (x, y) => ({ x: x * zoom + panX, y: y * zoom + panY });
  // 回す／ウェイト／連動モードはポーズ表示。置くモードは常にレスト表示。
  // Stage 5: 連動オフセットは描画時だけ足す（保存ポーズは不変）。
  // 古いキャッシュではオフセットなしの従来表示に落とす。
  let linkOffsets = null;
  const linkModule = linkFns();
  if (linkModule && state.boneEditor?.linkReady !== false) {
    try { linkOffsets = linkModule.computeBoneRotationOffsets(state); }
    catch { linkOffsets = null; }
  }
  const poses = ["rotate", "weight", "link"].includes(state.boneEditor?.mode)
    ? computeBonePoses(bones, linkOffsets)
    : null;
  const linkedBoneIds = new Set((state.bindings || [])
    .filter(binding => binding?.targetType === "bone" && binding.enabled !== false)
    .map(binding => binding.targetId));

  context.save();
  for (const bone of bones) {
    const pose = poses?.get(bone.id);
    const root = toScreen(pose ? pose.rootX : bone.x, pose ? pose.rootY : bone.y);
    const tip = toScreen(pose ? pose.tipX : bone.tipX, pose ? pose.tipY : bone.tipY);
    const selected = bone.id === state.selectedBoneId;
    // 連動ありの骨は紫、選択中はピンク、🔒は灰色で区別する。
    const color = bone.locked ? "#888888" : selected ? "#ff4d8d"
      : linkedBoneIds.has(bone.id) ? "#7b1fa2" : "#1faa59";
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

  // Stage 4: 手動ブラシのヒートマップ。対象骨単独のウェイトに
  // ストローク差分を重ねて即時表示する（実データは書き換えない）。
  // 手動頂点は白い縁取り、🔒頂点は灰色で区別する。
  const manualWeight = state.boneEditor?.mode === "weight" &&
      state.boneEditor.weight?.subMode === "manual"
    ? state.boneEditor.weight : null;
  if (manualWeight?.manualHeatPartIds?.length && manualWeight.manualBoneId) {
    context.save();
    for (const partId of manualWeight.manualHeatPartIds) {
      const part = (state.parts || []).find(item => item.id === partId);
      const mesh = (state.meshes || []).find(item => item.partId === partId);
      if (!part || !mesh?.vertices) continue;
      const diff = manualWeight.stroke?.diffs?.get(partId)?.diff || null;
      mesh.vertices.forEach((vertex, index) => {
        const point = partPointToScreen(state, part, vertex.x, vertex.y);
        const entry = diff?.get(index);
        const weights = entry ? entry.weights : vertex.boneWeights;
        const manual = entry ? entry.manual === true
          : vertex.boneWeightsManual === true;
        const w = Math.max(0, Math.min(1,
          weights?.[manualWeight.manualBoneId] || 0));
        context.beginPath();
        context.arc(point.x, point.y, manual ? 5 : 4, 0, Math.PI * 2);
        context.fillStyle = vertex.locked
          ? "#9a9a9a" : `hsl(${240 - w * 240}, 90%, 50%)`;
        context.globalAlpha = vertex.locked ? 0.7 : 0.35 + w * 0.65;
        context.fill();
        if (manual && !vertex.locked) {
          context.globalAlpha = 1;
          context.strokeStyle = "#ffffff";
          context.lineWidth = 1.8;
          context.stroke();
        }
      });
    }
    // ブラシ円（指位置中心のリング。縁が指の外に見える大きさ）。
    const cursor = manualWeight.brushCursor;
    if (cursor) {
      context.globalAlpha = 1;
      context.beginPath();
      context.arc(cursor.x, cursor.y, cursor.radius, 0, Math.PI * 2);
      context.strokeStyle = "#ff4d8d";
      context.lineWidth = 2;
      context.stroke();
      context.beginPath();
      context.arc(cursor.x, cursor.y, 2.5, 0, Math.PI * 2);
      context.fillStyle = "#ff4d8d";
      context.fill();
    }
    context.restore();
  }

  // Stage 3: ウェイトプレビューのヒートマップ（実データは書き換えない）。
  // 頂点色は候補骨への合計ウェイト（青=0 → 赤=1）。
  const weightPreview = state.boneEditor?.mode === "weight" &&
      state.boneEditor.weight?.subMode !== "manual"
    ? state.boneEditor.weight?.preview
    : null;
  if (weightPreview?.parts?.length) {
    context.save();
    for (const entry of weightPreview.parts) {
      const part = (state.parts || []).find(item => item.id === entry.partId);
      const mesh = (state.meshes || []).find(item => item.partId === entry.partId);
      if (!part || !mesh?.vertices) continue;
      mesh.vertices.forEach((vertex, index) => {
        const point = partPointToScreen(state, part, vertex.x, vertex.y);
        const w = Math.max(0, Math.min(1, entry.totals[index] || 0));
        context.beginPath();
        context.arc(point.x, point.y, 4, 0, Math.PI * 2);
        context.fillStyle = `hsl(${240 - w * 240}, 90%, 50%)`;
        context.globalAlpha = 0.35 + w * 0.65;
        context.fill();
      });
    }
    context.restore();
  }

  const pending = state.boneEditor?.mode !== "place"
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
    "border:1px solid #ccc;background:#fff;color:#3a2b32;font-size:14px;";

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

  // Stage 3: history/serializer/light-export の BONE_STAGE3 確認までは
  // ウェイト適用だけ止める。置く／回す／プレビューは止めない。
  function guardWeight() {
    if (!guardReady()) return false;
    if (boneEditor.weightReady) return true;
    refresh();
    setStatus("ウェイト機能の更新反映待ちです。10分ほど待って画面を再読み込みしてね（置く・回す・プレビューは使えます。古い保存処理のままだとウェイトが消えるため適用だけ止めています）");
    return false;
  }

  // Stage 4: bone-skinning新関数が無い古いキャッシュでは手動モードだけ止める。
  // 自動ウェイト／置く／回すは止めない。
  function guardManual() {
    if (!guardWeight()) return false;
    if (boneEditor.manualReady && manualWeightFns()) return true;
    refresh();
    setStatus("手動ブラシの更新反映待ちです。10分ほど待って画面を再読み込みしてね（自動ウェイト・置く・回すは使えます）");
    return false;
  }

  // Stage 5: 連動マーカー未確認の間は連動モードだけ止める。
  // 置く／回す／ウェイトは止めない。
  function guardLink() {
    if (!guardReady()) return false;
    if (boneEditor.linkReady && linkFns()) return true;
    refresh();
    setStatus("連動機能の更新反映待ちです。10分ほど待って画面を再読み込みしてね（置く・回す・ウェイトは使えます）");
    return false;
  }

  // ---- Stage 5 連動フォーム（保存対象ではない編集状態） ----
  function linkState() {
    if (!boneEditor.link) {
      boneEditor.link = {
        parameterId: null, outputMin: -10, outputMax: 10, session: null
      };
    }
    const link = boneEditor.link;
    if (!Number.isFinite(link.outputMin)) link.outputMin = -10;
    if (!Number.isFinite(link.outputMax)) link.outputMax = 10;
    if (link.session === undefined) link.session = null;
    return link;
  }

  function boneBindingsOf(boneId) {
    return (state.bindings || []).filter(binding =>
      binding?.targetType === "bone" && binding.targetId === boneId);
  }

  function parameterOf(parameterId) {
    return (state.parameters || []).find(item => item.id === parameterId) || null;
  }

  function linkBindingFor(boneId, parameterId) {
    return boneBindingsOf(boneId).find(
      binding => binding.parameterId === parameterId) || null;
  }

  // 現在の連動オフセット（度）。ガード未通過・異常時は0。
  function linkOffsetOf(boneId) {
    const fns = linkFns();
    if (!fns || !boneEditor.linkReady) return 0;
    try {
      const offsets = fns.computeBoneRotationOffsets(state);
      const value = offsets?.get?.(boneId);
      return Number.isFinite(value) ? value : 0;
    } catch { return 0; }
  }

  // 同じパラメータに既存のパーツ等連動があると二重に動く。止めずに知らせる。
  function doubleDriveNames(parameterId) {
    return (state.bindings || [])
      .filter(binding => binding && binding.parameterId === parameterId &&
        binding.targetType !== "bone" && binding.enabled !== false)
      .map(binding => {
        const target = binding.targetType === "part"
          ? (state.parts || []).find(item => item.id === binding.targetId)
          : binding.targetType === "deformer"
            ? (state.deformers || []).find(item => item.id === binding.targetId)
            : (state.meshes || []).find(item => item.id === binding.targetId);
        return target?.name || binding.targetId;
      });
  }

  // 角度スライダー1操作＝Undo1回（回すモードのセッション方式と同じ）。
  function finishLinkSession(refreshPanel = true) {
    const link = boneEditor.link;
    const session = link?.session;
    if (!session) return false;
    link.session = null;
    const binding = (state.bindings || []).find(
      item => item.id === session.bindingId);
    if (binding && (binding.outputMin !== session.startMin ||
        binding.outputMax !== session.startMax)) {
      recordHistory(state);
      if (state.project) state.project.modified = true;
    }
    if (refreshPanel) refresh();
    state.requestRender?.();
    return true;
  }
  state.finishBoneLinkSession = finishLinkSession;

  // ---- Stage 3 ウェイトプレビュー（実データ無変更） ----
  function weightState() {
    if (!boneEditor.weight) {
      boneEditor.weight = {
        includeChildren: true, // 子骨含む初期ON
        spread: 1,
        partIds: null, // null = 対象可能な全パーツ（初期値）
        preview: null,
        previewKey: null,
        testAngle: 0,
        baseRotation: null, // テスト角度適用前の元角度
        testBoneId: null,
        subMode: "auto", // Stage 4: "auto" | "manual"
        brushMode: "paint", // "paint" | "erase" | "release"
        brushSize: 64, // 画面px半径
        brushStrength: 0.35,
        stroke: null, // ストローク差分（実データ無変更）
        brushCursor: null,
        manualBoneId: null,
        manualHeatPartIds: []
      };
    }
    const weight = boneEditor.weight;
    // Stage 3までの編集状態にも不足項目を補う（保存対象ではない）。
    if (!["auto", "manual"].includes(weight.subMode)) weight.subMode = "auto";
    if (!["paint", "erase", "release"].includes(weight.brushMode)) {
      weight.brushMode = "paint";
    }
    if (!Number.isFinite(weight.brushSize)) weight.brushSize = 64;
    if (!Number.isFinite(weight.brushStrength)) weight.brushStrength = 0.35;
    if (weight.stroke === undefined) weight.stroke = null;
    if (weight.brushCursor === undefined) weight.brushCursor = null;
    if (weight.manualHeatPartIds === undefined) weight.manualHeatPartIds = [];
    return weight;
  }

  // 手動編集後は自動プレビューを必ず捨てる（古い計算で手動を巻き戻さない）。
  function invalidateWeightPreview() {
    const weight = boneEditor.weight;
    if (weight) { weight.preview = null; weight.previewKey = null; }
  }

  // テスト角度を必ず元角度へ戻す（適用／キャンセル／モード・ツール・骨切替）。
  function restoreTestAngle() {
    const weight = boneEditor.weight;
    if (!weight || weight.baseRotation === null) return false;
    const target = ensureBones(state).find(item => item.id === weight.testBoneId);
    if (target) setBoneRotation(ensureBones(state), target.id, weight.baseRotation);
    weight.baseRotation = null;
    weight.testBoneId = null;
    weight.testAngle = 0;
    return true;
  }
  state.restoreBoneWeightTestAngle = restoreTestAngle;

  function candidateBoneIds(bone, includeChildren) {
    const bones = ensureBones(state);
    let ids = null;
    try {
      const result = expandCandidateBoneIds(bones, [bone.id], includeChildren);
      const list = result instanceof Set ? [...result] : result;
      if (Array.isArray(list) && list.includes(bone.id)) ids = list;
    } catch { /* 下の自前展開へフォールバック */ }
    if (!ids) {
      ids = [bone.id];
      if (includeChildren) ids.push(...boneDescendantIds(bones, bone.id));
    }
    // 🔒骨は候補から除外する（理由はパネルに表示）。
    return ids.filter(id => {
      const item = bones.find(b => b.id === id);
      return item && !item.locked;
    });
  }

  function partSize(part) {
    return {
      width: part.width || part.image?.naturalWidth || part.image?.width || 0,
      height: part.height || part.image?.naturalHeight || part.image?.height || 0
    };
  }

  // 対象パーツ一覧（無効理由付き）。
  function weightPartRows() {
    return (state.parts || []).map(part => {
      const mesh = (state.meshes || []).find(item => item.partId === part.id) || null;
      let reason = null;
      if (String(part.name || "").startsWith("region:")) reason = "範囲ガイドのため対象外";
      else if (!mesh || !Array.isArray(mesh.vertices) || mesh.vertices.length === 0) reason = "メッシュがありません";
      else if (part.locked) reason = "🔒パーツ固定中";
      else if (mesh.locked) reason = "🔒メッシュ固定中";
      return { part, mesh, reason };
    });
  }

  function selectedWeightRows() {
    const weight = weightState();
    return weightPartRows().filter(row =>
      !row.reason && (weight.partIds === null || weight.partIds.has(row.part.id)));
  }


  // ---- Stage 4 手動ブラシ（差分方式・実データは確定まで無変更） ----
  // event系は次ファイルで接続する。ここでは入口コールバックだけ用意し、
  // 未接続でも安全に無効化される（isBoneWeightBrushActive が false）。
  function setManualStatus(message) {
    const box = panel.querySelector(".bone-manual-status");
    if (box) box.textContent = message;
    setStatus(message);
  }

  function manualBrushBlockReason() {
    if (boneEditor.mode !== "weight") return "ウェイトモードではありません";
    const weight = weightState();
    if (weight.subMode !== "manual") return "手動ブラシが選択されていません";
    if (!boneEditor.ready) return guidance();
    if (!boneEditor.weightReady) {
      return "ウェイト機能の更新反映待ちです。10分ほど待って再読み込みしてね";
    }
    if (!boneEditor.manualReady || !manualWeightFns()) {
      return "手動ブラシの更新反映待ちです。10分ほど待って再読み込みしてね（自動ウェイト・置く・回すは使えます）";
    }
    const bone = selectedBone(state);
    if (!bone) return "対象の骨を選んでね";
    if (bone.locked && weight.brushMode !== "release") {
      return `🔒 ${bone.name}は固定中のためウェイト編集できません。🔓にしてから塗ってね`;
    }
    if (weight.baseRotation !== null || weight.testAngle !== 0) {
      return "手動ブラシは元の姿勢（テスト角度0°）でのみ塗れます。テスト角度を0に戻してね";
    }
    if (selectedWeightRows().length === 0) {
      return "対象パーツがありません（メッシュ有・🔒でないパーツを選んでね）";
    }
    return null;
  }

  function brushPoint(point) {
    if (!point || typeof point !== "object") return null;
    let { screenX, screenY, worldX, worldY } = point;
    const zoom = state.zoom || 1;
    if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) {
      if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) return null;
      screenX = worldX * zoom + (state.panX || 0);
      screenY = worldY * zoom + (state.panY || 0);
    }
    return { x: screenX, y: screenY };
  }

  // 1回のブラシ適用で頂点スタンプを集める（画面座標距離・フォールオフ付き）。
  function collectBrushStamps(stroke, center, scale) {
    const weight = weightState();
    for (const entry of stroke.entries.values()) {
      const { part, mesh } = entry;
      mesh.vertices.forEach((vertex, index) => {
        const point = partPointToScreen(state, part, vertex.x, vertex.y);
        const distance = Math.hypot(point.x - center.x, point.y - center.y);
        if (distance > stroke.brushSize) return;
        if (stroke.brushMode === "release") {
          entry.releaseIndexes.add(index);
          return;
        }
        const t = distance / stroke.brushSize;
        const falloff = (1 - t * t) * (1 - t * t);
        const sign = stroke.brushMode === "erase" ? -1 : 1;
        const delta = sign * stroke.brushStrength * falloff * scale;
        if (delta !== 0) entry.stamps.push({ index, delta });
      });
    }
  }

  // スタンプ列から差分を作り直す（実データ無変更）。件数もここで数える。
  function rebuildStrokeDiff(stroke) {
    const fns = manualWeightFns();
    stroke.painted = 0;
    stroke.rejectedMaxBones = 0;
    stroke.skippedLocked = 0;
    if (!fns) return;
    const bones = ensureBones(state);
    const lockedBoneIds = bones.filter(b => b.locked).map(b => b.id);
    const validBoneIds = bones.map(b => b.id);
    for (const entry of stroke.entries.values()) {
      if (stroke.brushMode === "release") {
        const result = fns.buildManualReleaseDiff({
          mesh: entry.mesh, indexes: [...entry.releaseIndexes]
        });
        entry.diff = result.diff;
        stroke.painted += result.released;
        stroke.skippedLocked += result.skippedLocked;
      } else {
        const result = fns.buildManualWeightDiff({
          mesh: entry.mesh, boneId: stroke.boneId, stamps: entry.stamps,
          lockedBoneIds, validBoneIds
        });
        entry.diff = result.diff;
        stroke.painted += result.painted;
        stroke.rejectedMaxBones += result.rejectedMaxBones;
        stroke.skippedLocked += result.skippedLocked;
      }
    }
    // drawBones が差分を重ねて描けるよう参照を共有する。
    stroke.diffs = new Map(
      [...stroke.entries.values()].map(entry => [entry.part.id, entry]));
  }

  function strokeStatusText(stroke) {
    const verb = stroke.brushMode === "erase" ? "消しました"
      : stroke.brushMode === "release" ? "自動に戻します" : "塗りました";
    let text = `🖌 頂点${stroke.painted}個を${verb}（指を離すと確定・Undo1回）`;
    if (stroke.rejectedMaxBones) {
      text += `／4骨上限で${stroke.rejectedMaxBones}件は塗れませんでした`;
    }
    if (stroke.skippedLocked) {
      text += `／🔒頂点${stroke.skippedLocked}個はそのまま`;
    }
    return text;
  }

  function cancelManualStroke(reason = null, refreshPanel = false) {
    const weight = boneEditor.weight;
    if (!weight?.stroke) { if (weight) weight.brushCursor = null; return false; }
    weight.stroke = null; // 差分を捨てるだけ＝完全無変更
    weight.brushCursor = null;
    if (refreshPanel) refresh();
    if (reason) setManualStatus(reason);
    state.requestRender?.();
    return true;
  }
  state.cancelBoneWeightBrush = (reason = null) =>
    cancelManualStroke(reason || "手動ブラシをキャンセルしました（何も変わっていません）", true);

  state.isBoneWeightBrushActive = () => manualBrushBlockReason() === null;

  state.beginBoneWeightBrush = point => {
    const reason = manualBrushBlockReason();
    if (reason) {
      setManualStatus(reason);
      return { handled: false, mutated: false, reason };
    }
    const center = brushPoint(point);
    if (!center) return { handled: false, mutated: false, reason: "座標がありません" };
    const weight = weightState();
    const bone = selectedBone(state);
    cancelManualStroke(); // 前の未確定ストロークは残さない
    const entries = new Map();
    for (const row of selectedWeightRows()) {
      entries.set(row.part.id, {
        part: row.part, mesh: row.mesh,
        stamps: [], releaseIndexes: new Set(), diff: new Map()
      });
    }
    // 対象骨・パーツ・ブラシ設定は開始時に固定する。
    const stroke = {
      boneId: bone.id,
      brushMode: weight.brushMode,
      brushSize: weight.brushSize,
      brushStrength: weight.brushStrength,
      entries, diffs: new Map(),
      lastPoint: center,
      painted: 0, rejectedMaxBones: 0, skippedLocked: 0
    };
    weight.stroke = stroke;
    weight.manualBoneId = bone.id;
    weight.manualHeatPartIds = [...entries.keys()];
    weight.brushCursor = { x: center.x, y: center.y, radius: stroke.brushSize };
    collectBrushStamps(stroke, center, 1);
    rebuildStrokeDiff(stroke);
    setManualStatus(strokeStatusText(stroke));
    state.requestRender?.();
    return { handled: true, mutated: false, painted: stroke.painted };
  };

  state.moveBoneWeightBrush = point => {
    const weight = boneEditor.weight;
    const stroke = weight?.stroke;
    if (!stroke) return { handled: false, mutated: false };
    const center = brushPoint(point);
    if (!center) return { handled: false, mutated: false };
    const distance = Math.hypot(
      center.x - stroke.lastPoint.x, center.y - stroke.lastPoint.y);
    weight.brushCursor = { x: center.x, y: center.y, radius: stroke.brushSize };
    if (distance < 1) { state.requestRender?.(); return { handled: true, mutated: false }; }
    // 高速移動で隙間が空かないよう線分補間で刻む。増減量は移動距離に
    // 比例させ、同じ場所で止まっても際限なく増えないようにする。
    const step = Math.max(4, stroke.brushSize / 2);
    const steps = Math.max(1, Math.ceil(distance / step));
    const scale = Math.min(1, distance / Math.max(1, stroke.brushSize * 0.5)) / steps;
    for (let i = 1; i <= steps; i += 1) {
      collectBrushStamps(stroke, {
        x: stroke.lastPoint.x + (center.x - stroke.lastPoint.x) * i / steps,
        y: stroke.lastPoint.y + (center.y - stroke.lastPoint.y) * i / steps
      }, scale);
    }
    stroke.lastPoint = center;
    rebuildStrokeDiff(stroke);
    // ドラッグ中はパネル再構築しない（ステータスと描画だけ更新）。
    setManualStatus(strokeStatusText(stroke));
    state.requestRender?.();
    return { handled: true, mutated: false, painted: stroke.painted };
  };

  state.finishBoneWeightBrush = () => {
    const weight = boneEditor.weight;
    const stroke = weight?.stroke;
    if (!stroke) return { handled: false, mutated: false, changed: 0 };
    const fns = manualWeightFns();
    weight.stroke = null;
    weight.brushCursor = null;
    if (!fns || stroke.painted === 0) {
      refresh();
      setManualStatus(stroke.painted === 0
        ? "塗れた頂点がありませんでした（何も変わっていません）" +
          (stroke.rejectedMaxBones
            ? `／4骨上限で${stroke.rejectedMaxBones}件は塗れませんでした` : "")
        : "手動ブラシの更新反映待ちです（何も変わっていません）");
      state.requestRender?.();
      return { handled: true, mutated: false, changed: 0 };
    }
    recordHistory(state); // 変更前（Undo1回で戻る）
    let changed = 0;
    for (const entry of stroke.entries.values()) {
      changed += fns.applyManualWeightDiff(
        entry.mesh, entry.diff, { part: entry.part }) || 0;
    }
    recordHistory(state); // 変更後
    if (state.project) state.project.modified = true;
    invalidateWeightPreview();
    refresh();
    setManualStatus(
      `🖌 頂点${changed}個に手動ウェイトを適用しました（Undo1回で戻せます）` +
      (stroke.rejectedMaxBones
        ? `／4骨上限で${stroke.rejectedMaxBones}件は塗れませんでした` : ""));
    state.requestRender?.();
    return { handled: true, mutated: changed > 0, changed };
  };
  // event系接続用の別名（次ファイルで使う入口）。
  state.handleBoneWeightBrushDown = state.beginBoneWeightBrush;
  state.handleBoneWeightBrushMove = state.moveBoneWeightBrush;
  state.handleBoneWeightBrushUp = state.finishBoneWeightBrush;
  state.handleBoneWeightBrushCancel = state.cancelBoneWeightBrush;

  // computeAutoBoneWeights の戻り（頂点同順）から候補骨への合計を取り出す。
  // 形式ゆれ（配列／マップ／{weights}）に耐える読み取り専用ヘルパー。
  function entryWeightTotal(entry, candidateIds) {
    if (entry == null) return 0;
    if (typeof entry === "number") return entry;
    const list = Array.isArray(entry) ? entry
      : Array.isArray(entry.weights) ? entry.weights
      : entry.weights && typeof entry.weights === "object" ? Object.entries(entry.weights)
          .map(([boneId, weight]) => ({ boneId, weight }))
      : Object.entries(entry)
          .filter(([, v]) => typeof v === "number")
          .map(([boneId, weight]) => ({ boneId, weight }));
    let total = 0;
    for (const item of list) {
      const id = item?.boneId ?? item?.id;
      const w = item?.weight ?? item?.value;
      if (candidateIds.includes(id) && Number.isFinite(w)) total += w;
    }
    return total;
  }

  // プレビュー計算。実データ（頂点・骨角度）は書き換えない。
  function computeWeightPreview() {
    const bone = selectedBone(state);
    const weight = weightState();
    if (!bone) { weight.preview = null; weight.previewKey = null; return null; }
    const candidateIds = candidateBoneIds(bone, weight.includeChildren);
    const rows = selectedWeightRows();
    const key = JSON.stringify([
      bone.id, weight.includeChildren, weight.spread, candidateIds,
      rows.map(row => row.part.id),
      ensureBones(state).map(b => [b.id, b.x, b.y, b.tipX, b.tipY])
    ]);
    if (weight.preview && weight.previewKey === key) return weight.preview;
    const bones = ensureBones(state);
    const parts = [];
    let vertexCount = 0;
    let weightedCount = 0;
    let maxWeight = 0;
    for (const { part, mesh } of rows) {
      const { width, height } = partSize(part);
      const arr = computeAutoBoneWeights({
        part, width, height, mesh, bones,
        candidateIds, spread: weight.spread
      });
      const totals = mesh.vertices.map((_, index) =>
        entryWeightTotal(Array.isArray(arr) ? arr[index] : null, candidateIds));
      vertexCount += mesh.vertices.length;
      weightedCount += totals.filter(w => w > 0.001).length;
      maxWeight = Math.max(maxWeight, ...totals, 0);
      parts.push({ partId: part.id, mesh, arr, totals });
    }
    weight.preview = { candidateIds, parts, vertexCount, weightedCount, maxWeight };
    weight.previewKey = key;
    return weight.preview;
  }

  function guidance() {
    const count = ensureBones(state).length;
    if (!boneEditor.ready) {
      return "更新の反映待ちです。10分ほど待って画面を再読み込みしてから骨を使ってね（古い保存処理のままだと骨が消えるため止めています）";
    }
    if (boneEditor.mode === "weight") {
      const weightBone = selectedBone(state);
      if (!weightBone) return `ウェイトを付ける骨を選んでね（骨 ${count}個）`;
      if (weightBone.locked) return `🔒 ${weightBone.name}は固定中のためウェイト候補から除外されます。🔓にしてから付けてね`;
      if (!boneEditor.weightReady) {
        return `🎨 ${weightBone.name}: プレビューは見られます。適用は更新反映待ちです（置く・回すは使えます）`;
      }
      if (boneEditor.weight?.subMode === "manual") {
        if (!boneEditor.manualReady) {
          return `🖌 ${weightBone.name}: 手動ブラシは更新反映待ちです（自動ウェイト・置く・回すは使えます）`;
        }
        return `🖌 ${weightBone.name}: 元の姿勢でキャンバスをなぞって塗ってね（指を離すと確定・Undo1回）`;
      }
      return `🎨 ${weightBone.name}: 対象パーツと広さを決めてプレビューを見てから適用してね`;
    }
    if (boneEditor.mode === "link") {
      if (!boneEditor.linkReady || !linkFns()) {
        return `連動機能の更新反映待ちです（骨 ${count}個）。置く・回す・ウェイトは使えます`;
      }
      const linkBone = selectedBone(state);
      if (!linkBone) return `連動させる骨を選んでね（骨 ${count}個）`;
      const offset = linkOffsetOf(linkBone.id);
      return `🔗 ${linkBone.name}: 連動${boneBindingsOf(linkBone.id).length}件` +
        (offset ? `／今の連動オフセット ${Math.round(offset)}°` : "") +
        (linkBone.locked ? "（🔒固定中は駆動しません）" : "") +
        "。パラメータを選んで角度を決めてね（基準値では0°）";
    }
    if (boneEditor.mode === "rotate") {
      if (!boneEditor.rotateReady) {
        return `回転機能の更新反映待ちです（骨 ${count}個）。置く・編集は使えます`;
      }
      const rotateBone = selectedBone(state);
      if (!rotateBone) return `骨を選んで回してね（骨 ${count}個）`;
      const hand = Math.round(wrapBoneAngle(rotateBone.rotation));
      const offset = Math.round(linkOffsetOf(rotateBone.id));
      return offset
        ? `🔄 ${rotateBone.name}: 手${hand}°＋連動${offset}°＝実効${Math.round(wrapBoneAngle(hand + offset))}°。スライダーは手の角度だけを変えます`
        : `🔄 ${rotateBone.name}: ${hand}°。スライダーか骨の線ドラッグで回せます`;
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
    const weight = boneEditor.mode === "weight" ? weightState() : null;
    const link = boneEditor.mode === "link" ? linkState() : null;
    const linkParameters = link ? (state.parameters || []) : [];
    if (link && bone && !parameterOf(link.parameterId)) {
      link.parameterId = linkParameters[0]?.id || null;
    }
    const linkBinding = link && bone
      ? linkBindingFor(bone.id, link.parameterId) : null;
    const linkMin = linkBinding ? linkBinding.outputMin : link?.outputMin;
    const linkMax = linkBinding ? linkBinding.outputMax : link?.outputMax;
    const linkDouble = link && link.parameterId
      ? doubleDriveNames(link.parameterId) : [];
    const weightRows = weight ? weightPartRows() : [];
    const weightPreview = weight && weight.subMode !== "manual" &&
        bone && !bone.locked
      ? computeWeightPreview() : null;
    if (weight && weight.subMode === "manual") {
      // ヒートマップ対象を現在の選択に同期（ストローク中は開始時固定を維持）。
      if (!weight.stroke) {
        weight.manualBoneId = bone?.id || null;
        weight.manualHeatPartIds = selectedWeightRows().map(row => row.part.id);
      }
    }
    const candidateBones = weightPreview
      ? bones.filter(item => weightPreview.candidateIds.includes(item.id)) : [];
    const lockedCandidateNames = weight && bone
      ? bones.filter(item =>
          (item.id === bone.id ||
            (weight.includeChildren && descendants.has(item.id))) && item.locked)
          .map(item => item.name)
      : [];

    panel.innerHTML = `
      <div class="panel-title">🦴 骨（ボーン）</div>
      <div class="bone-status" style="font-size:13px;line-height:1.5;margin:6px 0;">${guidance()}</div>
      <div style="display:flex;gap:6px;margin:6px 0;">
        <button type="button" data-bone-action="mode-place" style="${btnStyle};flex:1;${boneEditor.mode === "place" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">✏️ 置く</button>
        <button type="button" data-bone-action="mode-rotate" style="${btnStyle};flex:1;${boneEditor.mode === "rotate" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🔄 回す</button>
        <button type="button" data-bone-action="mode-weight" style="${btnStyle};flex:1;${boneEditor.mode === "weight" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🎨 ウェイト</button>
        <button type="button" data-bone-action="mode-link" style="${btnStyle};flex:1;${boneEditor.mode === "link" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🔗 連動</button>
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
                🦴 ${item.name}${wrapBoneAngle(item.rotation) !== 0 ? `　${Math.round(wrapBoneAngle(item.rotation))}°` : ""}${boneBindingsOf(item.id).length ? " 🔗" : ""}${item.locked ? " 🔒" : ""}${item.visible === false ? "（非表示）" : ""}
              </button>
              <button type="button" data-bone-visible="${item.id}" aria-label="表示切替" style="${btnStyle}">${item.visible === false ? "🙈" : "👁"}</button>
              <button type="button" data-bone-lock="${item.id}" aria-label="ロック切替" style="${btnStyle}">${item.locked ? "🔒" : "🔓"}</button>
            </div>`).join("")}
      </div>
      ${bone && boneEditor.mode === "rotate" ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
        <div style="font-size:14px;">🦴 ${bone.name} の手の角度
          <span class="bone-angle-value" style="font-weight:bold;">${Math.round(wrapBoneAngle(bone.rotation))}°</span>
          ${linkOffsetOf(bone.id) ? `<span style="font-size:13px;">＋連動${Math.round(linkOffsetOf(bone.id))}°＝実効${Math.round(wrapBoneAngle(wrapBoneAngle(bone.rotation) + linkOffsetOf(bone.id)))}°</span>` : ""}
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
        <button type="button" data-bone-action="angle-all-zero" style="${btnStyle}" ${boneEditor.rotateReady ? "" : "disabled"}>全部の骨の手の角度を0°に戻す</button>
        <div style="font-size:12px;color:#888;line-height:1.5;">骨の線をドラッグしても回せます。🔒の骨は角度固定（親を回すとついて回ります）。🔗連動のオフセットはそのままです（基準値に戻すと0°になります）。</div>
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
            ? `本当に消す？子骨${childCount}個は親へ付け替わり、この骨のウェイトと連動${boneBindingsOf(bone.id).length}件も除去されます（Undoで全部同時に戻ります）`
            : `🗑 この骨を消す（子骨${childCount}個・ウェイト・連動${boneBindingsOf(bone.id).length}件も除去）`}
        </button>
      </div>` : ""}
      ${boneEditor.mode === "weight" ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
        ${!bone ? '<div style="font-size:13px;color:#888;">骨を選んでね</div>' : `
        <div style="font-size:14px;">🎨 対象骨: 🦴 ${bone.name}${bone.visible === false ? "（非表示でもスキニングは有効です）" : ""}</div>
        ${bone.locked ? '<div style="font-size:13px;color:#c2185b;">🔒 固定中の骨はウェイト候補から除外されます。🔓にしてから付けてね</div>' : ""}
        <div style="display:flex;gap:6px;">
          <button type="button" data-bone-action="weight-sub-auto" style="${btnStyle};flex:1;${weight.subMode !== "manual" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🎨 自動</button>
          <button type="button" data-bone-action="weight-sub-manual" style="${btnStyle};flex:1;${weight.subMode === "manual" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🖌 手動ブラシ</button>
        </div>
        ${weight.subMode !== "manual" ? `
        <label style="display:flex;align-items:center;gap:8px;font-size:14px;min-height:44px;">
          <input type="checkbox" class="bone-weight-children" ${weight.includeChildren ? "checked" : ""}
            style="width:24px;height:24px;"> 子骨も含める
        </label>
        <div style="font-size:13px;">候補骨: ${candidateBones.length
          ? candidateBones.map(item => `${item.name}${item.visible === false ? "（非表示・スキニング有効）" : ""}`).join("、")
          : "なし"}${lockedCandidateNames.length
          ? `<br>🔒除外: ${lockedCandidateNames.join("、")}（固定中のため）` : ""}</div>
        <label style="font-size:13px;">広さ <span class="bone-weight-spread-value" style="font-weight:bold;">${weight.spread.toFixed(1)}</span>
          <input type="range" class="bone-weight-spread" min="0.2" max="3" step="0.1"
            value="${weight.spread}" style="width:100%;min-height:44px;">
        </label>` : ""}
        <div style="font-size:13px;font-weight:bold;">対象パーツ</div>
        ${weightRows.length === 0
          ? '<div style="font-size:13px;color:#888;">パーツがありません</div>'
          : weightRows.map(row => `
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;min-height:44px;${row.reason ? "color:#aaa;" : ""}">
            <input type="checkbox" class="bone-weight-part" value="${row.part.id}"
              ${!row.reason && (weight.partIds === null || weight.partIds.has(row.part.id)) ? "checked" : ""}
              ${row.reason ? "disabled" : ""} style="width:24px;height:24px;">
            <span>${row.part.name || row.part.id}（${row.mesh
              ? `メッシュ有・頂点${row.mesh.vertices?.length || 0}・ウェイト${hasBoneWeights(row.mesh) ? "有" : "無"}`
              : "メッシュ無"}）${row.reason ? ` ※${row.reason}` : ""}</span>
          </label>`).join("")}
        ${weight.subMode === "manual" ? `
        <div style="display:flex;gap:6px;">
          <button type="button" data-bone-action="brush-paint" style="${btnStyle};flex:1;${weight.brushMode === "paint" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🖌 塗る</button>
          <button type="button" data-bone-action="brush-erase" style="${btnStyle};flex:1;${weight.brushMode === "erase" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">🧽 消す</button>
          <button type="button" data-bone-action="brush-release" style="${btnStyle};flex:1;${weight.brushMode === "release" ? "border-color:#ff4d8d;color:#ff4d8d;font-weight:bold;" : ""}">↩ 自動に戻す</button>
        </div>
        <label style="font-size:13px;">ブラシの大きさ <span class="bone-brush-size-value" style="font-weight:bold;">${Math.round(weight.brushSize)}px</span>
          <input type="range" class="bone-brush-size" min="16" max="160" step="2"
            value="${Math.round(weight.brushSize)}" style="width:100%;min-height:44px;">
        </label>
        <label style="font-size:13px;">強さ <span class="bone-brush-strength-value" style="font-weight:bold;">${Math.round(weight.brushStrength * 100)}%</span>
          <input type="range" class="bone-brush-strength" min="0.05" max="1" step="0.05"
            value="${weight.brushStrength}" style="width:100%;min-height:44px;">
        </label>
        <div class="bone-manual-status" style="font-size:13px;line-height:1.5;">
          ${!boneEditor.manualReady
            ? "手動ブラシは更新反映待ちです。10分ほど待って再読み込みしてね（自動ウェイト・置く・回すは使えます）"
            : bone.locked && weight.brushMode !== "release"
              ? `🔒 ${bone.name}は固定中のため塗れません。🔓にしてから塗ってね`
              : "元の姿勢（テスト角度0°）でキャンバスをなぞって塗ってね。色付き点が対象骨のウェイト（赤いほど強い）、白い縁取りが手動頂点、灰色が🔒頂点です。指を離すと確定します"}
        </div>
        <button type="button" data-bone-action="weight-release-all" style="${btnStyle}"
          ${!boneEditor.manualReady || !boneEditor.weightReady ? "disabled" : ""}>↩ 対象パーツの手動を全部解除（自動に戻す）</button>
        <div style="font-size:12px;color:#888;line-height:1.5;">手動で塗った頂点は自動ウェイトで上書きされません。消して0にした頂点も自動で復活しません。「自動に戻す」でなぞるか一括解除すると自動の対象に戻ります。曲げた状態（テスト角度≠0）では塗れません。</div>
        ` : `
        <div class="bone-weight-preview" style="font-size:13px;line-height:1.5;">
          ${weightPreview
            ? `プレビュー: 対象${weightPreview.parts.length}パーツ／頂点${weightPreview.vertexCount}個中ウェイト付き${weightPreview.weightedCount}個／最大ウェイト${weightPreview.maxWeight.toFixed(2)}。キャンバスの色付き点がヒートマップです（赤いほど強く骨についてきます）`
            : "プレビュー: 対象骨を選ぶと表示されます"}
        </div>
        <label style="font-size:13px;">テスト角度 <span class="bone-weight-test-value" style="font-weight:bold;">${Math.round(weight.testAngle)}°</span>（プレビュー専用・適用／キャンセルで元に戻ります）
          <input type="range" class="bone-weight-test" min="-90" max="90" step="1"
            value="${Math.round(weight.testAngle)}"
            ${bone.locked ? "disabled" : ""} style="width:100%;min-height:44px;">
        </label>
        ${!boneEditor.weightReady
          ? '<div style="font-size:13px;color:#c2185b;">ウェイト適用は更新反映待ちです。10分ほど待って再読み込みしてね（置く・回す・プレビューは使えます）</div>' : ""}
        <div style="display:flex;gap:6px;">
          <button type="button" data-bone-action="weight-apply" style="${btnStyle};flex:1;"
            ${bone.locked || !boneEditor.weightReady || !weightPreview?.parts.length ? "disabled" : ""}>🎨 ウェイトを適用</button>
          <button type="button" data-bone-action="weight-cancel" style="${btnStyle};flex:1;">✕ キャンセル</button>
        </div>`}
        `}
      </div>` : ""}
      ${boneEditor.mode === "link" ? `
      <div style="display:flex;flex-direction:column;gap:6px;margin:6px 0;">
        ${!boneEditor.linkReady || !linkFns()
          ? '<div style="font-size:13px;color:#c2185b;">連動機能の更新反映待ちです。10分ほど待って画面を再読み込みしてね（置く・回す・ウェイトは使えます）</div>'
          : !bone
            ? '<div style="font-size:13px;color:#888;">連動させる骨を選んでね</div>'
            : `
        <div style="font-size:14px;">🔗 対象骨: 🦴 ${escHtml(bone.name)}${bone.locked ? " 🔒（固定中は駆動しません）" : ""}</div>
        <label style="font-size:13px;">パラメータ
          <select class="bone-link-parameter" style="width:100%;min-height:44px;font-size:16px;">
            ${linkParameters.length === 0
              ? '<option value="">パラメータがありません</option>'
              : linkParameters.map(parameter => `<option value="${escHtml(parameter.id)}" ${parameter.id === link.parameterId ? "selected" : ""}>${escHtml(parameter.name || parameter.id)}</option>`).join("")}
          </select>
        </label>
        ${linkDouble.length ? `<div style="font-size:13px;color:#c2185b;line-height:1.5;">⚠ このパラメータには既存の連動（${linkDouble.map(escHtml).join("、")}）もあります。骨と合わせて二重に動くことがあります</div>` : ""}
        <label style="font-size:13px;">最小側の角度 <span class="bone-link-min-value" style="font-weight:bold;">${Math.round(linkMin)}°</span>
          <input type="range" class="bone-link-min" min="-60" max="60" step="1"
            value="${Math.round(linkMin)}" style="width:100%;min-height:44px;">
        </label>
        <div style="display:flex;gap:6px;">
          <button type="button" data-bone-link-step="min:-5" style="${btnStyle};flex:1;">最小 −5°</button>
          <button type="button" data-bone-link-step="min:5" style="${btnStyle};flex:1;">最小 +5°</button>
        </div>
        <label style="font-size:13px;">最大側の角度 <span class="bone-link-max-value" style="font-weight:bold;">${Math.round(linkMax)}°</span>
          <input type="range" class="bone-link-max" min="-60" max="60" step="1"
            value="${Math.round(linkMax)}" style="width:100%;min-height:44px;">
        </label>
        <div style="display:flex;gap:6px;">
          <button type="button" data-bone-link-step="max:-5" style="${btnStyle};flex:1;">最大 −5°</button>
          <button type="button" data-bone-link-step="max:5" style="${btnStyle};flex:1;">最大 +5°</button>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:14px;min-height:44px;">
          <input type="checkbox" class="bone-link-reverse"
            ${linkMin > linkMax ? "checked" : ""} style="width:24px;height:24px;"> 逆向き
        </label>
        ${linkBinding ? `
        <div style="font-size:13px;">この骨×パラメータの連動があります（${linkBinding.enabled === false ? "無効" : "有効"}）。スライダーで角度を変えられます</div>
        <div style="display:flex;gap:6px;">
          <button type="button" data-bone-link-toggle="${linkBinding.id}" style="${btnStyle};flex:1;">${linkBinding.enabled === false ? "有効にする" : "無効にする"}</button>
          <button type="button" data-bone-link-delete="${linkBinding.id}" style="${btnStyle};flex:1;">🗑 連動を消す</button>
        </div>` : `
        <button type="button" data-bone-action="link-create" style="${btnStyle}"
          ${link.parameterId ? "" : "disabled"}>🔗 連動を作る</button>`}
        ${boneBindingsOf(bone.id).length ? `
        <div style="font-size:13px;font-weight:bold;">この骨の連動 ${boneBindingsOf(bone.id).length}件</div>
        ${boneBindingsOf(bone.id).map(binding => `
        <div style="display:flex;align-items:center;gap:4px;font-size:13px;">
          <span style="flex:1;">🔗 ${escHtml(parameterOf(binding.parameterId)?.name || binding.parameterId)}（${Math.round(binding.outputMin)}°〜${Math.round(binding.outputMax)}°${binding.enabled === false ? "・無効" : ""}）</span>
          <button type="button" data-bone-link-toggle="${binding.id}" style="${btnStyle}">${binding.enabled === false ? "有効" : "無効"}</button>
          <button type="button" data-bone-link-delete="${binding.id}" style="${btnStyle}">🗑</button>
        </div>`).join("")}` : ""}
        `}
      </div>` : ""}
      <div style="font-size:12px;color:#888;line-height:1.5;">
        ${boneEditor.mode === "place"
          ? "置くモードは元の姿勢で表示中（角度は保持されます）。"
          : boneEditor.mode === "weight"
            ? "ウェイトモードは確定まで実データを変えません。自動は適用、手動は指を離した時に書き込まれます（どちらもUndo1回で戻せます）。"
            : boneEditor.mode === "link"
              ? "連動は基準値で0°、スライダーや自動モーションで骨が回ります。骨の保存角度・ウェイトは変わりません（合計±60°まで、🔒の骨は駆動しません）。"
              : "回すモードでは手の角度だけが変わります。"}
        非表示の骨もスキニングは有効です。非表示にしても骨・ウェイトデータは消えません。
      </div>`;

    panel.querySelectorAll("[data-bone-select]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardReady()) return;
        finishSliderSession(false);
        finishLinkSession(false);
        cancelManualStroke(); // 対象変更で未確定ストロークを残さない
        restoreTestAngle();
        if (boneEditor.weight) boneEditor.weight.previewKey = null;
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
        cancelManualStroke();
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

    const weightChildren = panel.querySelector(".bone-weight-children");
    weightChildren?.addEventListener("change", () => {
      weightState().includeChildren = weightChildren.checked;
      refresh();
      state.requestRender?.();
    });
    panel.querySelectorAll(".bone-weight-part").forEach(element => {
      element.addEventListener("change", () => {
        cancelManualStroke(); // 対象変更で未確定ストロークを残さない
        const weight = weightState();
        if (weight.partIds === null) {
          weight.partIds = new Set(selectedWeightRows().map(row => row.part.id));
        }
        if (element.checked) weight.partIds.add(element.value);
        else weight.partIds.delete(element.value);
        refresh();
        state.requestRender?.();
      });
    });
    const spreadSlider = panel.querySelector(".bone-weight-spread");
    spreadSlider?.addEventListener("input", () => {
      // input中はパネル再構築しない（指ドラッグが切れるため）。
      const weight = weightState();
      weight.spread = Number(spreadSlider.value) || 1;
      const label = panel.querySelector(".bone-weight-spread-value");
      if (label) label.textContent = weight.spread.toFixed(1);
      const preview = computeWeightPreview();
      const previewBox = panel.querySelector(".bone-weight-preview");
      if (previewBox && preview) {
        previewBox.textContent =
          `プレビュー: 対象${preview.parts.length}パーツ／頂点${preview.vertexCount}個中ウェイト付き${preview.weightedCount}個／最大ウェイト${preview.maxWeight.toFixed(2)}。キャンバスの色付き点がヒートマップです（赤いほど強く骨についてきます）`;
      }
      state.requestRender?.();
    });
    spreadSlider?.addEventListener("change", () => refresh());
    const testSlider = panel.querySelector(".bone-weight-test");
    testSlider?.addEventListener("input", () => {
      // テスト角度はプレビュー専用。元角度を保持し、適用／キャンセル／
      // モード切替で必ず戻す。履歴には記録しない。
      if (!bone || bone.locked) return;
      const weight = weightState();
      if (weight.baseRotation === null || weight.testBoneId !== bone.id) {
        restoreTestAngle();
        weight.baseRotation = wrapBoneAngle(bone.rotation);
        weight.testBoneId = bone.id;
      }
      weight.testAngle = Number(testSlider.value) || 0;
      setBoneRotation(bones, bone.id,
        wrapBoneAngle(weight.baseRotation + weight.testAngle));
      const label = panel.querySelector(".bone-weight-test-value");
      if (label) label.textContent = `${Math.round(weight.testAngle)}°`;
      state.requestRender?.();
    });

    const brushSizeSlider = panel.querySelector(".bone-brush-size");
    brushSizeSlider?.addEventListener("input", () => {
      // input中はパネル再構築しない。
      const weight = weightState();
      weight.brushSize = Number(brushSizeSlider.value) || 64;
      const label = panel.querySelector(".bone-brush-size-value");
      if (label) label.textContent = `${Math.round(weight.brushSize)}px`;
      if (weight.brushCursor) weight.brushCursor.radius = weight.brushSize;
      state.requestRender?.();
    });
    const brushStrengthSlider = panel.querySelector(".bone-brush-strength");
    brushStrengthSlider?.addEventListener("input", () => {
      const weight = weightState();
      weight.brushStrength = Number(brushStrengthSlider.value) || 0.35;
      const label = panel.querySelector(".bone-brush-strength-value");
      if (label) {
        label.textContent = `${Math.round(weight.brushStrength * 100)}%`;
      }
    });

    // ---- Stage 5 連動イベント ----
    const linkParameterSelect = panel.querySelector(".bone-link-parameter");
    linkParameterSelect?.addEventListener("change", () => {
      finishLinkSession(false);
      const link = linkState();
      link.parameterId = linkParameterSelect.value || null;
      const existing = bone ? linkBindingFor(bone.id, link.parameterId) : null;
      if (existing) {
        link.outputMin = existing.outputMin;
        link.outputMax = existing.outputMax;
      } else {
        link.outputMin = -10;
        link.outputMax = 10;
      }
      refresh();
      setStatus(guidance());
      state.requestRender?.();
    });
    for (const side of ["min", "max"]) {
      const slider = panel.querySelector(`.bone-link-${side}`);
      slider?.addEventListener("input", () => {
        // input中はパネル再構築しない（指ドラッグが切れるため）。
        if (!boneEditor.linkReady || !linkFns() || !bone) return;
        const link = linkState();
        const value = Math.max(-60, Math.min(60, Number(slider.value) || 0));
        const label = panel.querySelector(`.bone-link-${side}-value`);
        if (label) label.textContent = `${Math.round(value)}°`;
        const binding = linkBindingFor(bone.id, link.parameterId);
        if (!binding) {
          if (side === "min") link.outputMin = value; else link.outputMax = value;
          return;
        }
        if (!link.session) {
          link.session = {
            bindingId: binding.id,
            startMin: binding.outputMin, startMax: binding.outputMax
          };
          recordHistory(state); // 変更前を1回だけ
        }
        if (link.session.bindingId !== binding.id) return;
        linkFns().setBindingRange(state, binding.id,
          binding.inputMin, binding.inputMax,
          side === "min" ? value : binding.outputMin,
          side === "max" ? value : binding.outputMax,
          binding.neutralValue);
        setStatus(`🔗 ${bone.name}: ${Math.round(binding.outputMin)}°〜${Math.round(binding.outputMax)}°`);
        state.requestRender?.();
      });
      slider?.addEventListener("change", () => finishLinkSession(true));
      slider?.addEventListener("pointercancel", () => finishLinkSession(true));
      slider?.addEventListener("lostpointercapture", () => finishLinkSession(true));
    }
    panel.querySelectorAll("[data-bone-link-step]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardLink() || !bone) return;
        const [side, deltaText] = element.dataset.boneLinkStep.split(":");
        const delta = Number(deltaText) || 0;
        const link = linkState();
        const binding = linkBindingFor(bone.id, link.parameterId);
        const clamp = value => Math.max(-60, Math.min(60, value));
        if (!binding) {
          if (side === "min") link.outputMin = clamp(link.outputMin + delta);
          else link.outputMax = clamp(link.outputMax + delta);
          refresh();
          return;
        }
        finishLinkSession(false);
        recordHistory(state);
        linkFns().setBindingRange(state, binding.id,
          binding.inputMin, binding.inputMax,
          side === "min" ? clamp(binding.outputMin + delta) : binding.outputMin,
          side === "max" ? clamp(binding.outputMax + delta) : binding.outputMax,
          binding.neutralValue);
        recordHistory(state);
        if (state.project) state.project.modified = true;
        refresh();
        setStatus(`🔗 ${bone.name}: ${Math.round(binding.outputMin)}°〜${Math.round(binding.outputMax)}°`);
        state.requestRender?.();
      });
    });
    const linkReverse = panel.querySelector(".bone-link-reverse");
    linkReverse?.addEventListener("change", () => {
      if (!guardLink() || !bone) { refresh(); return; }
      const link = linkState();
      const binding = linkBindingFor(bone.id, link.parameterId);
      if (!binding) {
        [link.outputMin, link.outputMax] = [link.outputMax, link.outputMin];
        refresh();
        return;
      }
      finishLinkSession(false);
      recordHistory(state);
      linkFns().setBindingRange(state, binding.id,
        binding.inputMin, binding.inputMax,
        binding.outputMax, binding.outputMin, binding.neutralValue);
      recordHistory(state);
      if (state.project) state.project.modified = true;
      refresh();
      setStatus(`🔗 ${bone.name}: ${linkReverse.checked ? "逆向きにしました" : "通常向きに戻しました"}`);
      state.requestRender?.();
    });
    panel.querySelectorAll("[data-bone-link-toggle]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardLink()) return;
        const binding = (state.bindings || []).find(
          item => item.id === element.dataset.boneLinkToggle);
        if (!binding) return;
        finishLinkSession(false);
        recordHistory(state);
        linkFns().setBindingEnabled(state, binding.id, binding.enabled === false);
        recordHistory(state);
        if (state.project) state.project.modified = true;
        refresh();
        setStatus(binding.enabled === false
          ? "🔗 連動を無効にしました（Undo1回で戻せます）"
          : "🔗 連動を有効にしました（Undo1回で戻せます）");
        state.requestRender?.();
      });
    });
    panel.querySelectorAll("[data-bone-link-delete]").forEach(element => {
      element.addEventListener("click", () => {
        if (!guardLink()) return;
        const binding = (state.bindings || []).find(
          item => item.id === element.dataset.boneLinkDelete);
        if (!binding) return;
        finishLinkSession(false);
        recordHistory(state);
        linkFns().removeBinding(state, binding.id);
        recordHistory(state);
        if (state.project) state.project.modified = true;
        refresh();
        setStatus("🗑 連動を消しました（Undo1回で戻せます）");
        state.requestRender?.();
      });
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
    if (["mode-place", "mode-rotate", "mode-weight", "mode-link"].includes(action)) {
      finishSliderSession(false);
      finishLinkSession(false);
      cancelManualStroke(); // モード切替で未確定ストロークを残さない
      restoreTestAngle(); // モード切替でテスト角度を必ず戻す
      boneEditor.rotateStart = null;
      boneEditor.mode = action === "mode-rotate" ? "rotate"
        : action === "mode-weight" ? "weight"
        : action === "mode-link" ? "link" : "place";
      if (boneEditor.mode !== "place") {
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
    if (action === "link-create") {
      if (!guardLink()) return;
      if (!bone) { setStatus("連動させる骨を選んでね"); return; }
      const link = linkState();
      const parameter = parameterOf(link.parameterId);
      if (!parameter) { setStatus("パラメータを選んでね"); return; }
      if (linkBindingFor(bone.id, parameter.id)) {
        setStatus(`この骨には「${parameter.name || parameter.id}」の連動がすでにあります。角度はスライダーで変えてね`);
        refresh();
        return;
      }
      finishLinkSession(false);
      recordHistory(state); // 変更前（Undo1回で戻る）
      let binding = null;
      try {
        binding = linkFns().createBinding(state, {
          parameterId: parameter.id,
          targetType: "bone",
          targetId: bone.id,
          property: "rotation",
          outputMin: link.outputMin,
          outputMax: link.outputMax
        });
      } catch (error) {
        refresh();
        setStatus(error?.message || "連動を作れませんでした");
        return;
      }
      recordHistory(state); // 変更後
      if (state.project) state.project.modified = true;
      refresh();
      setStatus(`🔗 ${bone.name}を「${parameter.name || parameter.id}」に連動しました（${Math.round(binding.outputMin)}°〜${Math.round(binding.outputMax)}°・基準値では0°・Undo1回で戻せます）` +
        (bone.locked ? "。🔒固定中は駆動しません" : ""));
      state.requestRender?.();
      return;
    }
    if (action === "weight-sub-auto" || action === "weight-sub-manual") {
      cancelManualStroke();
      restoreTestAngle(); // 手動は元の姿勢前提。自動へ戻る時も角度を残さない
      weightState().subMode = action === "weight-sub-manual" ? "manual" : "auto";
      refresh();
      setStatus(guidance());
      state.requestRender?.();
      return;
    }
    if (["brush-paint", "brush-erase", "brush-release"].includes(action)) {
      cancelManualStroke();
      weightState().brushMode = action === "brush-erase" ? "erase"
        : action === "brush-release" ? "release" : "paint";
      refresh();
      setStatus(action === "brush-erase"
        ? "🧽 消す: なぞった頂点の対象骨ウェイトを減らします（0まで消すと自動で復活しません）"
        : action === "brush-release"
          ? "↩ 自動に戻す: なぞった頂点の手動状態を解除します（次の自動適用で再計算されます）"
          : "🖌 塗る: なぞった頂点に対象骨のウェイトを塗ります");
      state.requestRender?.();
      return;
    }
    if (action === "weight-release-all") {
      if (!guardManual()) return;
      cancelManualStroke();
      const fns = manualWeightFns();
      const rows = selectedWeightRows();
      const built = rows.map(row => ({
        row, result: fns.buildManualReleaseDiff({ mesh: row.mesh })
      }));
      const total = built.reduce((sum, item) => sum + item.result.released, 0);
      const skipped = built.reduce(
        (sum, item) => sum + item.result.skippedLocked, 0);
      if (total === 0) {
        setManualStatus("手動頂点がありませんでした（何も変わっていません）" +
          (skipped ? `／🔒頂点${skipped}個はそのまま` : ""));
        return;
      }
      recordHistory(state); // 変更前（Undo1回で戻る）
      let changed = 0;
      for (const { row, result } of built) {
        changed += fns.applyManualWeightDiff(
          row.mesh, result.diff, { part: row.part }) || 0;
      }
      recordHistory(state); // 変更後
      if (state.project) state.project.modified = true;
      invalidateWeightPreview();
      refresh();
      setManualStatus(
        `↩ 頂点${changed}個の手動状態を解除しました（自動ウェイトの対象に戻ります・Undo1回で戻せます）` +
        (skipped ? `／🔒頂点${skipped}個はそのまま` : ""));
      state.requestRender?.();
      return;
    }
    if (action === "weight-cancel") {
      // プレビューは実データを変えていない。テスト角度だけ戻す。
      restoreTestAngle();
      refresh();
      setStatus("ウェイトプレビューをキャンセルしました（何も変わっていません）");
      state.requestRender?.();
      return;
    }
    if (action === "weight-apply") {
      if (!guardWeight()) return;
      if (!bone) return;
      if (bone.locked) {
        setStatus("🔒 固定中の骨はウェイト候補から除外されます。🔓にしてから付けてね");
        return;
      }
      restoreTestAngle(); // 適用前に元角度へ戻してから記録する
      const preview = computeWeightPreview();
      if (!preview?.parts.length) {
        setStatus("対象パーツがありません（メッシュ有・🔒でないパーツを選んでね）");
        refresh();
        return;
      }
      recordHistory(state); // 変更前（Undo1回で戻る）
      let changed = 0;
      for (const entry of preview.parts) {
        changed += applyAutoBoneWeights(entry.mesh, entry.arr) || 0;
      }
      recordHistory(state); // 変更後
      if (state.project) state.project.modified = true;
      refresh();
      setStatus(`🎨 ${bone.name}のウェイトを${preview.parts.length}パーツ・頂点${changed}個に適用しました（Undo1回で戻せます）`);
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
      setStatus(`${targets.length}個の手の角度を0°に戻しました（🔗連動オフセットはそのまま）` +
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
      cancelManualStroke();
      restoreTestAngle();
      finishLinkSession(false);
      recordHistory(state);
      const removedWeights = removeBoneWeights(state.meshes || [], bone.id) || 0;
      // Stage 5: 骨の連動も一緒に除去する（同じ履歴でUndo同時復元）。
      const removedLinks = boneBindingsOf(bone.id).length;
      if (Array.isArray(state.bindings)) {
        state.bindings = state.bindings.filter(binding =>
          !(binding?.targetType === "bone" && binding.targetId === bone.id));
      }
      const reparented = deleteBone(bones, bone.id);
      state.selectedBoneId = null;
      boneEditor.confirmDeleteId = null;
      if (boneEditor.weight) boneEditor.weight.previewKey = null;
      recordHistory(state);
      refresh();
      setStatus(`骨を消しました（子骨${reparented}個を付け替え、ウェイトを頂点${removedWeights}個・連動${removedLinks}件を除去。Undoで全部同時に戻ります）`);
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
    if (boneEditor.mode === "link") {
      const fns = linkFns();
      let offsets = null;
      if (fns && boneEditor.linkReady) {
        try { offsets = fns.computeBoneRotationOffsets(state); } catch { offsets = null; }
      }
      const poses = computeBonePoses(bones, offsets);
      const hit = findBoneJointAt(bones, worldX, worldY, JOINT_SCREEN_PX / zoom, poses)
        || findBoneAt(bones, worldX, worldY, LINE_SCREEN_PX / zoom, poses);
      if (!hit) return { handled: false, mutated: false };
      finishLinkSession(false);
      state.selectedBoneId = hit.bone.id;
      boneEditor.confirmDeleteId = null;
      refresh();
      setStatus(guidance());
      return { handled: true, mutated: false };
    }
    if (boneEditor.mode === "weight") {
      if (boneEditor.weight?.subMode === "manual") {
        // ブラシON時は骨の上でも塗りを優先する。骨の切替はパネル一覧で行う。
        // 入力接続はevent系の次ファイル。ここでは選択を奪わない。
        const reason = manualBrushBlockReason();
        if (reason) setManualStatus(reason);
        return { handled: false, mutated: false };
      }
      const poses = computeBonePoses(bones);
      const hit = findBoneJointAt(bones, worldX, worldY, JOINT_SCREEN_PX / zoom, poses)
        || findBoneAt(bones, worldX, worldY, LINE_SCREEN_PX / zoom, poses);
      if (!hit) return { handled: false, mutated: false };
      restoreTestAngle();
      state.selectedBoneId = hit.bone.id;
      boneEditor.confirmDeleteId = null;
      if (boneEditor.weight) boneEditor.weight.previewKey = null;
      refresh();
      setStatus(guidance());
      return { handled: true, mutated: false };
    }
    if (boneEditor.mode === "rotate") {
      const fns = linkFns();
      let offsets = null;
      if (fns && boneEditor.linkReady) {
        try { offsets = fns.computeBoneRotationOffsets(state); } catch { offsets = null; }
      }
      const poses = computeBonePoses(bones, offsets);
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
    finishLinkSession(false);
    cancelManualStroke(); // 未確定ストロークは破棄（完全無変更）
    restoreTestAngle(); // ツール切替でもテスト角度を残さない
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
    // Stage 3マーカーが無い間はウェイト適用だけ止める（置く・回すは止めない）。
    boneEditor.weightReady = Boolean(
      boneEditor.ready &&
      history.BONE_STAGE3 &&
      serializer.BONE_STAGE3 &&
      lightExport.BONE_STAGE3_LIGHT);
    // Stage 5マーカーが無い間は連動だけ止める（他モードは止めない）。
    boneEditor.linkReady = Boolean(
      boneEditor.ready && linkFns() && serializer.BONE_STAGE5);
    refresh();
    if (!boneEditor.ready) setStatus(guidance());
  }).catch(() => {
    boneEditor.ready = false;
    boneEditor.rotateReady = false;
    boneEditor.weightReady = false;
    boneEditor.linkReady = false;
    refresh();
    setStatus(guidance());
  });

  refresh();
}
