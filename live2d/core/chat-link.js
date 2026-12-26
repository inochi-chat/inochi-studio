// =========================
// チャット連携（inochi-chat）
// 「チャット用に書き出し」: 動きの初期設定（リグプリセット）を
//   付けてから、チャット側で読み込める .inochi.json を書き出す
// 「チャットで開く」: inochi-chat を新しいタブで開く
//
// 使い方: live2d/main.js に2行足すだけ
//   import { initializeChatLink } from "./core/chat-link.js";
//   initializeChatLink(state);   // initializeProjectControls の後
// =========================

import { createProjectData } from "./project-serializer.js?v=6300";
import { ensureSliderBindings } from "../ui/slider-anim.js?v=7500";
import { alignGuidesToFace } from "../ui/guide-align.js?v=7500";

const CHAT_URL = "https://inochi-chat.github.io/inochi-chat/";

// チャット側の動き（呼吸・まばたき・視線・口・首かしげ）に対応する
// パラメータ。無いものだけ追加するので、手作業で付けた設定は壊れない。
const CHAT_PARAMETERS = [
  { id: "ParamBreath", name: "呼吸", min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: "ParamAngleZ", name: "顔の傾き", min: -30, max: 30, defaultValue: 0, step: 0.1 },
  { id: "ParamEyeBallX", name: "視線の左右", min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: "ParamEyeBallY", name: "視線の上下", min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: "ParamEyeLOpen", name: "左目の開閉", min: 0, max: 1, defaultValue: 1, step: 0.01 },
  { id: "ParamEyeROpen", name: "右目の開閉", min: 0, max: 1, defaultValue: 1, step: 0.01 },
  { id: "ParamMouthOpenY", name: "口の開閉", min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: "ParamMouthForm", name: "口の形", min: -1, max: 1, defaultValue: 0, step: 0.01 }
];

// レイヤー名からパーツの種類を判定（image-import-ui と同じルール）
function detectPartCategory(name) {
  const text = String(name || "").toLowerCase();
  const rules = [
    { category: "前髪", words: ["front hair", "fronthair", "bang", "fringe"] },
    { category: "後ろ髪", words: ["back hair", "backhair"] },
    { category: "横髪", words: ["side hair", "sidehair"] },
    { category: "しっぽ", words: ["tail"] },
    { category: "眉", words: ["eyebrow", "brow", "眉"] },
    { category: "白目", words: ["eyewhite", "sclera"] },
    { category: "虹彩", words: ["irides", "iris"] },
    { category: "まつ毛", words: ["eyelash"] },
    { category: "鼻", words: ["nose", "鼻"] },
    { category: "口", words: ["mouth", "lip", "口"] },
    { category: "手袋", words: ["handwear", "glove"] },
    { category: "下半身の服", words: ["bottomwear", "legwear"] },
    { category: "靴", words: ["footwear", "shoe"] },
    { category: "帽子", words: ["headwear", "earwear", "neckwear", "hat"] },
    { category: "上半身の服", words: ["topwear", "cloth", "dress", "shirt", "jacket"] },
    { category: "耳", words: ["ears", "ear", "耳"] },
    { category: "首", words: ["neck", "首"] },
    { category: "顔", words: ["face", "skin", "顔"] }
  ];
  for (const rule of rules) {
    if (rule.words.some(word => text.includes(word))) {
      return rule.category;
    }
  }
  return "未分類";
}

// 書き出し前の自動セットアップ（不足分だけ補う）
export function applyChatRigPreset(state) {
  if (!Array.isArray(state.parameters)) state.parameters = [];
  for (const preset of CHAT_PARAMETERS) {
    if (!state.parameters.some(parameter => parameter.id === preset.id)) {
      state.parameters.push({
        ...preset,
        value: preset.defaultValue,
        visible: true
      });
    }
  }
  for (const part of state.parts || []) {
    if (!part.category || part.category === "未分類") {
      part.category = detectPartCategory(part.name);
    }
  }
}


