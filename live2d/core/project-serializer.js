// ?v=9000: グループ（まとめて移動）の保存・復元。
// 旧データに moveGroups が無ければ空として読む。
// チャット側は読まなくてよい（余分な項目として残るだけ）。
import {
  normalizeMoveGroups
} from "../parts/part-move-groups.js?v=11700";

// ボーン Stage 1: 骨の保存・復元。旧データに bones が無ければ空として読む。
// トップレベルに加え data.chat.bones にも複製し、旧studioで開いて
// 再保存されても骨が生き残るようにする（chat側は読まなくてよい）。
// ボーン Stage 2: 角度（rotation）も同じ二重格納で保存・復元する
// （normalizeBones が角度を正規化する。旧データは0°として読む）。
// ボーン Stage 3: 頂点ウェイトは meshes の頂点内にそのまま保存され、
// 読み込み時に normalizeMeshesBoneWeights で孤児除去・正規化する。
// ボーン Stage 5: 骨連動（bindings の targetType:"bone"）は描画時
// オフセットで、基準値では0°のため書き出し正規化の対象外（連動設定
// 自体は bindings にそのまま保存され、手のポーズも不変）。
// 自身のURLは参照側 ?v=10100 据え置き（bone-ui がマーカーで反映確認）。
import {
  normalizeBones
} from "../bones/bone-model.js?v=11700";
import {
  normalizeMeshesBoneWeights
} from "../bones/bone-skinning.js?v=11700";

export const BONE_STAGE1 = true;
export const BONE_STAGE2 = true;
export const BONE_STAGE3 = true;
// Stage 5: 書き出し正規化が骨連動を警告なしでスキップする版の目印
// （URL据え置きのため、後続UIがキャッシュ反映確認に使える）。
export const BONE_STAGE5 = true;

function cloneData(value) {
  const stack = [];

  return JSON.parse(JSON.stringify(value ?? null, function (key, item) {
    if (item && typeof item === "object") {
      if (typeof Element !== "undefined" && item instanceof Element) {
        return undefined;
      }

      while (stack.length && stack[stack.length - 1] !== this) {
        stack.pop();
      }

      if (stack.includes(item)) return undefined;
      stack.push(item);
    }

    return item;
  }));
}

const VALID_BLEND_MODES = new Set([
  "source-over",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "lighter"
]);

function normalizeBlendMode(mode) {
  return VALID_BLEND_MODES.has(mode) ? mode : "source-over";
}

export function normalizeClipFields(part, validPartIds = null) {
  const targetId =
    typeof part?.clipToPartId === "string" && part.clipToPartId
      ? part.clipToPartId
      : null;

  return {
    clipToPartId:
      targetId &&
      targetId !== part?.id &&
      (!validPartIds || validPartIds.has(targetId))
        ? targetId
        : null,
    clipMode: part?.clipMode === "inverse" ? "inverse" : "alpha"
  };
}

export function collectPhysics(parts) {
  return (parts || [])
    .filter(part =>
      part &&
      part.physics &&
      typeof part.physics === "object"
    )
    .map(part => ({
      partId: part.id,
      ...cloneData(part.physics)
    }));
}

function restorePhysics(state, data) {
  const saved = Array.isArray(data.physics)
    ? data.physics
    : Array.isArray(data.chat?.physics)
      ? data.chat.physics
      : [];

  const partsById = new Map(
    (state.parts || []).map(part => [part.id, part])
  );

  for (const entry of saved) {
    if (!entry || typeof entry !== "object") continue;

    const part = partsById.get(entry.partId);
    if (!part) continue;

    const { partId, ...settings } = entry;

    part.physics = {
      ...(part.physics && typeof part.physics === "object"
        ? part.physics
        : {}),
      ...cloneData(settings)
    };
  }

  state.physics = collectPhysics(state.parts);
}

const imageDataCache = new WeakMap();

function getImageData(image) {
  if (!image) return null;

  const cacheable =
    typeof HTMLImageElement !== "undefined" &&
    image instanceof HTMLImageElement &&
    typeof image.src === "string" &&
    image.src;

  if (cacheable) {
    const cached = imageDataCache.get(image);

    if (cached && cached.src === image.src) {
      return cached.data;
    }
  }

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  if (!width || !height) {
    throw new Error("画像サイズを取得できません");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("画像保存用キャンバスを作成できません");
    }

    context.drawImage(image, 0, 0);

    const data = canvas.toDataURL("image/png");

    if (cacheable) {
      imageDataCache.set(image, {
        src: image.src,
        data
      });
    }

    return data;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}


