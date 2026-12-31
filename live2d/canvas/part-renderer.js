
import {
  getPartSize,
  partPointToScreen,
  getAdjustedPartImage,
  getWarpDeformer
} from "./render-utils.js?v=10100";

import {
  getWorldTransform,
  transformPoint
} from "../deformers/deformer-transform.js?v=10100";

import {
  getDeformerAncestors
} from "../deformers/deformer-hierarchy.js?v=10100";

import {
  getDeformedMeshVertices
} from "../deformers/deformed-geometry.js?v=10100";

import { drawPaintStrokes } from "./paint-renderer.js?v=10100";

// ?v=9000: グループ表示OFFのメンバーは描かない
// （個別 part.visible は変えず、ここで AND する）
import {
  isPartHiddenByMoveGroup
} from "../parts/part-move-groups.js?v=10100";

// ボーン Stage 3: スキニング。骨/ウェイト無し・ロック・全骨0°では
// skin 系が null を返し、従来描画と完全に同じ経路になる。
import {
  skinMeshVertices,
  skinDisplacementVertices,
  hasBoneWeights
} from "../bones/bone-skinning.js?v=11600";
// ボーン Stage 5: パラメータ駆動は描画時オフセット方式。
// computeBoneRotationOffsets(state) の結果を computeBonePoses へ
// 渡すだけで、bone.rotation・レスト座標・ウェイト・履歴には
// 一切書き込まない。基準値・連動なしではオフセットが空になり、
// 従来描画と完全に同じ経路になる。
// 分離ガード: どちらかのモジュールが古いキャッシュ（Stage 5
// マーカー無し）でも名前付き import で落ちないよう namespace
// import にし、マーカーと関数の存在を確認できたときだけ
// オフセットを適用する。確認できない間は従来描画に落とす。
// 参照版数は既存の参照元と揃える（重複読み込み防止・版数不変）。
import * as boneModelModule
  from "../bones/bone-model.js?v=11300";
import * as parameterBindingModule
  from "../parameters/parameter-binding.js?v=10100";

const computeBonePoses = boneModelModule.computeBonePoses;

// 1描画分の骨ポーズを1回だけ計算して全パーツで共有する。
// 骨が無い・ウェイト付きメッシュが無い場合は null（従来描画）。
function createBonePoseContext(state) {
  const bones = state.bones || [];
  if (!bones.length) return null;

  const hasWeightedMesh = (state.meshes || []).some(mesh =>
    mesh?.vertices?.length &&
    mesh?.triangles?.length &&
    hasBoneWeights(mesh)
  );
  if (!hasWeightedMesh) return null;

  let offsets = null;
  if (
    boneModelModule.BONE_STAGE5 === true &&
    parameterBindingModule.BONE_BINDING_STAGE5 === true &&
    typeof parameterBindingModule.computeBoneRotationOffsets
      === "function"
  ) {
    try {
      const computed =
        parameterBindingModule.computeBoneRotationOffsets(state);
      if (computed && computed.size > 0) {
        offsets = computed;
      }
    } catch {
      // オフセット計算で失敗しても描画は従来通り続ける
      offsets = null;
    }
  }

  return { bones, poses: computeBonePoses(bones, offsets) };
}
// ?v=9200: 複製して結合の合成用に対象だけ描く入口を追加
// （描画本体 drawPartLayer は無変更）

// 範囲ガイド（region:）は編集用表示。表示ON/OFFは画面側の状態
// （state.showRegionGuides）だけで持ち、保存データには入れない。
// 未設定＝OFF（復元直後・動き確認で矩形が出ない）。
export function isRegionGuidePart(part) {
  return String(part?.name || "").startsWith("region:");
}