// ---------- 大きなイラスト用 範囲プリセット（エス／花火） ----------
// 1枚絵の上に「目・口・髪・耳」の範囲ガイドを置く。
// ガイドはスタジオ上で移動・拡縮して調整でき、
// 書き出し時に chat.rig としてチャット側へ渡る。
// ※これは本物のパーツ分けではなく、平らな絵の範囲リグ。
const REGION_PRESETS = {
  es: {
    label: "エス用プリセット",
    viewW: 1229, viewH: 2048, centerX: 616, neckY: 520,
    bottomY: 1420, displayScale: 1.22, skin: "#f3ddd8", smile: false,
    hair: { x: 272, y: 32, w: 832, h: 520 },
    ears: [],
    eyes: [
      { x: 420, y: 297, w: 120, h: 62 },
      { x: 628, y: 297, w: 120, h: 62 }
    ],
    mouth: { x: 592, y: 424, w: 96, h: 64 },
    motion: { earTwitch: false, earSway: 0, tilt: 0.5, wander: 0.6, tail: false }
  },
  maru: {
    label: "花火用プリセット",
    viewW: 1546, viewH: 2554, centerX: 784, neckY: 1330,
    bottomY: 1780, displayScale: 1.28, skin: "#f7e3dc", smile: true,
    hair: { x: 420, y: 112, w: 1190, h: 980 },
    ears: [
      { x: 322, y: 0, w: 462, h: 504 },
      { x: 1064, y: 126, w: 482, h: 476 }
    ],
    eyes: [
      { x: 493, y: 911, w: 190, h: 110 },
      { x: 913, y: 911, w: 190, h: 110 }
    ],
    mouth: { x: 735, y: 1199, w: 84, h: 52 },
    motion: { earTwitch: true, earSway: 0.012, tilt: 1, wander: 1, tail: false }
  }
};

function largestImagePart(state) {
  return (state.parts || [])
    .filter(part => part.image
      && !String(part.name || "").startsWith("region:"))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;
}

// ガイド用の切り抜き画像を作る（半透明で重ねて見えるように）
function cropGuideImage(basePart, region) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(region.w));
  canvas.height = Math.max(1, Math.round(region.h));
  const ctx = canvas.getContext("2d");
  const scaleX = (basePart.image.naturalWidth || basePart.width)
    / basePart.width;
  const scaleY = (basePart.image.naturalHeight || basePart.height)
    / basePart.height;
  ctx.drawImage(
    basePart.image,
    (region.x - basePart.x) * scaleX,
    (region.y - basePart.y) * scaleY,
    region.w * scaleX, region.h * scaleY,
    0, 0, canvas.width, canvas.height
  );
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = "rgba(255,95,210,.28)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function applyRegionPreset(state, presetName) {
  const preset = REGION_PRESETS[presetName];
  const basePart = largestImagePart(state);
  if (!preset || !basePart) {
    throw new Error("先に大きなイラストを読み込んでね。");
  }
  // 古いガイドを消してから置き直す
  state.parts = state.parts.filter(
    part => !String(part.name || "").startsWith("region:"));
  const ratioX = basePart.width / preset.viewW;
  const ratioY = basePart.height / preset.viewH;
  const place = region => ({
    x: basePart.x + region.x * ratioX,
    y: basePart.y + region.y * ratioY,
    w: region.w * ratioX,
    h: region.h * ratioY
  });
  const guides = [
    ["region:hair", preset.hair],
    ...preset.ears.map((ear, i) => [`region:ear${i}`, ear]),
    ...preset.eyes.map((eye, i) => [`region:eye${i}`, eye]),
    ["region:mouth", preset.mouth]
  ];
  let nextId = Math.max(0, ...state.parts.map(
    part => Number(String(part.id).match(/part_(\d+)/)?.[1] || 0))) + 1;
  for (const [name, region] of guides) {
    if (!region) continue;
    const placed = place(region);
    state.parts.push({
      id: `part_${nextId++}`,
      name,
      image: cropGuideImage(basePart, placed),
      x: placed.x, y: placed.y,
      width: placed.w, height: placed.h,
      rotation: 0, scaleX: 1, scaleY: 1,
      visible: true, locked: false, opacity: 0.55,
      parentId: null, meshId: null, deformerIds: [],
      category: "ガイド",
      createdAt: Date.now()
    });
  }
  state.chatRigPreset = presetName;
  // プリセット適用直後は位置合わせのためガイド表示ON
  // （画面側の状態のみ。保存データには入れない）
  state.showRegionGuides = true;
  state.refreshPartList?.();
  state.requestRender?.();
}

