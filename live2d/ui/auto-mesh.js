// =========================
// 自動メッシュ（全パーツ／選択パーツ）
// パーツの大きさから分割数を決めて格子メッシュを作る。
// 既存メッシュがあるパーツは同じメッシュを作り直す
// （mesh の id / 名前は保持。変形・ロック・ウェイトは
//   u/v 位置に合わせて引き継がれる。段階0b）
// 🔒パーツ／🔒メッシュはスキップする。
// 表情差分（expression:）と範囲ガイド（region:）は対象外。
//
// 使い方: live2d/main.js に2行足すだけ
//   （initializeFeaturePack の後が望ましい。無くても数秒リトライする）
//   import { initializeAutoMesh } from "./ui/auto-mesh.js?v=XXXX";
//   safe("自動メッシュ", () => initializeAutoMesh(state));
// =========================

import {
  generateMesh,
  regenerateMesh
} from "../mesh/mesh-generator.js?v=11400";
import { recordHistory } from "../core/history-manager.js?v=10100";

function toast(message) {
  let el = document.getElementById("autoMeshToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "autoMeshToast";
    el.style.cssText =
      "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);" +
      "background:rgba(40,20,35,.92);color:#fff;padding:10px 16px;" +
      "border-radius:999px;font-size:14px;z-index:9999;" +
      "opacity:0;transition:opacity .25s;pointer-events:none;" +
      "max-width:90vw;text-align:center";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.opacity = "1";
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.opacity = "0"; }, 3600);
}

function isAutoMeshTarget(part) {
  if (!part || !part.image) return false;
  const name = String(part.name || "");
  if (name.startsWith("expression:")) return false;
  if (name.startsWith("region:")) return false;
  const width = part.width || part.image.naturalWidth || part.image.width;
  const height =
    part.height || part.image.naturalHeight || part.image.height;
  return Boolean(width && height);
}

// 大きさから分割数（約64pxごとに1分割、2〜12）
export function autoMeshDivisions(part) {
  const width =
    part.width || part.image?.naturalWidth || part.image?.width || 64;
  const height =
    part.height || part.image?.naturalHeight || part.image?.height || 64;
  const clamp = value => Math.max(2, Math.min(12, Math.round(value)));
  return {
    columns: clamp(width / 64),
    rows: clamp(height / 64)
  };
}

function isLockedForAutoMesh(state, part) {
  if (part.locked) return true;
  const existing = (state.meshes || []).find(
    mesh => mesh.partId === part.id);
  return Boolean(existing?.locked);
}

function applyAutoMesh(state, parts) {
  const result = {
    created: 0, regenerated: 0, skipped: 0,
    lockedSkipped: 0, notInherited: 0
  };
  const targets = parts.filter(part => {
    if (!isAutoMeshTarget(part)) {
      result.skipped++;
      return false;
    }
    if (isLockedForAutoMesh(state, part)) {
      result.lockedSkipped++;
      return false;
    }
    return true;
  });
  if (!targets.length) return result;

  // 履歴は一括で1回だけ（undo 1回で全部戻る）
  recordHistory(state);
  try {
    for (const part of targets) {
      const { columns, rows } = autoMeshDivisions(part);
      const existing = (state.meshes || []).find(
        mesh => mesh.partId === part.id);
      if (existing) {
        const regenerated = regenerateMesh(state, existing.id, {
          columns, rows, skipHistory: true
        });
        result.notInherited +=
          regenerated.regenerateResult?.notInherited || 0;
        result.regenerated++;
      } else {
        generateMesh(state, part.id, {
          columns, rows, skipHistory: true
        });
        result.created++;
      }
    }
  } finally {
    recordHistory(state);
  }

  if (state.meshEditor) {
    state.meshEditor.selectedVertexIndex = null;
    state.meshEditor.selectedTriangleId = null;
  }
  if (state.project) state.project.modified = true;
  state.requestRender?.();
  return result;
}

export function autoMeshAllParts(state) {
  return applyAutoMesh(state, [...(state.parts || [])]);
}