// 既存の笑い目・閉じ目素材には肌色パッチが焼き付いている。
// 生成パッチは楕円グラデーションで四隅が透明なため、四隅だけ見ると
// 素通りして矩形帯が残る (?v=6800 までの不具合)。縁の輪と全体の
// 色ヒストグラムから「支配的な肌色」を拾って描画時だけ透明化し、
// 暗い弧・まつ毛（と虹彩・唇などの色のある部分）だけを残す。
// 元画像・保存データは書き換えない。
export function isExpressionPatchPart(part) {
  const name = String(part?.name || "");
  if (name.startsWith("region:")) return false;
  if (name.startsWith("expression:")) return true;
  if (part?.autoExpression) return true;
  const text = `${part?.category || ""} ${name}`.toLowerCase();
  return /(smile|closed|half|sad|surprise|笑い目|閉じ目|半目|困り目|笑い口|開き口|閉じ口)/.test(text)
    && /(eye|mouth|目|口|唇)/.test(text);
}
function skinLike(r, g, b) {
  const lum = 0.299*r + 0.587*g + 0.114*b;
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
  const sat = (mx - mn) / Math.max(1, mx);
  // 肌色は薄いピンク〜褐色。暗い髪色・強い色（虹彩/唇）は除く
  return lum >= 85 && sat <= 0.6 && r >= b;
}
export function keyExpressionPixels(data, width, height) {
  let opaque = 0;
  const hist = new Map();
  const ring = { r:0, g:0, b:0, n:0 };
  const ringBand = Math.max(2, Math.round(Math.min(width, height) * 0.18));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i+3] < 200) continue;
      opaque++;
      const key = `${data[i]>>4},${data[i+1]>>4},${data[i+2]>>4}`;
      const cell = hist.get(key) || { r:0, g:0, b:0, n:0 };
      cell.r += data[i]; cell.g += data[i+1]; cell.b += data[i+2]; cell.n++;
      hist.set(key, cell);
      if (x < ringBand || y < ringBand
          || x >= width - ringBand || y >= height - ringBand) {
        if (skinLike(data[i], data[i+1], data[i+2])) {
          ring.r += data[i]; ring.g += data[i+1]; ring.b += data[i+2]; ring.n++;
        }
      }
    }
  }
  if (!opaque) return false;
  // 候補1: 全体で支配的な肌色 (楕円パッチでも拾える)
  let best = null;
  for (const cell of hist.values()) {
    const r = cell.r/cell.n, g = cell.g/cell.n, b = cell.b/cell.n;
    if (!skinLike(r, g, b)) continue;
    if (!best || cell.n > best.n) best = { r, g, b, n: cell.n };
  }
  let kr, kg, kb;
  if (best && best.n >= opaque * 0.12) {
    ({ r: kr, g: kg, b: kb } = best);
  } else if (ring.n >= Math.max(8, opaque * 0.05)) {
    // 候補2: 縁の輪の肌色平均 (矩形パッチ)
    kr = ring.r/ring.n; kg = ring.g/ring.n; kb = ring.b/ring.n;
  } else {
    return false;
  }
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i+3]) continue;
    const d = Math.hypot(data[i]-kr, data[i+1]-kg, data[i+2]-kb);
    // パッチ色そのもの=透明、弧・まつ毛=不透明。境目は滑らかに
    const t = Math.min(1, Math.max(0, (d - 18) / 64));
    const f = t * t * (3 - 2 * t);
    data[i+3] = Math.round(data[i+3] * f);
  }
  return true;
}
const expressionImageCache = new WeakMap();
export function keyedExpressionImage(part, image) {
  if (!isExpressionPatchPart(part)) return image;
  const w = image?.naturalWidth || image?.width || 0;
  const h = image?.naturalHeight || image?.height || 0;
  if (!w || !h || typeof document === "undefined") return image;
  const cached = expressionImageCache.get(image);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return image;
  ctx.drawImage(image, 0, 0, w, h);
  try {
    const img = ctx.getImageData(0, 0, w, h);
    if (keyExpressionPixels(img.data, w, h)) ctx.putImageData(img, 0, 0);
  } catch { return image; }
  expressionImageCache.set(image, canvas);
  return canvas;
}

export function isPartEffectivelyVisible(state, part) {
  if (isRegionGuidePart(part) && state.showRegionGuides !== true) {
    return false;
  }
  // 笑い目素材は普段 visible=false で隠れている。笑顔クロスフェードで
  // 不透明度が上がったときだけ描く (保存データの visible は変えない)。
  if (!part.visible
      && !((part.expressionCrossfade === true
          || /^expression:smile[-_ ]?eye/.test(String(part.name || ""))
          || /笑い目/.test(String(part.name || "")))
        && Number(part.opacity) > 0.01)) return false;
  if (isPartHiddenByMoveGroup(state, part.id)) return false;
  if (!part.groupId) return true;
  const group = (state.partGroups || []).find(g => g.id === part.groupId);
  return !group || group.visible !== false;
}

