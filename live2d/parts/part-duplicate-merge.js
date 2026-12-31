// ?v=9200: 第4段階「複製して結合」
//
// 複数選択したパーツ、またはグループの見た目を、元のパーツを
// 削除せずに新しい1枚の画像パーツとして複製する。
// - 合成は書き出し用描画ではなく、画面と同じ通常描画経路
//   (canvas/part-renderer.js drawPartsSubset) を使う。回転・拡縮・
//   反転・anchor/pivot・不透明度・クリッピング・メッシュ・
//   ワープ/回転デフォーマー・塗装・マスク・色調補正が
//   見た目どおり焼き込まれる。
// - 元パーツは絶対に削除しない。非表示にするかどうかは
//   プレビューで選ぶ（🔒固定中は非表示化しない）。
// - 結合パーツは通常パーツ。保存形式の変更なし、Chat無変更。
// - メッシュ・デフォーマー・物理・連動・クリッピング追随などは
//   結合パーツには引き継がれない（元には全部残る）。
//   プレビューで件数を明示する。
// - Undo 1回で結合前へ戻る（履歴は前後1件ずつ）。
//   キャンセルでは状態も履歴も一切変わらない。

import {
  getPartSize,
  partPointToScreen
} from "../canvas/render-utils.js?v=10100";

const MAX_LONG_EDGE = 2048;      // これを超えたら解像度だけ落とす
const HARD_LONG_EDGE = 20000;    // これを超えたら理由を出して止める
const TRIM_MARGIN_PX = 2;

// --- 対象の判定（描画側 isPartEffectivelyVisible と同じ考え方） ---

export function isRegionGuideName(part) {
  return String(part?.name || "").startsWith("region:");
}

export function isExpressionName(part) {
  const name = String(part?.name || "");
  if (name.startsWith("region:")) return false;
  if (name.startsWith("expression:")) return true;
  if (part?.autoExpression) return true;
  const text = `${part?.category || ""} ${name}`.toLowerCase();
  return /(smile|closed|half|sad|surprise|笑い目|閉じ目|半目|困り目|笑い口|開き口|閉じ口)/.test(text)
    && /(eye|mouth|目|口|唇)/.test(text);
}

function hiddenReason(state, part) {
  if (part.visible === false) return "非表示";
  const moveHidden = (state.moveGroups || []).some(group =>
    group.visible === false
    && Array.isArray(group.memberIds)
    && group.memberIds.includes(part.id));
  if (moveHidden) return "グループが非表示";
  if (part.groupId) {
    const group = (state.partGroups || [])
      .find(item => item.id === part.groupId);
    if (group && group.visible === false) return "カテゴリが非表示";
  }
  return null;
}