// ガイドパーツの現在位置から chat.rig を作る
function collectChatRig(state) {
  const basePart = largestImagePart(state);
  const guides = (state.parts || []).filter(
    part => String(part.name || "").startsWith("region:"));
  if (!basePart || guides.length === 0) return null;
  const preset = REGION_PRESETS[state.chatRigPreset] || {};
  const ratioY = basePart.height / (preset.viewH || basePart.height);
  const byName = name => guides.find(part => part.name === name);
  const rect = part => part ? {
    x: part.x, y: part.y, w: part.width, h: part.height
  } : null;
  return {
    base: {
      x: basePart.x, y: basePart.y,
      w: basePart.width, h: basePart.height
    },
    centerX: basePart.x + (preset.centerX
      ? preset.centerX * basePart.width / preset.viewW
      : basePart.width / 2),
    neckY: basePart.y + (preset.neckY
      ? preset.neckY * ratioY : basePart.height * 0.25),
    bottomY: basePart.y + (preset.bottomY
      ? preset.bottomY * ratioY : basePart.height * 0.58),
    displayScale: preset.displayScale || 1.25,
    skin: preset.skin || "#f6e0da",
    smile: !!preset.smile,
    hair: rect(byName("region:hair")),
    ears: guides.filter(part => part.name.startsWith("region:ear"))
      .map(rect),
    eyes: guides.filter(part => part.name.startsWith("region:eye"))
      .map(rect),
    mouth: rect(byName("region:mouth")),
    motion: preset.motion || {
      earTwitch: false, earSway: 0, tilt: 0.7, wander: 0.8, tail: false
    }
  };
}