// ========================================
// パーツ描画
// ========================================

export function drawParts(state, context) {
  const scale = state.zoom || 1;
  // Stage 5: オフセット・ポーズ計算は1描画1回だけ行い共有する
  const bonePoseContext = createBonePoseContext(state);

  for (const part of state.parts || []) {
    if (!isPartEffectivelyVisible(state, part) || !part.image) continue;

    const { width, height } = getPartSize(part);
    if (!width || !height) continue;

    drawPartLayer(
      state, context, part, width, height, scale, [],
      bonePoseContext
    );
    // B-3: 塗りはそのパーツの直後に描く (重なり順に追従)
    drawPaintStrokes(state, context, part.id);
  }

  if (state.colorAdjustmentCache) {
    const activeIds = new Set(
      (state.parts || []).map(part => part.id)
    );

    for (const partId of state.colorAdjustmentCache.keys()) {
      if (!activeIds.has(partId)) {
        state.colorAdjustmentCache.delete(partId);
      }
    }
  }
}

// ?v=9200: 複製して結合用。対象IDのパーツだけを配列順
// （重なり順）に描く。クリッピング先は対象外でも
// state.parts から解決される（drawPartLayer 側の仕組み）。
// 呼び出し側は状態の浅いコピー（zoom/pan 調整済み）を渡す。
export function drawPartsSubset(state, context, partIds) {
  const scale = state.zoom || 1;
  const wanted = partIds instanceof Set
    ? partIds
    : new Set(partIds || []);
  const bonePoseContext = createBonePoseContext(state);

  for (const part of state.parts || []) {
    if (!wanted.has(part.id)) continue;
    if (!isPartEffectivelyVisible(state, part) || !part.image) continue;

    const { width, height } = getPartSize(part);
    if (!width || !height) continue;

    drawPartLayer(
      state, context, part, width, height, scale, [],
      bonePoseContext
    );
    drawPaintStrokes(state, context, part.id);
  }
}

// ========================================
// パーツ1枚分（マスクストローク＋クリッピング）
// clipStack: クリッピング連鎖中のパーツID（循環防止）
// ========================================

function drawPartLayer(
  state, context, part, width, height, scale, clipStack,
  bonePoseContext = null
) {
  const strokes = part.maskStrokes || [];

  // クリッピング先（無い・自分・循環・画像なし → 通常描画）
  const clipTarget = part.clipToPartId &&
    part.clipToPartId !== part.id &&
    !clipStack.includes(part.clipToPartId)
    ? (state.parts || []).find(
        item => item.id === part.clipToPartId && item.image)
    : null;

  if (!strokes.length && !clipTarget) {
    drawSinglePart(
      state, context, part, width, height, scale, bonePoseContext
    );
    return;
  }

  const layer = getMaskCanvas(
    state,
    `clip_${part.id}`,
    context.canvas.width,
    context.canvas.height
  );

  const layerContext = layer.getContext("2d");
  if (!layerContext) return;

  layerContext.clearRect(0, 0, layer.width, layer.height);

  drawSinglePart(
    state, layerContext, part, width, height, scale, bonePoseContext
  );

  if (strokes.length) {
    applyMaskStrokes(state, layer, part, strokes);
  }

  if (clipTarget) {
    // 対象パーツのアルファ形状を別レイヤーに描く。
    // 非表示パーツでもマスクとして使えるよう visible は見ない。
    // 不透明度は形状だけ欲しいので 1 にして描き、すぐ戻す。
    const maskLayer = getMaskCanvas(
      state,
      `clipmask_${part.id}`,
      context.canvas.width,
      context.canvas.height
    );
    const maskContext = maskLayer.getContext("2d");

    if (maskContext) {
      maskContext.clearRect(0, 0, maskLayer.width, maskLayer.height);
      const targetSize = getPartSize(clipTarget);
      const savedOpacity = clipTarget.opacity;
      clipTarget.opacity = 1;
      try {
        drawPartLayer(
          state, maskContext, clipTarget,
          targetSize.width, targetSize.height, scale,
          [...clipStack, part.id],
          bonePoseContext
        );
      } finally {
        clipTarget.opacity = savedOpacity;
      }

      layerContext.save();
      layerContext.globalCompositeOperation =
        part.clipMode === "inverse"
          ? "destination-out"
          : "destination-in";
      layerContext.drawImage(maskLayer, 0, 0);
      layerContext.restore();
    }
  }

  context.drawImage(layer, 0, 0);
}