// ---------- 優先度D-1: 書き出し姿勢の正規化 ----------
// 自動モーション再生中は parameter.value とパーツ変形が「今の瞬間の値」に
// なっている。そのまま書き出すと、まばたきで閉じた目などが基準姿勢として
// 焼き付いてしまう。ここでは複製済みデータ (data) だけを、手動スライダーの
// 基準値 (base) の姿勢へ戻す。画面上の state は一切触らないので、
// 書き出し後も姿勢・アニメーションはそのまま継続する。

function bindingValueAt(binding, parameterValue) {
  if (!binding || !Number.isFinite(parameterValue)
      || ![binding.inputMin, binding.inputMax,
        binding.outputMin, binding.outputMax].every(Number.isFinite)) {
    return null;
  }
  const range = binding.inputMax - binding.inputMin;
  if (range <= 0) return null;
  const ratio = Math.max(0, Math.min(1,
    (parameterValue - binding.inputMin) / range));
  const value = binding.outputMin
    + ratio * (binding.outputMax - binding.outputMin);
  return Number.isFinite(value) ? value : null;
}

// 基準パラメータ値: 保存済み sliderAuto.base より、現在の手動基準
// (state.sliderAnimBase) を優先する。手で付けた傾き等の基準ポーズを残すため。
export function baseParameterValues(state, data) {
  const base = {};
  const saved = (data?.animations || [])
    .find(animation => animation?.sliderAuto?.base)?.sliderAuto?.base;
  for (const source of [saved, state?.sliderAnimBase]) {
    if (!source || typeof source !== "object") continue;
    for (const [id, value] of Object.entries(source)) {
      if (Number.isFinite(value)) base[id] = value;
    }
  }
  for (const parameter of data?.parameters || []) {
    if (!Number.isFinite(base[parameter.id])) continue;
    const min = Number.isFinite(parameter.min) ? parameter.min : -Infinity;
    const max = Number.isFinite(parameter.max) ? parameter.max : Infinity;
    base[parameter.id] = Math.min(max, Math.max(min, base[parameter.id]));
  }
  return base;
}

const EXPORT_PART_PROPERTIES = ["x", "y", "rotation", "scaleX", "scaleY", "opacity"];
const EXPORT_DEFORMER_PROPERTIES = [
  "x", "y", "rotation", "scaleX", "scaleY", "width", "height"
];

