
import { createPart } from "../parts/part-manager.js";

// =====================================
// パーツシートZIP読み込み
// =====================================

const MAX_ZIP_SIZE = 100 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 8000000;
const MAX_PARTS = 100;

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

// =====================================
// ZIP読み込み
// =====================================

function readZip(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  let eocd = -1;

  const min = Math.max(0, bytes.length - 65557);

  for (
    let i = bytes.length - 22;
    i >= min;
    i--
  ) {
    if (
      i + 22 <= bytes.length &&
      view.getUint32(i, true) === 0x06054b50
    ) {
      eocd = i;
      break;
    }
  }

  if (eocd < 0) {
    throw new Error("ZIPファイルの形式が正しくありません");
  }

  const diskNumber = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const diskCount = view.getUint16(eocd + 8, true);
  const count = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);

  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    diskCount !== count ||
    !count ||
    count > 300
  ) {
    throw new Error("ZIP内のファイル数が不正です");
  }

  if (
    centralOffset + centralSize > eocd ||
    centralOffset >= bytes.length
  ) {
    throw new Error("ZIPのファイル情報が不正です");
  }

  const decoder = new TextDecoder("utf-8");
  const files = new Map();

  let offset = centralOffset;
  let totalSize = 0;

  for (let i = 0; i < count; i++) {
    if (
      offset + 46 > bytes.length ||
      view.getUint32(offset, true) !== 0x02014b50
    ) {
      throw new Error("ZIPのファイル情報を読み取れません");
    }

    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);

    const recordEnd =
      offset + 46 + nameLength + extraLength + commentLength;

    if (recordEnd > bytes.length) {
      throw new Error("ZIPのファイル名情報が不正です");
    }

    const nameStart = offset + 46;

    const name = decoder.decode(
      bytes.subarray(nameStart, nameStart + nameLength)
    );

    if (
      !name ||
      name.includes("..") ||
      name.startsWith("/") ||
      name.includes("\\")
    ) {
      throw new Error("ZIP内のファイル名が不正です");
    }

    if (files.has(name)) {
      throw new Error("ZIP内に重複したファイルがあります");
    }

    if (
      flags & 0x0001 ||
      flags & 0x0008 ||
      method !== 0
    ) {
      throw new Error("このZIPの形式には対応していません");
    }

    if (
      compressedSize !== uncompressedSize ||
      uncompressedSize > MAX_ZIP_SIZE
    ) {
      throw new Error("ZIP内のファイルサイズが不正です");
    }

    totalSize += uncompressedSize;

    if (totalSize > MAX_ZIP_SIZE) {
      throw new Error("ZIPの展開サイズが大きすぎます");
    }

    if (
      localOffset + 30 > bytes.length ||
      view.getUint32(localOffset, true) !== 0x04034b50
    ) {
      throw new Error("ZIPの画像データを読み取れません");
    }

    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);

    if (
      localFlags !== flags ||
      localMethod !== method
    ) {
      throw new Error("ZIPのデータ情報が一致しません");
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

    if (
      dataStart < localOffset ||
      dataEnd > centralOffset
    ) {
      throw new Error("ZIPのデータが途中で切れています");
    }

    files.set(
      name,
      bytes.slice(dataStart, dataEnd)
    );

    offset = recordEnd;
  }

  return files;
}

// =====================================
// PNG読み込み
// =====================================

function loadPng(bytes) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes], {
      type: "image/png"
    });

    const url = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);

      const width = image.naturalWidth;
      const height = image.naturalHeight;

      if (
        !width ||
        !height ||
        width * height > MAX_IMAGE_PIXELS
      ) {
        reject(
          new Error("パーツ画像のサイズが大きすぎます")
        );
        return;
      }

      const canvas = document.createElement("canvas");

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");

      if (!ctx) {
        reject(
          new Error("画像キャンバスを作成できません")
        );
        return;
      }

      ctx.drawImage(image, 0, 0);

      resolve(canvas);
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);

      reject(
        new Error("PNG画像を読み込めません")
      );
    };

    image.src = url;
  });
}