export function autoMeshSelectedPart(state) {
  const part = (state.parts || []).find(
    item => item.id === state.selectedPartId);
  if (!part) return {
    created: 0, regenerated: 0, skipped: 0,
    lockedSkipped: 0, notInherited: 0, noSelection: true
  };
  return applyAutoMesh(state, [part]);
}

function existingMeshCount(state, parts) {
  return parts.filter(part =>
    isAutoMeshTarget(part) &&
    !isLockedForAutoMesh(state, part) &&
    (state.meshes || []).some(mesh => mesh.partId === part.id)
  ).length;
}

function lockedCount(state, parts) {
  return parts.filter(part =>
    isAutoMeshTarget(part) && isLockedForAutoMesh(state, part)
  ).length;
}

function report(result, scopeLabel) {
  const done = result.created + result.regenerated;
  if (!done) {
    toast(result.lockedSkipped
      ? `🔒ロック中のため${result.lockedSkipped}パーツをスキップしました`
      : "メッシュを作れるパーツがありませんでした");
    return;
  }
  toast(
    `🕸️ ${scopeLabel} ${done}パーツにメッシュを作りました` +
    `（新規${result.created}・作り直し${result.regenerated}` +
    (result.lockedSkipped ? `・🔒スキップ${result.lockedSkipped}` : "") +
    (result.skipped ? `・対象外${result.skipped}` : "") +
    (result.notInherited
      ? `・引き継げなかった頂点${result.notInherited}` : "") + "）"
  );
}

export function initializeAutoMesh(state) {
  let tries = 0;
  const addButtons = () => {
    if (document.getElementById("autoMeshAllButton")) return;
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButtons, 300);
      return;
    }

    const allButton = document.createElement("button");
    allButton.type = "button";
    allButton.id = "autoMeshAllButton";
    allButton.textContent = "🕸️ 自動メッシュ（全パーツ）";
    allButton.addEventListener("click", () => {
      const parts = [...(state.parts || [])];
      const targets = parts.filter(isAutoMeshTarget);
      if (!targets.length) {
        toast("先にパーツを読み込んでね");
        return;
      }
      const existing = existingMeshCount(state, parts);
      const locked = lockedCount(state, parts);
      if (existing && !confirm(
        `${targets.length - locked}パーツに自動メッシュを作ります。\n` +
        `うち${existing}パーツは既存メッシュを作り直します` +
        "（変形・ロック・ウェイトは引き継がれます）。\n" +
        (locked ? `🔒ロック中${locked}パーツはスキップします。\n` : "") +
        "よろしいですか？（undoで戻せます）")) {
        return;
      }
      try {
        report(autoMeshAllParts(state), "全パーツ");
      } catch (error) {
        console.error(error);
        alert("自動メッシュに失敗しました: " + error.message);
      }
    });
    grid.appendChild(allButton);

    const selectedButton = document.createElement("button");
    selectedButton.type = "button";
    selectedButton.id = "autoMeshSelectedButton";
    selectedButton.textContent = "🕸️ 自動メッシュ（選択パーツ）";
    selectedButton.addEventListener("click", () => {
      const part = (state.parts || []).find(
        item => item.id === state.selectedPartId);
      if (!part || !isAutoMeshTarget(part)) {
        toast("先にメッシュを作りたいパーツを選んでね");
        return;
      }
      if (isLockedForAutoMesh(state, part)) {
        toast("🔒ロック中のためスキップしました");
        return;
      }
      if (existingMeshCount(state, [part]) && !confirm(
        "既存メッシュを作り直します" +
        "（変形・ロック・ウェイトは引き継がれます）。" +
        "よろしいですか？（undoで戻せます）")) {
        return;
      }
      try {
        report(autoMeshSelectedPart(state), "選択パーツ");
      } catch (error) {
        console.error(error);
        alert("自動メッシュに失敗しました: " + error.message);
      }
    });
    grid.appendChild(selectedButton);
  };
  addButtons();
}