// ========================================
// 回転デフォーマー取得
// ========================================

function getRotationDeformer(state, partId) {
  return (state.deformers || []).find(
    deformer =>
      deformer.partId === partId &&
      deformer.type === "rotation" &&
      deformer.visible !== false
  ) || null;
}

// ========================================
// パーツ単体描画
// ========================================

function drawSinglePart(
  state, context, part, width, height, scale,
  bonePoseContext = null
) {
  context.save();

  context.globalAlpha = Math.max(
    0,
    Math.min(1, part.opacity ?? 1)
  );

  // 物理演算による横・縦方向の移動
context.translate(
  (part.physicsOffsetX || 0) * (state.zoom || 1),
  (part.physicsOffsetY || 0) * (state.zoom || 1)
);

  const sourceImage = keyedExpressionImage(part,
    getAdjustedPartImage(state, part));
  const deformer = getWarpDeformer(state, part.id);

   // 回転デフォーマーを指定中心で適用（親デフォーマー込み）
  const rotationDeformer = getRotationDeformer(
    state,
    part.id
  );

  // ワープ側のワールド変換にこの回転デフォーマーが
  // 祖先として含まれている場合は二重に掛けない
  const rotationInWarpWorld = Boolean(
    rotationDeformer && deformer &&
    getDeformerAncestors(state, deformer.id)
      .some(ancestor => ancestor.id === rotationDeformer.id)
  );

  if (rotationDeformer && !rotationInWarpWorld) {
    const centerX =
      (rotationDeformer.x || 0) * scale +
      (state.panX || 0);

    const centerY =
      (rotationDeformer.y || 0) * scale +
      (state.panY || 0);

    const rotation =
      (Number(rotationDeformer.rotation) || 0) *
      Math.PI / 180;

    // 親チェーン（循環は getDeformerAncestors 側で打ち切り）
    const parent = getDeformerAncestors(
      state, rotationDeformer.id)[0] || null;
    const parentWorld = parent
      ? getWorldTransform(state, parent.id)
      : null;

    if (parentWorld) {
      // 中心点を親のワールド変換で移し、
      // 親の回転・拡縮 → 自分の回転 の順に掛ける。
      // 親が無い場合は従来とまったく同じ変換になる。
      const moved = transformPoint(
        {
          x: rotationDeformer.x || 0,
          y: rotationDeformer.y || 0
        },
        parentWorld
      ) || { x: rotationDeformer.x || 0, y: rotationDeformer.y || 0 };

      context.translate(
        moved.x * scale + (state.panX || 0),
        moved.y * scale + (state.panY || 0)
      );
      context.rotate(parentWorld.rotation || 0);
      context.scale(
        parentWorld.scaleX ?? 1,
        parentWorld.scaleY ?? 1
      );
      context.rotate(rotation);
      context.scale(
        rotationDeformer.scaleX ?? 1,
        rotationDeformer.scaleY ?? 1
      );
      context.translate(-centerX, -centerY);
    } else {
      context.translate(centerX, centerY);
      context.rotate(rotation);
      context.scale(
        rotationDeformer.scaleX ?? 1,
        rotationDeformer.scaleY ?? 1
      );
      context.translate(-centerX, -centerY);
    }
  }

  const mesh = state.meshes?.find(
    item => item.partId === part.id
  );

  // ボーン Stage 3/5: ポーズは drawParts 冒頭で1回だけ計算した
  // 共有結果を使う（Stage 5 のパラメータ駆動オフセット込み）。
  // ウェイト付きメッシュを描くときだけ使う（メッシュ無し＝
  // ワープのみは骨に追従しない）。連動なし・基準値では
  // オフセットが空で、従来描画と完全に同じになる。
  const bones = bonePoseContext?.bones || state.bones || [];
  const bonePoses =
    bonePoseContext &&
    mesh?.vertices?.length &&
    mesh?.triangles?.length &&
    hasBoneWeights(mesh)
      ? bonePoseContext.poses
      : null;

  if (
    deformer &&
    mesh?.vertices?.length &&
    mesh?.triangles?.length
  ) {
    const deformedVertices = getDeformedMeshVertices(
      state,
      part,
      mesh,
      deformer
    );

    // ワープ変形済み頂点を土台に骨の変位だけを足す（差分方式）。
    // null（0°・ウェイト無し等）なら従来のワープ頂点のまま。
    const skinnedVertices = bonePoses
      ? skinDisplacementVertices({
          part,
          width,
          height,
          mesh,
          bones,
          poses: bonePoses,
          baseVertices: deformedVertices
        })
      : null;

    drawMeshImage(
      state,
      context,
      part,
      {
        ...mesh,
        vertices: skinnedVertices || deformedVertices
      },
      sourceImage
    );

    context.restore();
    return;
  }

  if (deformer) {
    drawWarpedImage(
      state,
      context,
      part,
      deformer,
      sourceImage
    );

    context.restore();
    return;
  }

  const x =
    (part.x || 0) * scale +
    (state.panX || 0);

  const y =
    (part.y || 0) * scale +
    (state.panY || 0);

  if (!mesh || !mesh.vertices?.length || !mesh.triangles?.length) {
    drawNormalPart(
      state,
      context,
      part,
      x,
      y,
      width,
      height,
      sourceImage
    );

    context.restore();
    return;
  }

  const isUndeformed = mesh.vertices.every(vertex =>
    Math.abs(vertex.x - vertex.originalX) < 0.001 &&
    Math.abs(vertex.y - vertex.originalY) < 0.001
  );

  // メッシュのみ: 骨で動くとき（非null）は手動変形が無くても
  // 通常画像の近道を使わず、スキニング済み頂点で描く。
  // 0°・ウェイト無しでは null なので従来描画と完全一致。
  const skinnedVertices = bonePoses
    ? skinMeshVertices({
        part,
        width,
        height,
        mesh,
        bones,
        poses: bonePoses
      })
    : null;

  if (isUndeformed && !skinnedVertices) {
    drawNormalPart(
      state,
      context,
      part,
      x,
      y,
      width,
      height,
      sourceImage
    );
  } else {
    drawMeshImage(
      state,
      context,
      part,
      skinnedVertices
        ? { ...mesh, vertices: skinnedVertices }
        : mesh,
      sourceImage
    );
  }

  context.restore();
}