export function normalizeExportPose(data, state) {
  const warnings = [];
  if (!data || typeof data !== "object") return { base: {}, warnings, changed: 0 };
  const base = baseParameterValues(state, data);
  let changed = 0;

  for (const parameter of data.parameters || []) {
    if (Number.isFinite(base[parameter.id])
        && parameter.value !== base[parameter.id]) {
      parameter.value = base[parameter.id];
      changed++;
    }
  }

  const targets = {
    part: new Map((data.parts || []).map(item => [item.id, item])),
    deformer: new Map((data.deformers || []).map(item => [item.id, item])),
    mesh: new Map((data.meshes || []).map(item => [item.id, item]))
  };
  const eyeBoundPartIds = new Set();

  for (const binding of data.bindings || []) {
    if (!binding || binding.enabled === false) continue;
    // ボーン Stage 5: 骨連動は描画時オフセット（基準値で0°）で、
    // 骨の保存ポーズ（bones の rotation）には焼き付いていない。
    // 正規化で戻すものが無いので、連動先を探さずスキップする
    // （「連動先が見つかりません」警告を出さない。連動設定自体は
    // data.bindings にそのまま残り、存在しない骨を指していても
    // ここでは消さない＝読み込み側の従来挙動と一致）。
    if (binding.targetType === "bone") continue;
    if (!Number.isFinite(base[binding.parameterId])) continue;
    const target = targets[binding.targetType]?.get(binding.targetId);
    if (!target) {
      warnings.push(`連動先が見つかりません: ${binding.id || binding.parameterId}`);
      continue;
    }
    // ロック中は画面上でも連動が効いていないので、手の姿勢を残す
    if (target.locked) continue;
    const value = bindingValueAt(binding, base[binding.parameterId]);
    if (value === null) continue;

    if (binding.targetType === "mesh") {
      if (!["x", "y"].includes(binding.property)
          || !Array.isArray(target.vertices)
          || !Array.isArray(binding.meshBaseVertices)
          || !Number.isFinite(binding.meshBaseValue)) continue;
      const offset = value - binding.meshBaseValue;
      target.vertices.forEach((vertex, index) => {
        if (!vertex || vertex.locked) return;
        const origin = binding.meshBaseVertices.find(
          item => (vertex.id != null && item.id === vertex.id)
            || item.index === index);
        if (!origin || !Number.isFinite(origin[binding.property])) return;
        const next = origin[binding.property] + offset;
        if (vertex[binding.property] !== next) {
          vertex[binding.property] = next;
          changed++;
        }
      });
      continue;
    }

    const allowed = binding.targetType === "deformer"
      ? EXPORT_DEFORMER_PROPERTIES : EXPORT_PART_PROPERTIES;
    if (!allowed.includes(binding.property)
        || typeof target[binding.property] !== "number") continue;
    let next = value;
    if (binding.targetType === "deformer") {
      if (binding.property === "rotation") {
        if (Number.isFinite(target.minRotation)) {
          next = Math.max(target.minRotation, next);
        }
        if (Number.isFinite(target.maxRotation)) {
          next = Math.min(target.maxRotation, next);
        }
      }
      if ((binding.property === "scaleX" || binding.property === "scaleY")
          && next === 0) next = 0.001;
      // 幅/高さ連動はワープ頂点も一緒に拡縮する (画面上の適用と同じ)
      if ((binding.property === "width" || binding.property === "height")
          && target.warp?.vertices) {
        const old = target[binding.property] || 1;
        const ratio = old ? next / old : 1;
        if (Number.isFinite(ratio) && ratio > 0 && ratio !== 1) {
          for (const vertex of target.warp.vertices) {
            if (binding.property === "width") {
              vertex.x *= ratio;
              if (Number.isFinite(vertex.originalX)) vertex.originalX *= ratio;
            } else {
              vertex.y *= ratio;
              if (Number.isFinite(vertex.originalY)) vertex.originalY *= ratio;
            }
          }
        }
      }
    }
    if (target[binding.property] !== next) {
      target[binding.property] = next;
      changed++;
    }
    if (binding.targetType === "part" && binding.property === "scaleY"
        && ["ParamEyeLOpen", "ParamEyeROpen"].includes(binding.parameterId)) {
      eyeBoundPartIds.add(target.id);
    }
  }

  // 自動まばたき直接モード (連動なしで目 scaleY を直接動かす) の基準へ戻す
  const blinkBaselines = state?.autoBlinkBaselines;
  if (blinkBaselines && typeof blinkBaselines === "object") {
    for (const part of data.parts || []) {
      const baseline = blinkBaselines[part.id];
      if (!Number.isFinite(baseline) || eyeBoundPartIds.has(part.id)
          || part.locked) continue;
      if (part.scaleY !== baseline) {
        part.scaleY = baseline;
        changed++;
      }
    }
  }

  // 物理ゆれの瞬間オフセットは基準姿勢に含めない
  for (const part of data.parts || []) {
    for (const key of ["physicsOffsetX", "physicsOffsetY", "physicsRotation"]) {
      if (Number.isFinite(part[key]) && part[key] !== 0) {
        part[key] = 0;
        changed++;
      }
    }
  }

  // 基準ポーズを明示して渡す (チャット側・再読み込み側が参照できる)
  if (Object.keys(base).length) {
    data.basePose = { parameters: { ...base } };
  }
  return { base, warnings, changed };
}