// 対象確定。ids は複数選択またはグループの memberIds。
// 描画順は選択順ではなく state.parts の配列順（重なり順）。
export function planDuplicateMerge(state, ids, options = {}) {
  const group = options.group || null;
  if (group && group.visible === false) {
    return {
      error: `グループ「${group.name}」が非表示のため結合できません。`
        + "表示に戻してから実行してください。"
    };
  }

  const wanted = new Set(Array.isArray(ids) ? ids : []);
  const included = [];
  const excluded = [];

  for (const part of state.parts || []) {
    if (!wanted.has(part.id)) continue;
    if (isRegionGuideName(part)) {
      excluded.push({ part, reason: "範囲ガイド" });
      continue;
    }
    if (isExpressionName(part)) {
      excluded.push({ part, reason: "表情差分" });
      continue;
    }
    const hidden = hiddenReason(state, part);
    if (hidden) {
      excluded.push({ part, reason: hidden });
      continue;
    }
    const { width, height } = getPartSize(part);
    if (!part.image || !width || !height) {
      excluded.push({ part, reason: "画像なし" });
      continue;
    }
    included.push(part);
  }

  if (!included.length) {
    return {
      error: "結合できるパーツがありません。"
        + "表示中のパーツを選んでください。"
        + (excluded.length
          ? `（対象外: ${excluded.map(item =>
              `${item.part.name}＝${item.reason}`).join("、")}）`
          : "")
    };
  }

  const indexes = included.map(part => state.parts.indexOf(part));
  const insertIndex = Math.max(...indexes);
  const includedIds = new Set(included.map(part => part.id));
  const between = (state.parts || []).slice(
    Math.min(...indexes), insertIndex + 1)
    .filter(part => !includedIds.has(part.id)).length;

  // 結合パーツに引き継がれないものの件数（プレビューで明示）
  const meshes = (state.meshes || [])
    .filter(mesh => includedIds.has(mesh.partId)).length;
  const deformers = (state.deformers || [])
    .filter(deformer => includedIds.has(deformer.partId)).length;
  const deformerIds = new Set((state.deformers || [])
    .filter(deformer => includedIds.has(deformer.partId))
    .map(deformer => deformer.id));
  const bindings = (state.bindings || []).filter(binding =>
    (binding.targetType === "part"
      && includedIds.has(binding.targetId))
    || (binding.targetType === "deformer"
      && deformerIds.has(binding.targetId))).length;
  const lost = {
    meshes,
    deformers,
    bindings,
    clipping: included.filter(part => part.clipToPartId).length,
    paint: included.filter(part =>
      (part.paintStrokes || []).length).length,
    mask: included.filter(part =>
      (part.maskStrokes || []).length).length,
    physics: included.filter(part =>
      part.physics
      || part.physicsOffsetX || part.physicsOffsetY
      || part.physicsRotation).length,
    anchor: included.filter(part =>
      (Number.isFinite(part.anchorX) && part.anchorX !== 0.5)
      || (Number.isFinite(part.anchorY) && part.anchorY !== 0.5)
      || (Number.isFinite(part.pivotX) && part.pivotX !== 0.5)
      || (Number.isFinite(part.pivotY) && part.pivotY !== 0.5)).length
  };

  const lockedIncluded = included.filter(part => part.locked);
  const bounds = computeMergeBounds(state, included);
  if (!bounds) {
    return { error: "パーツの位置・大きさを確認できませんでした。" };
  }
  const longEdge = Math.max(bounds.width, bounds.height);
  if (!Number.isFinite(longEdge) || longEdge > HARD_LONG_EDGE) {
    return {
      error: `対象が大きすぎます（長辺約${Math.round(longEdge)}px）。`
        + "分けて結合してください。"
    };
  }

  const defaultName = group
    ? `${group.name} 結合`
    : included.length === 1
      ? `${included[0].name} 結合`
      : `${included[0].name}ほか${included.length - 1}個 結合`;

  return {
    group,
    included,
    excluded,
    insertIndex,
    between,
    lost,
    lockedIncluded,
    bounds,
    defaultName
  };
}

// 外接矩形（ワールド座標）。四隅＋メッシュ頂点＋ワープ頂点の
// 和集合に余白を足す。はみ出しは描画後の縁チェックで広げ直す。
export function computeMergeBounds(state, parts, extraMargin = 0) {
  const copy = { ...state, zoom: 1, panX: 0, panY: 0 };
  let minX = Infinity, minY = Infinity;
  let maxX = -Infinity, maxY = -Infinity;
  const add = point => {
    if (!point || !Number.isFinite(point.x)
        || !Number.isFinite(point.y)) return;
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  };

  for (const part of parts) {
    const { width, height } = getPartSize(part);
    for (const [lx, ly] of
        [[0, 0], [width, 0], [width, height], [0, height]]) {
      add(partPointToScreen(copy, part, lx, ly));
    }
    const mesh = (state.meshes || [])
      .find(item => item.partId === part.id);
    for (const vertex of mesh?.vertices || []) {
      add(partPointToScreen(copy, part, vertex.x, vertex.y));
    }
    const warp = (state.deformers || []).find(deformer =>
      deformer.partId === part.id && deformer.warp?.vertices);
    for (const vertex of warp?.warp.vertices || []) {
      // ワープ頂点はワールド寄りの座標。近似として候補に入れ、
      // 足りなければ縁チェックで広げ直す。
      add({ x: vertex.x, y: vertex.y });
      add(partPointToScreen(copy, part,
        vertex.x - (part.x || 0), vertex.y - (part.y || 0)));
    }
  }

  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) {
    return null;
  }
  const margin = Math.max(16,
    Math.min(256, Math.max(maxX - minX, maxY - minY) * 0.1))
    + extraMargin;
  return {
    x: minX - margin,
    y: minY - margin,
    width: (maxX - minX) + margin * 2,
    height: (maxY - minY) + margin * 2
  };
}