// チャット用に書き出す（既存の保存形式そのまま＋連携メモ）
export function downloadChatCharacter(state) {
  const visibleParts = (state.parts || []).filter(
    part => part.visible !== false && part.image
  );
  if (visibleParts.length === 0) {
    throw new Error("パーツがまだありません。先にPSDや画像を読み込んでね。");
  }

  applyChatRigPreset(state);

  // D-1: createProjectData が複製データだけを基準姿勢へ正規化する。
  // 画面上の姿勢・自動モーションは止めず、そのまま継続する。
  const data = createProjectData(state);
  const warnings = [...(data.exportWarnings || [])];

  // D-1: 連動の不足分は書き出し用複製の上でだけ補う。
  // 基準姿勢のパーツ値から作るので、再生中の瞬間の値が焼き付かない。
  // 画面上の state には連動を追加しない。
  let addedBindings = 0;
  try {
    const exportState = {
      parts: data.parts,
      parameters: data.parameters,
      bindings: data.bindings
    };
    addedBindings = ensureSliderBindings(exportState);
    data.parts = exportState.parts;
    data.parameters = exportState.parameters;
    data.bindings = exportState.bindings;
    if (addedBindings > 0) {
      warnings.push(`不足していた連動を${addedBindings}件補って書き出しました`);
    }
  } catch (error) {
    console.warn("連動の補完に失敗しました", error);
    warnings.push("連動の補完に失敗しました（既存の連動のまま書き出します）");
  }
  // チャット側が読む連携情報（無くても動くが、あると確実）
  const rig = collectChatRig(state);
  if (rig) {
    // ガイドはチャット側では描かない（範囲情報だけ渡す）
    const removedIds = new Set(
      data.parts
        .filter(part =>
          String(part.name || "").startsWith("region:"))
        .map(part => part.id)
    );
    data.parts = data.parts.filter(
      part => !removedIds.has(part.id));
    // 消えたガイドを指す参照は残さない
    data.physics = (data.physics || []).filter(
      entry => !removedIds.has(entry.partId));
    data.meshes = (data.meshes || []).filter(
      mesh => !removedIds.has(mesh.partId));
    data.deformers = (data.deformers || []).filter(
      deformer => !removedIds.has(deformer.partId));
    for (const part of data.parts) {
      if (removedIds.has(part.clipToPartId)) {
        part.clipToPartId = null;
        part.clipMode = "alpha";
      }
    }
  }

  // 既存の chat 設定（display / fullBody / rig など）は壊さない
  const existingChat =
    data.chat && typeof data.chat === "object" && !Array.isArray(data.chat)
      ? data.chat
      : {};

  // 動きまわり一式：トップレベルと data.chat の両方に残す
  const clone = value => JSON.parse(JSON.stringify(value ?? []));
  const collections = {
    animations: clone(data.animations),
    parameters: clone(data.parameters),
    bindings: clone(data.bindings),
    meshes: clone(data.meshes),
    deformers: clone(data.deformers),
    physics: clone(data.physics),
    expressions: clone(data.expressions),
    // パーツ側クリッピング設定の一覧（part 本体にも入っている）
    clips: (data.parts || [])
      .filter(part => part.clipToPartId)
      .map(part => ({
        partId: part.id,
        clipToPartId: part.clipToPartId,
        clipMode: part.clipMode === "inverse" ? "inverse" : "alpha"
      }))
  };

  // トップレベルにも必ず揃える（serializer 済みだが保証として）
  data.animations = collections.animations;
  data.parameters = collections.parameters;
  data.bindings = collections.bindings;
  data.meshes = collections.meshes;
  data.deformers = collections.deformers;
  data.physics = collections.physics;
  data.expressions = collections.expressions;

  data.chat = {
    // display / fullBody など既存キーを先に敷いて保持する
    ...existingChat,
    version: 2,
    rig: rig ?? existingChat.rig ?? null,
    name: state.project?.name || existingChat.name || "",
    // parameters は完全なオブジェクト配列。
    // 旧形式（id の配列）は parameterIds として併記する。
    animations: clone(collections.animations),
    parameters: clone(collections.parameters),
    parameterIds: (data.parameters || [])
      .map(parameter => parameter.id)
      .filter(Boolean),
    bindings: clone(collections.bindings),
    meshes: clone(collections.meshes),
    deformers: clone(collections.deformers),
    physics: clone(collections.physics),
    expressions: clone(collections.expressions),
    clips: clone(collections.clips),
    counts: {
      parts: (data.parts || []).length,
      animations: collections.animations.length,
      parameters: collections.parameters.length,
      bindings: collections.bindings.length,
      meshes: collections.meshes.length,
      deformers: collections.deformers.length,
      physics: collections.physics.length,
      expressions: collections.expressions.length,
      clips: collections.clips.length
    },
    // D-1: チャット側が駆動するパラメータと基準ポーズを明示する。
    // スタジオの自動モーション (スライダー動き) をチャットでも常時再生すると
    // 音声リップシンク・まばたきと二重駆動になるため、再生対象の選別に使う。
    // アニメーション自体は削除しない (スタジオへ戻せばそのまま使える)。
    playback: {
      basePose: data.basePose || null,
      autoAnimationName: "スライダー動き",
      chatDrivenParameterIds: [
        "ParamBreath", "ParamEyeLOpen", "ParamEyeROpen",
        "ParamMouthOpenY", "ParamMouthForm",
        "ParamEyeBallX", "ParamEyeBallY", "ParamAngleZ"
      ],
      note: "chatDrivenParameterIds はチャット側の待機/発話/口パクが駆動する。"
        + "スライダー動きの同パラメータのトラックを常時再生すると二重駆動になる"
    },
    warnings,
    note: "inochi-chat の「キャラ読込」で読み込めます"
  };

  const blob = new Blob([JSON.stringify(data)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download =
    `${state.project?.name || "inochi-model"}.inochi.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { warnings, addedBindings, basePose: data.basePose || null };
}

export function initializeChatLink(state) {
  const saveButton = document.getElementById("saveButton");
  const buttonArea = saveButton?.parentElement;
  if (!buttonArea || document.getElementById("chatExportButton")) return;

  // ヘッダーがはみ出さないよう、追加ボタンは「…」メニューにまとめる
  const moreWrap = document.createElement("div");
  moreWrap.className = "header-more";
  const moreButton = document.createElement("button");
  moreButton.type = "button";
  moreButton.className = "header-more-button";
  moreButton.textContent = "…";
  moreButton.title = "チャット連携メニュー";
  moreButton.setAttribute("aria-label", "チャット連携メニュー");
  moreButton.setAttribute("aria-expanded", "false");
  const morePanel = document.createElement("div");
  morePanel.className = "header-more-panel";
  morePanel.hidden = true;
  moreButton.addEventListener("click", event => {
    event.stopPropagation();
    morePanel.hidden = !morePanel.hidden;
    moreButton.setAttribute("aria-expanded", String(!morePanel.hidden));
  });
  document.addEventListener("click", event => {
    if (!moreWrap.contains(event.target)) {
      morePanel.hidden = true;
      moreButton.setAttribute("aria-expanded", "false");
    }
  });
  moreWrap.append(moreButton, morePanel);
  buttonArea.appendChild(moreWrap);
  const menuArea = morePanel;

  const exportButton = document.createElement("button");
  exportButton.id = "chatExportButton";
  exportButton.type = "button";
  exportButton.textContent = "チャット用に書き出し";
  exportButton.className = saveButton.className;
  exportButton.addEventListener("click", () => {
    try {
      const result = downloadChatCharacter(state);
      alert("書き出しました！\nチャット画面の「キャラ読込」から"
        + "このファイルを選んでね。"
        + (result?.warnings?.length
          ? "\n\n注意:\n・" + result.warnings.join("\n・") : ""));
    } catch (error) {
      console.error(error);
      alert("書き出しに失敗しました: " + error.message);
    }
  });
  menuArea.appendChild(exportButton);

  for (const presetName of ["es", "maru"]) {
    const presetButton = document.createElement("button");
    presetButton.type = "button";
    presetButton.textContent = REGION_PRESETS[presetName].label;
    presetButton.className = saveButton.className;
    presetButton.addEventListener("click", async () => {
      try {
        await applyRegionPreset(state, presetName);
        alert("範囲ガイドを置きました。\n"
          + "ずれているガイドは移動・拡縮で合わせて、"
          + "「チャット用に書き出し」を押してね。");
      } catch (error) {
        console.error(error);
        alert(error.message);
      }
    });
    menuArea.appendChild(presetButton);
  }

  // 範囲ガイド（region:）の表示ON/OFF。画面側の状態だけで、
  // ガイドパーツ自体や保存データの visible は変えない。
  const guideButton = document.createElement("button");
  guideButton.id = "regionGuideToggleButton";
  guideButton.type = "button";
  guideButton.className = saveButton.className;
  const paintGuideButton = () => {
    guideButton.textContent = state.showRegionGuides
      ? "🧭 範囲ガイド：ON" : "🧭 範囲ガイド：OFF";
  };
  paintGuideButton();
  guideButton.addEventListener("click", () => {
    state.showRegionGuides = !state.showRegionGuides;
    paintGuideButton();
    state.requestRender?.();
  });
  // プリセット適用・復元で状態が変わっても表示を合わせる
  moreButton.addEventListener("click", paintGuideButton);
  menuArea.appendChild(guideButton);

  // ガイドを元画像の顔位置へ自動で合わせる (?v=7500)
  const alignButton = document.createElement("button");
  alignButton.id = "guideAlignButton";
  alignButton.type = "button";
  alignButton.className = saveButton.className;
  alignButton.textContent = "🎯 ガイドを顔に合わせる";
  alignButton.addEventListener("click", () => {
    const result = alignGuidesToFace(state);
    paintGuideButton();
    if (result.reason === "aligned" || result.reason === "created") {
      alert((result.created
        ? "ガイドを作って、顔の位置に合わせました。\n"
        : "ガイドと表情差分を顔の位置に合わせました。\n")
        + "ずれている所は移動で微調整できます (Undoで戻せます)。");
    } else if (result.reason === "already-aligned") {
      alert("ガイドは既に顔の位置に合っています。");
    } else if (result.reason === "implausible") {
      alert("位置の計算が大きく外れたので、安全のため何も動かしませんでした。");
    } else if (result.reason === "no-base") {
      alert("元になるイラストがありません。先に大きなイラストを読み込んでね。");
    } else {
      alert("顔の位置を読み取れなかったので、何も動かしませんでした。");
    }
  });
  menuArea.appendChild(alignButton);

  const chatButton = document.createElement("button");
  chatButton.id = "openChatButton";
  chatButton.type = "button";
  chatButton.textContent = "チャットで開く";
  chatButton.className = saveButton.className;
  chatButton.addEventListener("click", () => {
    window.open(CHAT_URL, "_blank");
  });
  menuArea.appendChild(chatButton);
}
