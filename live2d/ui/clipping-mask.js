// =========================
// クリッピングマスク（パーツを別パーツの形で切り抜く）
// part.clipToPartId + part.clipMode ("alpha" | "inverse")
// 描画は canvas/part-renderer.js、書き出しは ui/export-renderer.js、
// 保存は core/project-serializer.js が担当する。
//
// 使い方: live2d/main.js に2行足すだけ
//   （initializeFeaturePack の後が望ましい。無くても数秒リトライする）
//   import { initializeClippingMask } from "./ui/clipping-mask.js?v=XXXX";
//   safe("クリッピング", () => initializeClippingMask(state));
// =========================

import { recordHistory } from "../core/history-manager.js?v=10100";

function toast(message) {
  let el = document.getElementById("clippingMaskToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "clippingMaskToast";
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
  el._timer = setTimeout(() => { el.style.opacity = "0"; }, 3200);
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[char]));
}

// 対象のクリッピング連鎖を辿って循環になるか確認
function wouldCycle(state, partId, targetId) {
  const visited = new Set();
  let currentId = targetId;
  while (currentId) {
    if (currentId === partId) return true;
    if (visited.has(currentId)) return true;
    visited.add(currentId);
    const current = (state.parts || []).find(
      part => part.id === currentId);
    currentId = current?.clipToPartId || null;
  }
  return false;
}

// 選択パーツへクリッピング設定を適用（targetId が null なら解除）
export function setPartClip(state, partId, targetId, clipMode) {
  const part = (state.parts || []).find(item => item.id === partId);
  if (!part) return { ok: false, reason: "パーツが見つかりません" };

  if (targetId) {
    if (targetId === partId) {
      return { ok: false, reason: "自分自身は選べません" };
    }
    const target = (state.parts || []).find(
      item => item.id === targetId && item.image);
    if (!target) {
      return { ok: false, reason: "対象パーツが見つかりません" };
    }
    if (wouldCycle(state, partId, targetId)) {
      return {
        ok: false,
        reason: "循環してしまう組み合わせです（対象がこちらを切り抜いています）"
      };
    }
  }

  recordHistory(state);
  part.clipToPartId = targetId || null;
  part.clipMode = clipMode === "inverse" ? "inverse" : "alpha";
  recordHistory(state);

  if (state.project) state.project.modified = true;
  state.refreshPartList?.();
  state.requestRender?.();
  return { ok: true };
}

function openClippingPanel(state) {
  const part = (state.parts || []).find(
    item => item.id === state.selectedPartId);

  if (!part || !part.image) {
    toast("先に切り抜きたいパーツを選んでね");
    return;
  }

  document.getElementById("clippingMaskModal")?.remove();

  const others = (state.parts || []).filter(
    item => item.id !== part.id && item.image);

  const modal = document.createElement("div");
  modal.id = "clippingMaskModal";
  modal.style.cssText =
    "position:fixed;inset:0;background:rgba(30,15,30,.45);" +
    "z-index:9998;display:flex;align-items:flex-end;justify-content:center";
  modal.innerHTML = `
    <div style="background:#fff;color:#33222e;width:100%;max-width:480px;
      border-radius:18px 18px 0 0;padding:18px 18px 28px;
      box-sizing:border-box;font-size:15px">
      <div style="font-weight:700;font-size:17px;margin-bottom:6px">
        ✂️ クリッピングマスク</div>
      <p style="margin:0 0 12px;line-height:1.5">
        「${escapeHtml(part.name || "パーツ")}」を、選んだパーツの
        形の範囲だけ表示します。対象パーツは非表示でも
        マスクとして使えます。</p>
      <label style="display:block;margin-bottom:12px">
        切り抜く形（対象パーツ）
        <select id="clippingTargetSelect"
          style="display:block;width:100%;margin-top:6px;padding:12px;
          font-size:16px;border:1px solid #d9c3d2;border-radius:10px;
          box-sizing:border-box;background:#fff">
          <option value="">なし（切り抜かない）</option>
          ${others.map(item => `
            <option value="${escapeHtml(item.id)}"
              ${item.id === part.clipToPartId ? "selected" : ""}>
              ${escapeHtml(item.name || item.id)}
            </option>`).join("")}
        </select>
      </label>
      <label style="display:flex;align-items:center;gap:10px;
        margin-bottom:16px;padding:10px 2px">
        <input id="clippingInverseCheck" type="checkbox"
          style="width:22px;height:22px"
          ${part.clipMode === "inverse" ? "checked" : ""}>
        反転する（対象の形の外側だけ表示）
      </label>
      <div style="display:flex;gap:10px">
        <button type="button" data-clip-act="apply"
          style="flex:1;padding:14px;font-size:16px;border:0;
          border-radius:12px;background:#ff5fa2;color:#fff;font-weight:700">
          適用する</button>
        <button type="button" data-clip-act="close"
          style="flex:1;padding:14px;font-size:16px;
          border:1px solid #d9c3d2;border-radius:12px;background:#fff">
          閉じる</button>
      </div>
    </div>`;

  document.body.appendChild(modal);

  modal.addEventListener("click", event => {
    if (event.target === modal) {
      modal.remove();
      return;
    }
    const action = event.target.dataset?.clipAct;
    if (action === "close") modal.remove();
    if (action === "apply") {
      const targetId =
        modal.querySelector("#clippingTargetSelect").value || null;
      const inverse =
        modal.querySelector("#clippingInverseCheck").checked;
      const result = setPartClip(
        state, part.id, targetId, inverse ? "inverse" : "alpha");
      if (!result.ok) {
        toast(result.reason);
        return;
      }
      modal.remove();
      toast(targetId
        ? `クリッピングを設定しました${inverse ? "（反転）" : ""}`
        : "クリッピングを解除しました");
    }
  });
}

export function initializeClippingMask(state) {
  let tries = 0;
  const addButton = () => {
    if (document.getElementById("clippingMaskButton")) return;
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButton, 300);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.id = "clippingMaskButton";
    button.textContent = "✂️ クリッピング";
    button.addEventListener("click", () => openClippingPanel(state));
    grid.appendChild(button);
  };
  addButton();
}