// アルファ範囲（閾値0＝完全透明だけ切る、余白2px残す）
export function alphaTrimBounds(data, width, height) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  const touchesEdge = minX === 0 || minY === 0
    || maxX === width - 1 || maxY === height - 1;
  minX = Math.max(0, minX - TRIM_MARGIN_PX);
  minY = Math.max(0, minY - TRIM_MARGIN_PX);
  maxX = Math.min(width - 1, maxX + TRIM_MARGIN_PX);
  maxY = Math.min(height - 1, maxY + TRIM_MARGIN_PX);
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    touchesEdge
  };
}

// 合成してトリム済み canvas と配置情報を返す。
// drawSubset は通常描画の入口（テストでは差し替え可能）。
export async function renderDuplicateMerge(state, plan, drawSubset) {
  let bounds = plan.bounds;
  let result = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const longEdge = Math.max(bounds.width, bounds.height);
    const scale = Math.min(1, MAX_LONG_EDGE / longEdge);
    const canvasWidth = Math.max(1, Math.ceil(bounds.width * scale));
    const canvasHeight = Math.max(1, Math.ceil(bounds.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const context = canvas.getContext("2d",
      { willReadFrequently: true });
    if (!context) throw new Error("描画用キャンバスを作れませんでした。");

    // 状態の浅いコピー。パーツも浅く複製する（クリッピング処理が
    // opacity を一時的に書き換えるため、元を直接渡さない）。
    // クリッピング先が選択外でも解決できるよう全パーツを入れる。
    const includedIds = new Set(plan.included.map(part => part.id));
    const copy = {
      ...state,
      zoom: scale,
      panX: -bounds.x * scale,
      panY: -bounds.y * scale,
      showRegionGuides: false,
      parts: (state.parts || []).map(part =>
        includedIds.has(part.id)
          ? { ...part, visible: true }
          : { ...part }),
      maskCanvasCache: new Map(),
      paintLayerCache: new Map()
    };
    drawSubset(copy, context, includedIds);

    const imageData = context.getImageData(
      0, 0, canvasWidth, canvasHeight);
    const trim = alphaTrimBounds(
      imageData.data, canvasWidth, canvasHeight);
    if (!trim) {
      throw new Error("合成結果が透明でした。"
        + "表示中のパーツを選んでください。");
    }

    if (trim.touchesEdge && attempt < 2) {
      // メッシュ/ワープのはみ出しで切れた可能性があるので広げ直す
      bounds = computeMergeBounds(state, plan.included,
        Math.max(bounds.width, bounds.height) * 0.5 * (attempt + 1))
        || bounds;
      canvas.width = 0;
      canvas.height = 0;
      continue;
    }

    const trimmed = document.createElement("canvas");
    trimmed.width = trim.width;
    trimmed.height = trim.height;
    const trimmedContext = trimmed.getContext("2d");
    if (!trimmedContext) {
      throw new Error("描画用キャンバスを作れませんでした。");
    }
    trimmedContext.drawImage(canvas,
      trim.x, trim.y, trim.width, trim.height,
      0, 0, trim.width, trim.height);
    canvas.width = 0;
    canvas.height = 0;

    result = {
      canvas: trimmed,
      // ワールド実寸（解像度を落としても見た目の大きさは不変）
      x: bounds.x + trim.x / scale,
      y: bounds.y + trim.y / scale,
      width: trim.width / scale,
      height: trim.height / scale,
      scale,
      reduced: scale < 1
    };
    break;
  }
  return result;
}

function uniquePartName(state, name) {
  const base = String(name || "").trim().slice(0, 60) || "結合パーツ";
  if (!(state.parts || []).some(part => part.name === base)) {
    return base;
  }
  let index = 2;
  while ((state.parts || [])
      .some(part => part.name === `${base} ${index}`)) index++;
  return `${base} ${index}`;
}

function nextPartId(state) {
  const existing = new Set((state.parts || []).map(part => part.id));
  if (state.partManager
      && Number.isFinite(state.partManager.nextId)) {
    let id = `part_${state.partManager.nextId++}`;
    while (existing.has(id)) {
      id = `part_${state.partManager.nextId++}`;
    }
    return id;
  }
  let max = 0;
  for (const part of state.parts || []) {
    const match = String(part.id).match(/^part_(\d+)$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `part_${max + 1}`;
}

// 結合パーツを作成する。元パーツは削除しない。
// hideOriginals=true のとき元の扱い:
// - グループで🔒なし: グループ表示OFF（個別状態は不変、👁で復帰）
// - それ以外: 🔒以外を個別に非表示（🔒は隠さない）
export function createDuplicateMergedPart(
    state, plan, rendered, options = {}) {
  const recordHistory = options.recordHistory;
  recordHistory?.(state);

  const part = {
    id: nextPartId(state),
    name: uniquePartName(state, options.name || plan.defaultName),
    image: rendered.canvas,
    x: rendered.x,
    y: rendered.y,
    width: rendered.width,
    height: rendered.height,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    visible: true,
    locked: false,
    opacity: 1,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    hue: 0,
    parentId: null,
    meshId: null,
    deformerIds: [],
    createdAt: Date.now()
  };

  const insertAt = Math.min(plan.insertIndex + 1, state.parts.length);
  state.parts.splice(insertAt, 0, part);

  if (options.hideOriginals) {
    if (plan.group && !plan.lockedIncluded.length) {
      plan.group.visible = false;
    } else {
      for (const original of plan.included) {
        if (!original.locked) original.visible = false;
      }
    }
  }

  state.selectedPartId = part.id;
  if (state.partManager) {
    state.partManager.selectedPartId = part.id;
  }

  recordHistory?.(state);
  state.refreshPartList?.();
  state.requestRender?.();
  return part;
}

// --- プレビューモーダル ---

function lostFeatureLines(plan) {
  const lines = [];
  const lost = plan.lost;
  if (lost.meshes) lines.push(`メッシュ ${lost.meshes}個`);
  if (lost.deformers) lines.push(`デフォーマー ${lost.deformers}個`);
  if (lost.bindings) lines.push(`スライダー連動 ${lost.bindings}件`);
  if (lost.clipping) lines.push(`クリッピングの追随 ${lost.clipping}個`);
  if (lost.paint) lines.push(`塗装の再編集 ${lost.paint}個分`);
  if (lost.mask) lines.push(`マスクの再編集 ${lost.mask}個分`);
  if (lost.physics) lines.push(`物理演算の揺れ ${lost.physics}個分`);
  if (lost.anchor) lines.push(`anchor/pivot ${lost.anchor}個分（中心に戻ります）`);
  return lines;
}

export function openDuplicateMergeDialog(state, options = {}) {
  if (typeof document === "undefined") return;
  if (document.getElementById("duplicateMergeOverlay")) return;

  const plan = planDuplicateMerge(state, options.ids, {
    group: options.group || null
  });
  if (plan.error) {
    alert(plan.error);
    return;
  }

  const overlay = document.createElement("div");
  overlay.id = "duplicateMergeOverlay";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:19990;display:flex;"
    + "align-items:center;justify-content:center;padding:12px;"
    + "background:rgba(10,10,24,.55);box-sizing:border-box";

  const card = document.createElement("div");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "複製して結合のプレビュー");
  card.style.cssText =
    "width:min(440px,100%);max-height:92dvh;overflow:auto;"
    + "background:#fff7fb;color:#333;border:2px solid #ff5fd2;"
    + "border-radius:16px;padding:14px;box-sizing:border-box;"
    + "font-size:14px;line-height:1.55";
  overlay.appendChild(card);

  const title = document.createElement("div");
  title.textContent = "🖼 複製して結合";
  title.style.cssText =
    "font-size:17px;font-weight:800;color:#a33d77;margin-bottom:8px";
  card.appendChild(title);

  const status = document.createElement("div");
  status.textContent = "合成しています…";
  status.style.cssText = "font-weight:700;padding:12px 0";
  card.appendChild(status);

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "キャンセル";
  cancelButton.style.cssText =
    "display:block;width:100%;min-height:48px;margin-top:10px;"
    + "font-size:16px;font-weight:700;border-radius:12px;"
    + "border:1px solid #e7a8d2;background:#fff;color:#a33d77;"
    + "-webkit-text-fill-color:#a33d77;touch-action:manipulation";
  cancelButton.addEventListener("click", () => overlay.remove());
  card.appendChild(cancelButton);

  document.body.appendChild(overlay);

  // 処理中表示を描いてから合成する（無反応に見せない）
  requestAnimationFrame(() => setTimeout(async () => {
    let rendered;
    try {
      const renderer = await import(
        "../canvas/part-renderer.js?v=11500");
      rendered = await renderDuplicateMerge(
        state, plan, renderer.drawPartsSubset);
    } catch (error) {
      console.error("複製して結合に失敗:", error);
      overlay.remove();
      alert(`複製して結合できませんでした（${error?.message || error}）`);
      return;
    }
    if (!document.body.contains(overlay)) return; // キャンセル済み
    status.remove();
    buildPreview(state, plan, rendered, options, overlay, card,
      cancelButton);
  }, 30));
}

function buildPreview(state, plan, rendered, options, overlay, card,
    cancelButton) {
  const previewWrap = document.createElement("div");
  previewWrap.style.cssText =
    "display:flex;align-items:center;justify-content:center;"
    + "min-height:120px;max-height:38dvh;overflow:hidden;"
    + "border:1px solid #e7a8d2;border-radius:12px;padding:8px;"
    + "background:repeating-conic-gradient(#e8e8e8 0% 25%,#fff 0% 50%)"
    + " 50%/16px 16px";
  const preview = document.createElement("img");
  preview.alt = "結合プレビュー";
  preview.style.cssText =
    "max-width:100%;max-height:calc(38dvh - 16px);object-fit:contain";
  let dataUrl = "";
  try {
    dataUrl = rendered.canvas.toDataURL("image/png");
  } catch { /* プレビューだけ出ない場合は寸法表示で進める */ }
  if (dataUrl) preview.src = dataUrl;
  previewWrap.appendChild(preview);
  card.insertBefore(previewWrap, cancelButton);

  const approxKb = dataUrl
    ? Math.max(1, Math.round(dataUrl.length * 3 / 4 / 1024))
    : null;
  const info = document.createElement("div");
  info.style.cssText = "margin-top:8px;overflow-wrap:anywhere";
  info.textContent =
    `${plan.included.length}個を1枚にします`
    + `（${Math.round(rendered.width)}×${Math.round(rendered.height)}px`
    + (approxKb ? `、追加サイズ約${approxKb}KB` : "")
    + "）。元のパーツは削除されません。";
  card.insertBefore(info, cancelButton);

  const warnings = [];
  if (rendered.reduced) {
    warnings.push("大きいため画像の解像度だけ落として作成します"
      + "（画面上の大きさは変わりません）。");
  }
  if (plan.excluded.length) {
    warnings.push("対象外: " + plan.excluded.map(item =>
      `${item.part.name}（${item.reason}）`).join("、"));
  }
  if (plan.between > 0) {
    warnings.push(`対象の間に${plan.between}個のパーツがあります。`
      + "結合後は重なり順が一部変わる場合があります。");
  }
  if (plan.lockedIncluded.length) {
    warnings.push("🔒固定中（"
      + plan.lockedIncluded.map(part => part.name).join("、")
      + "）は取り込みますが、非表示にはしません。"
      + "その分だけ二重に見えます。");
  }
  const lostLines = lostFeatureLines(plan);
  if (lostLines.length) {
    warnings.push("結合パーツには引き継がれません: "
      + lostLines.join("、")
      + "。今の姿勢のまま焼き込みます（元パーツには全部残ります）。");
  }
  if (warnings.length) {
    const warnBox = document.createElement("div");
    warnBox.style.cssText =
      "margin-top:8px;padding:8px 10px;border-radius:10px;"
      + "background:#fff3d6;color:#6b4e00;font-size:13px;"
      + "overflow-wrap:anywhere";
    warnBox.textContent = warnings.join("\n");
    warnBox.style.whiteSpace = "pre-wrap";
    card.insertBefore(warnBox, cancelButton);
  }

  const nameLabel = document.createElement("label");
  nameLabel.textContent = "名前";
  nameLabel.style.cssText =
    "display:block;margin-top:12px;font-weight:700";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value = plan.defaultName;
  nameInput.maxLength = 60;
  nameInput.style.cssText =
    "display:block;width:100%;min-height:48px;margin-top:4px;"
    + "padding:0 10px;font-size:16px;box-sizing:border-box;"
    + "border:1px solid #e7a8d2;border-radius:10px;background:#fff";
  nameLabel.appendChild(nameInput);
  card.insertBefore(nameLabel, cancelButton);

  const radioWrap = document.createElement("div");
  radioWrap.style.cssText = "margin-top:12px";
  const makeRadio = (value, text, checked) => {
    const label = document.createElement("label");
    label.style.cssText =
      "display:flex;align-items:center;gap:8px;min-height:48px;"
      + "font-weight:700;overflow-wrap:anywhere";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "duplicateMergeOriginals";
    radio.value = value;
    radio.checked = checked;
    radio.style.cssText = "width:22px;height:22px;flex:0 0 auto";
    label.append(radio, document.createTextNode(text));
    radioWrap.appendChild(label);
    return radio;
  };
  const hideRadio = makeRadio("hide",
    plan.group && !plan.lockedIncluded.length
      ? "元パーツを非表示にする（推奨。グループの👁で戻せます）"
      : "元パーツを非表示にする（推奨。再表示で戻せます）",
    true);
  makeRadio("show",
    "元パーツも表示したままにする（半透明部分が二重に濃くなります）",
    false);
  card.insertBefore(radioWrap, cancelButton);

  const createButton = document.createElement("button");
  createButton.type = "button";
  createButton.textContent = "作成する";
  createButton.style.cssText =
    "display:block;width:100%;min-height:52px;margin-top:12px;"
    + "font-size:16px;font-weight:800;border:0;border-radius:12px;"
    + "background:#ff5fd2;color:#fff;-webkit-text-fill-color:#fff;"
    + "touch-action:manipulation";
  createButton.addEventListener("click", () => {
    try {
      createButton.disabled = true;
      createButton.textContent = "作成しています…";
      const part = createDuplicateMergedPart(state, plan, rendered, {
        name: nameInput.value,
        hideOriginals: hideRadio.checked,
        recordHistory: options.recordHistory
      });
      overlay.remove();
      options.onDone?.(part);
    } catch (error) {
      console.error("複製して結合の作成に失敗:", error);
      createButton.disabled = false;
      createButton.textContent = "作成する";
      alert(`作成できませんでした（${error?.message || error}）`);
    }
  });
  card.insertBefore(createButton, cancelButton);
}