// ========================================
// マスク
// ========================================

function getMaskCanvas(state, partId, width, height) {
  if (!state.maskCanvasCache) {
    state.maskCanvasCache = new Map();
  }

  let canvas = state.maskCanvasCache.get(partId);

  if (!canvas) {
    canvas = document.createElement("canvas");
    state.maskCanvasCache.set(partId, canvas);
  }

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  return canvas;
}

function applyMaskStrokes(state, targetCanvas, part, strokes) {
  const maskCanvas = getMaskCanvas(
    state,
    `mask_${part.id}`,
    targetCanvas.width,
    targetCanvas.height
  );

  const maskContext = maskCanvas.getContext("2d");
  if (!maskContext) return;

  maskContext.clearRect(
    0,
    0,
    maskCanvas.width,
    maskCanvas.height
  );

  maskContext.fillStyle = "#ffffff";
  maskContext.fillRect(
    0,
    0,
    maskCanvas.width,
    maskCanvas.height
  );

  const zoom = state.zoom || 1;
  const partScale = Math.sqrt(
    Math.abs((part.scaleX ?? 1) * (part.scaleY ?? 1))
  );

  for (const stroke of strokes) {
    const points = stroke.points || [];
    if (!points.length) continue;

    maskContext.save();

    maskContext.globalCompositeOperation =
      stroke.mode === "reveal"
        ? "source-over"
        : "destination-out";

    maskContext.strokeStyle = "#ffffff";
    maskContext.fillStyle = "#ffffff";
    maskContext.lineWidth =
      Math.max(1, (stroke.size || 1) * zoom * partScale);

    maskContext.lineCap = "round";
    maskContext.lineJoin = "round";

    const first = partPointToScreen(
      state,
      part,
      points[0].x,
      points[0].y
    );

    if (points.length === 1) {
      maskContext.beginPath();
      maskContext.arc(
        first.x,
        first.y,
        maskContext.lineWidth / 2,
        0,
        Math.PI * 2
      );
      maskContext.fill();
    } else {
      maskContext.beginPath();
      maskContext.moveTo(first.x, first.y);

      for (let i = 1; i < points.length; i++) {
        const point = partPointToScreen(
          state,
          part,
          points[i].x,
          points[i].y
        );

        maskContext.lineTo(point.x, point.y);
      }

      maskContext.stroke();
    }

    maskContext.restore();
  }

  const targetContext = targetCanvas.getContext("2d");
  if (!targetContext) return;

  targetContext.save();
  targetContext.globalCompositeOperation = "destination-in";
  targetContext.drawImage(maskCanvas, 0, 0);
  targetContext.restore();
}