// =====================================
// ZIPからパーツを読み込む
// =====================================

async function importSheetZip(state, file) {
  if (!file || file.size > MAX_ZIP_SIZE) {
    throw new Error("ZIPファイルのサイズが大きすぎます");
  }

  const buffer = await file.arrayBuffer();
  const files = readZip(buffer);

  const manifestBytes = files.get("parts.json");

  if (!manifestBytes) {
    throw new Error("parts.jsonが見つかりません");
  }

  let manifest;

  try {
    manifest = JSON.parse(
      new TextDecoder("utf-8").decode(manifestBytes)
    );
  } catch {
    throw new Error("parts.jsonを読み取れません");
  }

  if (
    manifest.format !== "inochi-sheet-parts" ||
    !Array.isArray(manifest.parts)
  ) {
    throw new Error("対応していないパーツZIPです");
  }

  if (
    manifest.parts.length === 0 ||
    manifest.parts.length > MAX_PARTS
  ) {
    throw new Error("パーツ数が不正です");
  }

  const processedWidth =
    Number(manifest.source?.processedWidth) ||
    Number(manifest.source?.width);

  const processedHeight =
    Number(manifest.source?.processedHeight) ||
    Number(manifest.source?.height);

  if (
    !Number.isFinite(processedWidth) ||
    !Number.isFinite(processedHeight) ||
    processedWidth <= 0 ||
    processedHeight <= 0 ||
    processedWidth > 100000 ||
    processedHeight > 100000
  ) {
    throw new Error("シート画像のサイズ情報が不正です");
  }

  // シート切り出し時と同じ縮小率
  const scale = Math.min(
    1,
    1200 / processedWidth
  );

  // 先にすべてのPNGを読み込む
  // 失敗した場合はパーツを追加しない
  const prepared = [];

  for (const meta of manifest.parts) {
    if (
      !meta ||
      typeof meta.file !== "string" ||
      !meta.file.endsWith(".png")
    ) {
      continue;
    }

    const png = files.get(meta.file);

    if (!png) {
      throw new Error(
        `${meta.file} がZIP内に見つかりません`
      );
    }

    const canvas = await loadPng(png);

    const x = Number.isFinite(meta.x)
      ? meta.x
      : Number(meta.xRatio || 0) * processedWidth;

    const y = Number.isFinite(meta.y)
      ? meta.y
      : Number(meta.yRatio || 0) * processedHeight;

    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      y < 0 ||
      x > processedWidth ||
      y > processedHeight
    ) {
      throw new Error("パーツの位置情報が不正です");
    }

    const name = String(
      meta.name || "sheet part"
    );

    prepared.push({
      name,
      canvas,
      x,
      y
    });
  }

  if (!prepared.length) {
    throw new Error("読み込めるPNGパーツがありません");
  }

  // 全画像の確認が終わってから追加
  for (const item of prepared) {
    const created = createPart(state, {
      name: item.name,
      image: item.canvas,
      x: item.x * scale,
      y: item.y * scale,
      width: item.canvas.width * scale,
      height: item.canvas.height * scale
    });

    created.category =
      CATEGORY_OF[item.name] || "未分類";
  }

  state.refreshPartList?.();
  state.requestRender?.();
  state.syncCanvasEmpty?.();

  return prepared.length;
}

// =====================================
// UI初期化
// =====================================

export function initializeSheetPartsImport(state) {
  if (
    document.getElementById("sheetPartsImportButton")
  ) {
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
      const count = await importSheetZip(
        state,
        file
      );

      alert(
        `${count}個のパーツを追加しました！`
      );
    } catch (error) {
      console.error(error);

      alert(
        error.message ||
        "ZIPの読み込みに失敗しました"
      );
    } finally {
      button.disabled = false;

      button.textContent =
        "📦 パーツシートZIPを読み込む";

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