export function createProjectData(state) {
  const assets = [];
  const imageIndexes = new Map();

  function registerAsset(image) {
    if (!image) return null;

    if (imageIndexes.has(image)) {
      return imageIndexes.get(image);
    }

    const index = assets.length;

    assets.push({
      data: getImageData(image)
    });

    imageIndexes.set(image, index);

    return index;
  }

  const images = (state.images || []).map(image => ({
    ...cloneData({
      ...image,
      image: undefined
    }),
    assetIndex: registerAsset(image.image)
  }));

  const validPartIds = new Set(
    (state.parts || []).map(part => part.id)
  );

  const parts = (state.parts || []).map(part => ({
    ...cloneData({
      ...part,
      image: undefined
    }),
    ...normalizeClipFields(part, validPartIds),
    assetIndex: registerAsset(part.image)
  }));

  const paintLayers = (state.paintLayers || []).map(layer => ({
    ...cloneData(layer),
    blendMode: normalizeBlendMode(layer.blendMode),
    clipToBelow: layer.clipToBelow === true,
    maskLayerId:
      typeof layer.maskLayerId === "string"
        ? layer.maskLayerId
        : null,
    maskInverted: layer.maskInverted === true
  }));

  // ボーン Stage 1 最小修正: トップレベルと data.chat.bones を常に一致させる。
  // state.chat が無い新規プロジェクトでも複製を作り、骨0個でも [] を保存して
  // 旧studio再保存後の削除済み骨の復活を防ぐ。state.bones が配列でない
  // 旧状態では従来の保存挙動を維持する。
  const hasBonesArray = Array.isArray(state.bones);
  const bonesData = normalizeBones(
    hasBonesArray ? state.bones : [], validPartIds);

  const data = {
    format: "inochi-live2d",
    version: 1,

    project: cloneData(state.project),

    assets,
    images,
    parts,

    paintLayers,
    activePaintLayerId: state.activePaintLayerId || null,

    paintSettings: state.paintManager ? {
      color: state.paintManager.color,
      size: state.paintManager.size,
      opacity: state.paintManager.opacity,
      eraser: state.paintManager.eraser,
      smoothing: state.paintManager.smoothing,
      taper: state.paintManager.taper
    } : null,

    // Stage 3: 頂点内ウェイトは cloneData でそのまま乗る（変換・除去なし）。
    meshes: cloneData(state.meshes || []),
    deformers: cloneData(state.deformers || []),
    parameters: cloneData(state.parameters || []),
    expressions: cloneData(state.expressions || []),
    bindings: cloneData(state.bindings || []),
    animations: cloneData(state.animations || []),
    partGroups: cloneData(state.partGroups || []),
    moveGroups: normalizeMoveGroups(
      state.moveGroups || [], validPartIds),
    bones: bonesData,

    physics: collectPhysics(state.parts),

    chat: (() => {
      const chatData = state.chat
        ? cloneData(state.chat)
        : (hasBonesArray ? {} : undefined);
      if (chatData && hasBonesArray) {
        chatData.bones = cloneData(bonesData);
      }
      // Stage 3: data.chat.meshes を既に持つデータだけ、古い複製で
      // ウェイトが巻き戻らないようトップレベル meshes に一致させる
      // （持たないデータに新規複製は作らない＝ファイル肥大防止）。
      if (chatData && Array.isArray(chatData.meshes)) {
        chatData.meshes = cloneData(state.meshes || []);
      }
      return chatData;
    })(),

    view: {
      zoom: state.zoom,
      panX: state.panX,
      panY: state.panY
    }
  };

  // D-1: 複製データだけ基準姿勢へ。画面上の state は触らない
  const normalized = normalizeExportPose(data, state);
  if (normalized.warnings.length) {
    data.exportWarnings = normalized.warnings;
  }
  return data;
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => resolve(image);

    image.onerror = () => reject(
      new Error("保存データ内の画像を読み込めませんでした")
    );

    image.src = dataUrl;
  });
}

function restoreAsset(assetIndex, loadedAssets) {
  if (
    assetIndex === null ||
    assetIndex === undefined
  ) {
    return null;
  }

  return loadedAssets[assetIndex] || null;
}

function getNextId(items, prefix) {
  let maxId = 0;

  for (const item of items || []) {
    const match = String(item.id).match(
      new RegExp(`^${prefix}(\\d+)$`)
    );

    if (match) {
      maxId = Math.max(maxId, Number(match[1]));
    }
  }

  return maxId + 1;
}