// ========================================
// 通常画像
// ========================================

function drawNormalPart(
  state,
  context,
  part,
  x,
  y,
  width,
  height,
  sourceImage = part.image
) {
  const scale = state.zoom || 1;

  // anchor = 拡縮の中心 (口=上唇, 目=下まぶた), pivot = 回転の中心 (頭=首)
  const anchorX = width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const anchorY = height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pivotX = width * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pivotY = height * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));

  context.translate(x + pivotX * scale, y + pivotY * scale);
  context.rotate(
    ((part.rotation || 0) + (part.physicsRotation || 0)) *
    Math.PI / 180
  );
  context.translate((anchorX - pivotX) * scale, (anchorY - pivotY) * scale);
  context.scale(part.scaleX ?? 1, part.scaleY ?? 1);
  context.drawImage(
    sourceImage,
    -anchorX * scale,
    -anchorY * scale,
    width * scale,
    height * scale
  );
}

// ========================================
// ワープ画像
// ========================================

function drawWarpedImage(
  state,
  context,
  part,
  deformer,
  sourceImage = part.image
) {
  const warp = deformer.warp;

  if (!warp) {
    drawFallbackPart(state, context, part, sourceImage);
    return;
  }

  const columns = warp.columns;
  const rows = warp.rows;

  if (
    !Number.isInteger(columns) ||
    !Number.isInteger(rows) ||
    columns < 1 ||
    rows < 1 ||
    !Array.isArray(warp.vertices) ||
    warp.vertices.length !== (columns + 1) * (rows + 1)
  ) {
    drawFallbackPart(state, context, part, sourceImage);
    return;
  }

  const sourceWidth =
    sourceImage.naturalWidth || sourceImage.width;

  const sourceHeight =
    sourceImage.naturalHeight || sourceImage.height;

  if (!sourceWidth || !sourceHeight) return;

  const worldTransform = getWorldTransform(
    state,
    deformer.id
  );

  if (!worldTransform) {
    drawFallbackPart(state, context, part, sourceImage);
    return;
  }

  function getDeformedPoint(vertex) {
    if (!vertex) return null;

    const worldPoint = transformPoint(
      {
        x: vertex.x,
        y: vertex.y
      },
      worldTransform
    );

    if (!worldPoint) return null;

    return {
      x: worldPoint.x - (part.x || 0),
      y: worldPoint.y - (part.y || 0)
    };
  }

  function getVertex(column, row) {
    return warp.vertices[
      row * (columns + 1) + column
    ];
  }

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const tl = getVertex(column, row);
      const tr = getVertex(column + 1, row);
      const bl = getVertex(column, row + 1);
      const br = getVertex(column + 1, row + 1);

      if (!tl || !tr || !bl || !br) continue;

      const sourceTL = {
        x: column / columns * sourceWidth,
        y: row / rows * sourceHeight
      };

      const sourceTR = {
        x: (column + 1) / columns * sourceWidth,
        y: row / rows * sourceHeight
      };

      const sourceBL = {
        x: column / columns * sourceWidth,
        y: (row + 1) / rows * sourceHeight
      };

      const sourceBR = {
        x: (column + 1) / columns * sourceWidth,
        y: (row + 1) / rows * sourceHeight
      };

      const localTL = getDeformedPoint(tl);
      const localTR = getDeformedPoint(tr);
      const localBL = getDeformedPoint(bl);
      const localBR = getDeformedPoint(br);

      if (!localTL || !localTR || !localBL || !localBR) {
        continue;
      }

      const destTL = partPointToScreen(
        state, part, localTL.x, localTL.y
      );

      const destTR = partPointToScreen(
        state, part, localTR.x, localTR.y
      );

      const destBL = partPointToScreen(
        state, part, localBL.x, localBL.y
      );

      const destBR = partPointToScreen(
        state, part, localBR.x, localBR.y
      );

      drawImageTriangle(
        context,
        sourceImage,
        [sourceTL, sourceTR, sourceBL],
        [destTL, destTR, destBL]
      );

      drawImageTriangle(
        context,
        sourceImage,
        [sourceTR, sourceBR, sourceBL],
        [destTR, destBR, destBL]
      );
    }
  }
}

