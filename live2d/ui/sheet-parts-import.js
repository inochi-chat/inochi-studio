
import { createPart } from "../parts/part-manager.js";

// =====================================
// パーツシートZIP読み込み
// 自分のシート切り出し機能が出力したZIPに対応
// =====================================

const CATEGORY_OF = {
  "front hair": "前髪",
  "back hair": "後ろ髪",
  "face": "顔",
  "eyewhite-l": "白目",
  "eyewhite-r": "白目",
  "irides-l": "虹彩",
  "irides-r": "虹彩",
  "eyelash-l": "まつ毛",
  "eyelash-r": "まつ毛",
  "eyebrow-l": "眉",
  "eyebrow-r": "眉",
  "mouth": "口",
  "mouth open": "口",
  "ears-l": "耳",
  "ears-r": "耳",
  "neck": "首",
  "body": "体",
  "tail": "しっぽ",
  "headwear": "帽子"
};

function readZip(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // ZIPの終端レコードを探す
  let eocd = -1;
  const min = Math.max(0, bytes.length - 65557);

  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }

  if (eocd < 0) {
    throw new Error("ZIPファイルの形式が正しくありません");
  }

  const count = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);

  if (!count || count > 300) {
    throw new Error("ZIP内のファイル数が不正です");
  }

  const decoder = new TextDecoder("utf-8");
  const files = new Map();

  let offset = centralOffset;

  for (let i = 0; i < count; i++) {
    if (
      offset + 46 > bytes.length ||
      view.getUint32(offset, true) !== 0x02014b50
    ) {
      throw new Error("ZIPのファイル情報を読み取れません");
    }

    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);

    const nameStart = offset + 46;
    const name = decoder.decode(
      bytes.subarray(nameStart, nameStart + nameLength)
    );

    if (compressedSize > 100 * 1024 * 1024) {
      throw new Error("ZIP内のファイルが大きすぎます");
    }

    if (method !== 0) {
      throw new Error("このZIPの圧縮方式には対応していません");
    }

    if (
      localOffset + 30 > bytes.length ||
      view.getUint32(localOffset, true) !== 0x04034b50
    ) {
      throw new Error("ZIPの画像データを読み取れません");
    }

    const localNameLength = view.getUint16(
      localOffset + 26,
      true
    );

    const localExtraLength = view.getUint16(
      localOffset + 28,
      true
    );

    const dataStart =
      localOffset + 30 + localNameLength + localExtraLength;

    const dataEnd = dataStart + compressedSize;

    if (dataEnd > bytes.length) {
      throw new Error("ZIPのデータが途中で切れています");
    }

    files.set(
      name,
      bytes.slice(dataStart, dataEnd)
    );

    offset +=
      46 + nameLength + extraLength + commentLength;
  }

  return files;
}

function loadPng(bytes) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes], {
      type: "image/png"
    });

    const url = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);

      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;

      const ctx = canvas.getContext("2d");

      if (!ctx) {
        reject(new Error("画像キャンバスを作成できません"));
        return;
      }

      ctx.drawImage(image, 0, 0);
      resolve(canvas);
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("PNG画像を読み込めません"));
    };

    image.src = url;
  });
}

async function importSheetZip(state, file) {
  if (!file || file.size > 100 * 1024 * 1024) {
    throw new Error("ZIPファイルのサイズが大きすぎます");
  }

  const buffer = await file.arrayBuffer();
  const files = readZip(buffer);

  const manifestBytes = files.get("parts.json");

  if (!manifestBytes) {
    throw new Error("parts.jsonが見つかりません");
  }

  const manifest = JSON.parse(
    new TextDecoder("utf-8").decode(manifestBytes)
  );

  if (
    manifest.format !== "inochi-sheet-parts" ||
    !Array.isArray(manifest.parts)
  ) {
    throw new Error("対応していないパーツZIPです");
  }

  if (manifest.parts.length > 100) {
    throw new Error("パーツ数が多すぎます");
  }

  const processedWidth =
    Number(manifest.source?.processedWidth) ||
    Number(manifest.source?.width) ||
    1200;

  const scale = Math.min(1, 1200 / processedWidth);

  const imported = [];

  for (const meta of manifest.parts) {
    if (
      !meta ||
      typeof meta.file !== "string" ||
      !meta.file.endsWith(".png")
    ) {
      continue;
    }

    const png = files.get(meta.file);

    if (!png) continue;

    const canvas = await loadPng(png);

    const x = Number.isFinite(meta.x)
      ? meta.x
      : Number(meta.xRatio || 0) * processedWidth;

    const y = Number.isFinite(meta.y)
      ? meta.y
      : Number(meta.yRatio || 0) *
        (Number(manifest.source?.processedHeight) || 1200);

    let name = String(meta.name || "sheet part");

    const created = createPart(state, {
      name,
      image: canvas,
      x: x * scale,
      y: y * scale,
      width: canvas.width * scale,
      height: canvas.height * scale
    });

    created.category = CATEGORY_OF[name] || "未分類";

    imported.push(created);
  }

  if (!imported.length) {
    throw new Error("読み込めるPNGパーツがありません");
  }

  state.refreshPartList?.();
  state.requestRender?.();
  state.syncCanvasEmpty?.();

  return imported.length;
}

// =====================================
// UI
// =====================================

export function initializeSheetPartsImport(state) {
  if (document.getElementById("sheetPartsImportButton")) {
    return;
  }

  const panel =
    document.getElementById("featuresAllPanel") ||
    document.getElementById("featurePack");

  const button = document.createElement("button");
  button.type = "button";
  button.id = "sheetPartsImportButton";
  button.textContent = "📦 パーツシートZIPを読み込む";

  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".zip,application/zip";
  input.hidden = true;

  button.addEventListener("click", () => {
    input.click();
  });

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;

    button.disabled = true;
    button.textContent = "📦 読み込み中…";

    try {
      const count = await importSheetZip(state, file);
      alert(`${count}個のパーツを追加しました！`);
    } catch (error) {
      console.error(error);
      alert(error.message || "ZIPの読み込みに失敗しました");
    } finally {
      button.disabled = false;
      button.textContent = "📦 パーツシートZIPを読み込む";
      input.value = "";
    }
  });

  if (panel) {
    panel.appendChild(button);
  } else {
    document.body.appendChild(button);
  }

  document.body.appendChild(input);
}