function restorePaintLayers(state, data) {
  const savedLayers = Array.isArray(data.paintLayers)
    ? data.paintLayers
    : [];

  const usedIds = new Set();

  state.paintLayers = savedLayers
    .filter(layer => {
      if (
        !layer ||
        typeof layer.id !== "string" ||
        !layer.id.trim() ||
        usedIds.has(layer.id)
      ) {
        return false;
      }

      usedIds.add(layer.id);
      return true;
    })
    .map((layer, index) => ({
      id: layer.id,
      name: String(
        layer.name || `レイヤー ${index + 1}`
      ).slice(0, 30),
      visible: layer.visible !== false,
      opacity: Number.isFinite(layer.opacity)
        ? Math.max(0, Math.min(1, layer.opacity))
        : 1,
      blendMode: normalizeBlendMode(layer.blendMode),
      clipToBelow: layer.clipToBelow === true,
      maskLayerId:
        typeof layer.maskLayerId === "string"
          ? layer.maskLayerId
          : null,
      maskInverted: layer.maskInverted === true
    }));

  if (!state.paintLayers.length) {
    state.paintLayers = [{
      id: "paint_layer_1",
      name: "レイヤー 1",
      visible: true,
      opacity: 1,
      blendMode: "source-over",
      clipToBelow: false,
      maskLayerId: null,
      maskInverted: false
    }];
  }

  const validLayerIds = new Set(
    state.paintLayers.map(layer => layer.id)
  );

  for (const layer of state.paintLayers) {
    if (
      !layer.maskLayerId ||
      layer.maskLayerId === layer.id ||
      !validLayerIds.has(layer.maskLayerId)
    ) {
      layer.maskLayerId = null;
      layer.maskInverted = false;
    }
  }

  const firstLayerId = state.paintLayers[0].id;

  state.activePaintLayerId =
    validLayerIds.has(data.activePaintLayerId)
      ? data.activePaintLayerId
      : firstLayerId;

  let maxLayerId = 0;

  for (const layer of state.paintLayers) {
    const match = String(layer.id).match(
      /^paint_layer_(\d+)$/
    );

    if (match) {
      maxLayerId = Math.max(
        maxLayerId,
        Number(match[1])
      );
    }
  }

  state.paintLayerNextId = maxLayerId + 1;

  for (const part of state.parts || []) {
    if (!Array.isArray(part.paintStrokes)) {
      part.paintStrokes = [];
    }

    for (const stroke of part.paintStrokes) {
      if (
        !stroke.layerId ||
        !validLayerIds.has(stroke.layerId)
      ) {
        stroke.layerId = firstLayerId;
      }
    }
  }

  state.paintLayerCache?.clear();
  state.refreshPaintLayersUI?.();
  state.refreshPaintLayerEffectsUI?.();
}

function pauseProjectPlayback(state) {
  const controller = state.playbackController;

  if (controller) {
    controller.playing = false;
    controller.lastTimestamp = null;

    if (controller.animationFrameId != null) {
      cancelAnimationFrame(controller.animationFrameId);
      controller.animationFrameId = null;
    }

    controller.currentTime = 0;
  }

  state.playback = false;

  if (state.animationManager) {
    state.animationManager.playing = false;
    state.animationManager.currentTime = 0;
  }

  if (state.timeline) {
    state.timeline.currentTime = 0;
  }

  state.currentFrame = 0;
}