// ========================================
// 通常描画へのフォールバック
// ========================================

function drawFallbackPart(
  state,
  context,
  part,
  sourceImage = part.image
) {
  const { width, height } = getPartSize(part);
  const scale = state.zoom || 1;

  const anchorX = width * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const anchorY = height * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pivotX = width * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pivotY = height * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));

  context.save();
  context.translate(
    ((part.x || 0) + pivotX) * scale + (state.panX || 0),
    ((part.y || 0) + pivotY) * scale + (state.panY || 0));

  context.rotate(
    ((part.rotation || 0) + (part.physicsRotation || 0)) *
    Math.PI / 180
  );
  context.translate((anchorX - pivotX) * scale, (anchorY - pivotY) * scale);
  context.scale(part.scaleX ?? 1, part.scaleY ?? 1);

  context.drawImage(
    sourceImage,
    -anchorX * scale,
    -anchorY * scale,
    width * scale,
    height * scale
  );

  context.restore();
}

// ========================================
// メッシュ画像
// ========================================

function drawMeshImage(
  state,
  context,
  part,
  mesh,
  sourceImage = part.image
) {
  const sourceWidth =
    sourceImage.naturalWidth || sourceImage.width;

  const sourceHeight =
    sourceImage.naturalHeight || sourceImage.height;

  if (!sourceWidth || !sourceHeight) return;

  for (const triangle of mesh.triangles) {
    const indices = triangle.vertices;

    if (!indices || indices.length !== 3) continue;

    const a = mesh.vertices[indices[0]];
    const b = mesh.vertices[indices[1]];
    const c = mesh.vertices[indices[2]];

    if (!a || !b || !c) continue;

    const source = [
      { x: a.u * sourceWidth, y: a.v * sourceHeight },
      { x: b.u * sourceWidth, y: b.v * sourceHeight },
      { x: c.u * sourceWidth, y: c.v * sourceHeight }
    ];

    const destination = [
      partPointToScreen(state, part, a.x, a.y),
      partPointToScreen(state, part, b.x, b.y),
      partPointToScreen(state, part, c.x, c.y)
    ];

    drawImageTriangle(
      context,
      sourceImage,
      destination.length ? source : source,
      destination
    );
  }
}

// ========================================
// 三角形画像描画
// ========================================

function drawImageTriangle(context, image, source, destination) {
  const [s0, s1, s2] = source;
  const [d0, d1, d2] = destination;

  const denominator =
    s0.x * (s1.y - s2.y) +
    s1.x * (s2.y - s0.y) +
    s2.x * (s0.y - s1.y);

  if (Math.abs(denominator) < 0.000001) return;

  const A = (
    d0.x * (s1.y - s2.y) +
    d1.x * (s2.y - s0.y) +
    d2.x * (s0.y - s1.y)
  ) / denominator;

  const C = (
    d0.y * (s1.y - s2.y) +
    d1.y * (s2.y - s0.y) +
    d2.y * (s0.y - s1.y)
  ) / denominator;

  const B = (
    d0.x * (s2.x - s1.x) +
    d1.x * (s0.x - s2.x) +
    d2.x * (s1.x - s0.x)
  ) / denominator;

  const D = (
    d0.y * (s2.x - s1.x) +
    d1.y * (s0.x - s2.x) +
    d2.y * (s1.x - s0.x)
  ) / denominator;

  const E = d0.x - A * s0.x - B * s0.y;
  const F = d0.y - C * s0.x - D * s0.y;

  context.save();
  context.beginPath();
  context.moveTo(d0.x, d0.y);
  context.lineTo(d1.x, d1.y);
  context.lineTo(d2.x, d2.y);
  context.closePath();
  context.clip();

  context.transform(A, C, B, D, E, F);
  context.drawImage(image, 0, 0);
  context.restore();
}