export async function restoreProjectData(state, data) {
  if (
    !data ||
    data.format !== "inochi-live2d" ||
    !Array.isArray(data.assets)
  ) {
    throw new Error("対応していないプロジェクトファイルです");
  }

  // 読み込み開始時に古いアニメーションを停止
  pauseProjectPlayback(state);

  // 範囲ガイドは復元直後は非表示（画面側の状態のみ。
  // 保存データ内のガイドパーツと visible は書き換えない）
  state.showRegionGuides = false;

  // 画像をすべて読み込む
  const loadedAssets = await Promise.all(
    data.assets.map(asset => {
      if (
        !asset ||
        typeof asset.data !== "string"
      ) {
        throw new Error("画像データが正しくありません");
      }

      return loadImage(asset.data);
    })
  );

  const savedImages = Array.isArray(data.images)
    ? data.images
    : [];

  const savedParts = Array.isArray(data.parts)
    ? data.parts
    : [];

  const images = savedImages
    .filter(image =>
      image && typeof image === "object"
    )
    .map(image => {
      const {
        assetIndex,
        ...properties
      } = image;

      return {
        ...properties,
        image: restoreAsset(assetIndex, loadedAssets)
      };
    });

  const savedPartIds = new Set(
    savedParts.map(part => part?.id)
  );

  const usedPartIds = new Set();

  const parts = savedParts
    .filter(part =>
      part && typeof part === "object"
    )
    .map(part => {
      const {
        assetIndex,
        ...properties
      } = part;

      let id =
        typeof properties.id === "string" &&
        properties.id
          ? properties.id
          : null;

      if (!id || usedPartIds.has(id)) {
        let n = usedPartIds.size + 1;

        while (usedPartIds.has(`part_${n}`)) {
          n++;
        }

        id = `part_${n}`;
      }

      usedPartIds.add(id);

      return {
        ...properties,
        id,
        ...normalizeClipFields(
          { ...properties, id },
          savedPartIds
        ),
        image: restoreAsset(assetIndex, loadedAssets)
      };
    });

  state.images = images;
  state.parts = parts;

  restorePaintLayers(state, data);

  if (state.paintManager) {
    let maxPaintId = 0;

    for (const part of state.parts) {
      for (const stroke of part.paintStrokes || []) {
        const match = String(stroke.id).match(
          /^paint_(\d+)$/
        );

        if (match) {
          maxPaintId = Math.max(
            maxPaintId,
            Number(match[1])
          );
        }
      }
    }

    state.paintManager.nextId = maxPaintId + 1;
    state.paintManager.currentStroke = null;

    const settings = data.paintSettings || {};

    state.paintManager.color =
      typeof settings.color === "string"
        ? settings.color
        : "#ff6699";

    state.paintManager.size =
      Number.isFinite(settings.size)
        ? Math.max(1, Math.min(200, settings.size))
        : 12;

    state.paintManager.opacity =
      Number.isFinite(settings.opacity)
        ? Math.max(0, Math.min(1, settings.opacity))
        : 1;

    state.paintManager.eraser =
      typeof settings.eraser === "boolean"
        ? settings.eraser
        : false;

    state.paintManager.smoothing =
      Number.isFinite(settings.smoothing)
        ? Math.max(0, Math.min(0.9, settings.smoothing))
        : 0.35;

    state.paintManager.taper =
      Number.isFinite(settings.taper)
        ? Math.max(0, Math.min(1, settings.taper))
        : 0.35;
  }

  const collection = key => cloneData(
    Array.isArray(data[key])
      ? data[key]
      : Array.isArray(data.chat?.[key])
        ? data.chat[key]
        : []
  );

  state.meshes = collection("meshes");
  state.deformers = collection("deformers");
  state.parameters = collection("parameters");
  state.expressions = collection("expressions");
  state.bindings = collection("bindings");
  state.animations = collection("animations");
  const savedGroups = collection("partGroups");
  if (savedGroups.length) {
    state.partGroups = savedGroups.filter(g => g && g.id && g.name);
    const gids = new Set(state.partGroups.map(g => g.id));
    for (const part of state.parts || []) {
      if (part.groupId && !gids.has(part.groupId)) part.groupId = null;
    }
  }
  // 孤児参照の掃除 (削除済みパーツの連動/メッシュ/デフォーマー)
  const validPartIds = new Set((state.parts || []).map(p => p.id));
  state.meshes = (state.meshes || []).filter(m => validPartIds.has(m.partId));
  state.deformers = (state.deformers || []).filter(d => validPartIds.has(d.partId));
  const validDeformerIds = new Set(state.deformers.map(d => d.id));
  for (const d of state.deformers) {
    if (d.parentId && !validDeformerIds.has(d.parentId)) d.parentId = null;
    d.children = (d.children || []).filter(id => validDeformerIds.has(id));
  }
  state.bindings = (state.bindings || []).filter(b =>
    b.targetType === "deformer" ? validDeformerIds.has(b.targetId)
    : b.targetType === "part" ? validPartIds.has(b.targetId) : true);
  // ?v=9000: グループ復元（消えたパーツへの参照は掃除、旧データは空）
  state.moveGroups = normalizeMoveGroups(
    collection("moveGroups"), validPartIds);
  state.selectedMoveGroupId = null;
  // ボーン Stage 1: 骨復元（トップレベル優先、無ければ data.chat から、旧データは空）
  state.bones = normalizeBones(
    collection("bones"), validPartIds);
  state.selectedBoneId = null;
  // ボーン Stage 3: 頂点ウェイトの孤児除去・正規化（旧データは無変更）。
  // 件数は state に残し、除去があったときだけ警告する。
  const weightReport = normalizeMeshesBoneWeights(
    state.meshes || [], state.bones) || {};
  state.boneWeightLoadReport = {
    removed: weightReport.removed || 0,
    changed: weightReport.changed || 0
  };
  if (state.boneWeightLoadReport.removed > 0) {
    console.warn(
      `骨ウェイト: 対応する骨が無いウェイトを頂点${state.boneWeightLoadReport.removed}個分除去しました`);
  }
  state.refreshBoneUI?.();

  restorePhysics(state, data);

  state.chat = data.chat
    ? cloneData(data.chat)
    : null;

  state.project = cloneData(data.project) || {
    name: "Untitled Model",
    version: 1,
    modified: false
  };

  const finiteOr = (value, fallback) =>
    Number.isFinite(value) ? value : fallback;

  state.zoom = Math.max(
    0.05,
    Math.min(20, finiteOr(data.view?.zoom, 1))
  );

  state.panX = finiteOr(data.view?.panX, 0);
  state.panY = finiteOr(data.view?.panY, 0);

  state.selectedPartId = null;

  if (state.partManager) {
    state.partManager.selectedPartId = null;
    state.partManager.nextId = getNextId(
      state.parts,
      "part_"
    );
  }

  if (state.meshManager) {
    state.meshManager.nextId = getNextId(
      state.meshes,
      "mesh_"
    );
  }

  if (state.meshEditor) {
    state.meshEditor.selectedVertexIndex = null;
    state.meshEditor.selectedVertexIndices = [];
    state.meshEditor.enabled = false;
  }
  if (state.meshManager) state.meshManager.selectedMeshId = null;

  if (state.deformerManager) {
    state.deformerManager.nextId = getNextId(
      state.deformers,
      "deformer_"
    );

    state.deformerManager.selectedDeformerId = null;
  }

  if (state.parameterManager) {
    state.parameterManager.nextId = getNextId(
      state.parameters,
      "parameter_"
    );
  }

  if (state.bindingManager) {
    state.bindingManager.nextId = getNextId(
      state.bindings,
      "binding_"
    );
  }

  if (state.animationManager) {
    state.animationManager.nextId = getNextId(
      state.animations,
      "animation_"
    );

    state.animationManager.selectedAnimationId =
      state.animations[0]?.id || null;
  }

  state.currentAnimationId =
    state.animations[0]?.id || null;

  if (state.imageManager) {
    state.imageManager.nextId = getNextId(
      state.images,
      "image_"
    );

    state.imageManager.selectedImageId =
      state.images[0]?.id || null;
  }

  state.history = [];
  state.historyIndex = -1;

  state.project.modified = false;

  // UIと一覧を更新
  state.refreshPartList?.();
  state.refreshDeformerList?.();
  state.refreshExpressionUI?.();
  state.refreshAnimationSelect?.();
  state.refreshTrackUI?.();
  state.refreshInterpolationUI?.();
  state.refreshKeyframeControlsUI?.();
  state.refreshPaintUI?.();
  state.refreshPaintLayersUI?.();
  state.refreshPaintLayerEffectsUI?.();

  // 物理演算をリセットして設定画面を同期
  state.physicsManager?.reset?.();
  state.refreshPhysicsUI?.();

  // スライダーアニメ設定を新しいモデルに合わせて再読み込み
  state.refreshSliderAnim?.({ force: true });

  // キャンバスとタイムラインを更新
  state.requestRender?.();
  state.requestTimelineRender?.();

  return true;
}

export function downloadProjectFile(state) {
  const data = createProjectData(state);

  if (data.project) {
    data.project.modified = false;
  }

  const blob = new Blob(
    [JSON.stringify(data)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;

  const safeName = String(
    state.project?.name || "inochi-model"
  )
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^\.+|\.+$/g, "")
    .trim()
    .slice(0, 80);

  link.download =
    `${safeName || "inochi-model"}.inochi.json`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  if (state.project) {
    state.project.modified = false;
  }
}

export async function readProjectFile(state, file) {
  if (!file) {
    throw new Error("ファイルが選択されていません");
  }

  let data;

  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("プロジェクトファイルの形式が正しくありません");
  }

  return restoreProjectData(state, data);
}
