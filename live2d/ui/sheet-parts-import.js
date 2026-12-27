
import { createPart } from "../parts/part-manager.js?v=10100";

// =====================================
// パーツZIP読み込み 3.0
// CRC検証・ファイル照合・メモリ管理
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
// CRC32
// =====================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let n = 0; n < 256; n++) {
    let c = n;

    for (let k = 0; k < 8; k++) {
      c = c & 1
        ? 0xedb88320 ^ (c >>> 1)
        : c >>> 1;
    }

    table[n] = c >>> 0;
  }

  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;

  for (let i = 0; i < bytes.length; i++) {
    crc =
      CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^
      (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

// =====================================
// ZIP展開
// =====================================

async function decompressRaw(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error(
      "このブラウザでは圧縮ZIPを読み込めません。非圧縮ZIPを使用してください"
    );
  }

  try {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));

    return new Uint8Array(
      await new Response(stream).arrayBuffer()
    );
  } catch {
    throw new Error("ZIPの圧縮データを展開できません");
  }
}

// =====================================
// ZIP読み込み
// =====================================

async function readZip(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  let eocd = -1;
  const min = Math.max(0, bytes.length - 65557);

  for (let i = bytes.length - 22; i >= min; i--) {
    if (
      i + 22 <= bytes.length &&
      view.getUint32(i, true) === 0x06054b50
    ) {
      const commentLength = view.getUint16(i + 20, true);

      if (i + 22 + commentLength === bytes.length) {
        eocd = i;
        break;
      }
    }
  }

  if (eocd < 0) {
    throw new Error("ZIPファイルの形式が正しくありません");
  }

  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const diskCount = view.getUint16(eocd + 8, true);
  const count = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);

  if (
    disk !== 0 ||
    centralDisk !== 0 ||
    diskCount !== count ||
    !count ||
    count > 300
  ) {
    throw new Error("ZIP内のファイル数が不正です");
  }

  if (
    centralOffset + centralSize !== eocd ||
    centralOffset >= bytes.length
  ) {
    throw new Error("ZIPの情報が不正です");
  }

  const decoder = new TextDecoder("utf-8", {
    fatal: true
  });

  const files = new Map();

  let offset = centralOffset;
  let totalSize = 0;

  for (let i = 0; i < count; i++) {
    if (
      offset + 46 > eocd ||
      view.getUint32(offset, true) !== 0x02014b50
    ) {
      throw new Error("ZIPのファイル情報を読み取れません");
    }

    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const expectedCrc = view.getUint32(offset + 16, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);

    const recordEnd =
      offset + 46 + nameLength + extraLength + commentLength;

    if (recordEnd > eocd) {
      throw new Error("ZIPのファイル情報が不正です");
    }

    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      throw new Error("大容量ZIP形式には対応していません");
    }

    let name;

    try {
      name = decoder.decode(
        bytes.subarray(offset + 46, offset + 46 + nameLength)
      );
    } catch {
      throw new Error("ZIP内のファイル名を読み取れません");
    }

    if (
      !name ||
      name.includes("..") ||
      name.startsWith("/") ||
      name.includes("\\") ||
      name.includes("\0")
    ) {
      throw new Error("ZIP内のファイル名が不正です");
    }

    if (files.has(name)) {
      throw new Error("ZIP内に重複したファイルがあります");
    }

    if (
      flags & 0x0001 ||
      flags & 0x0008 ||
      (method !== 0 && method !== 8)
    ) {
      throw new Error("このZIPの形式には対応していません");
    }

    totalSize += uncompressedSize;

    if (
      compressedSize > MAX_ZIP_SIZE ||
      totalSize > MAX_ZIP_SIZE
    ) {
      throw new Error("ZIPの展開サイズが大きすぎます");
    }

    if (
      localOffset + 30 > centralOffset ||
      view.getUint32(localOffset, true) !== 0x04034b50
    ) {
      throw new Error("ZIPの画像データを読み取れません");
    }

    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);

    const localNameStart = localOffset + 30;
    const localNameEnd = localNameStart + localNameLength;

    if (
      localFlags !== flags ||
      localMethod !== method ||
      localNameEnd + localExtraLength > centralOffset
    ) {
      throw new Error("ZIPのデータ情報が一致しません");
    }

    let localName;

    try {
      localName = decoder.decode(
        bytes.subarray(localNameStart, localNameEnd)
      );
    } catch {
      throw new Error("ZIP内のファイル名が不正です");
    }

    if (localName !== name) {
      throw new Error("ZIPのファイル名が一致しません");
    }

    const dataStart = localNameEnd + localExtraLength;
    const dataEnd = dataStart + compressedSize;

    if (
      dataStart < localOffset ||
      dataEnd > centralOffset
    ) {
      throw new Error("ZIPのデータが途中で切れています");
    }

    const compressed = bytes.slice(dataStart, dataEnd);

    const data = method === 0
      ? compressed
      : await decompressRaw(compressed);

    if (data.length !== uncompressedSize) {
      throw new Error("ZIPの展開サイズが一致しません");
    }

    if (crc32(data) !== expectedCrc) {
      throw new Error(
        `${name} のデータが破損しています`
      );
    }

    files.set(name, data);

    offset = recordEnd;
  }

  if (offset !== centralOffset + centralSize) {
    throw new Error("ZIPのファイル情報の長さが一致しません");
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

    let finished = false;

    const cleanup = () => {
      if (finished) return;

      finished = true;
      URL.revokeObjectURL(url);
      image.onload = null;
      image.onerror = null;
      image.src = "";
    };

    image.onload = () => {
      const width = image.naturalWidth;
      const height = image.naturalHeight;

      if (
        !width ||
        !height ||
        width * height > MAX_IMAGE_PIXELS
      ) {
        cleanup();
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
        canvas.width = 1;
        canvas.height = 1;
        cleanup();

        reject(
          new Error("画像キャンバスを作成できません")
        );
        return;
      }

      try {
        ctx.drawImage(image, 0, 0);
        cleanup();
        resolve(canvas);
      } catch {
        canvas.width = 1;
        canvas.height = 1;
        cleanup();

        reject(
          new Error("PNG画像を読み込めません")
        );
      }
    };

    image.onerror = () => {
      cleanup();
      reject(new Error("PNG画像を読み込めません"));
    };

    image.src = url;
  });
}

// =====================================
// 共通処理
// =====================================

function readNumber(value, fallback = 0) {
  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : fallback;
}

function releaseCanvases(items) {
  for (const item of items) {
    if (item.canvas) {
      item.canvas.width = 1;
      item.canvas.height = 1;
    }
  }
}

// =====================================
// ZIPからパーツを読み込む
// =====================================

async function importSheetZip(state, file) {
  if (!file || file.size > MAX_ZIP_SIZE) {
    throw new Error("ZIPファイルのサイズが大きすぎます");
  }

  const buffer = await file.arrayBuffer();
  const files = await readZip(buffer);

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

  if (!Array.isArray(manifest.parts)) {
    throw new Error("パーツ情報がありません");
  }

  if (
    manifest.parts.length === 0 ||
    manifest.parts.length > MAX_PARTS
  ) {
    throw new Error("パーツ数が不正です");
  }

  const isSheet =
    manifest.format === "inochi-sheet-parts";

  const isNormal =
    manifest.format === "inochi-parts-png";

  if (!isSheet && !isNormal) {
    throw new Error("対応していないパーツZIPです");
  }

  const processedWidth = readNumber(
    manifest.source?.processedWidth ||
    manifest.source?.width
  );

  const processedHeight = readNumber(
    manifest.source?.processedHeight ||
    manifest.source?.height
  );

  if (
    isSheet &&
    (
      processedWidth <= 0 ||
      processedHeight <= 0
    )
  ) {
    throw new Error("シート画像のサイズ情報が不正です");
  }

  const scale = isSheet
    ? Math.min(1, 1200 / processedWidth)
    : 1;

  const prepared = [];

  try {
    for (const meta of manifest.parts) {
      if (
        !meta ||
        typeof meta.file !== "string" ||
        !meta.file.endsWith(".png") ||
        meta.file.includes("/") ||
        meta.file.includes("\\") ||
        meta.file.includes("..")
      ) {
        throw new Error("パーツのファイル名が不正です");
      }

      const png = files.get(meta.file);

      if (!png) {
        throw new Error(
          `${meta.file} がZIP内に見つかりません`
        );
      }

      const canvas = await loadPng(png);

      let x;
      let y;
      let width;
      let height;

      if (isSheet) {
        x = Number.isFinite(meta.x)
          ? meta.x
          : readNumber(meta.xRatio) * processedWidth;

        y = Number.isFinite(meta.y)
          ? meta.y
          : readNumber(meta.yRatio) * processedHeight;

        width = canvas.width;
        height = canvas.height;
      } else {
        const frame = meta.exportFrame;

        if (!frame) {
          canvas.width = 1;
          canvas.height = 1;

          throw new Error(
            `${meta.file} の配置情報がありません`
          );
        }

        x = readNumber(frame.projectX);
        y = readNumber(frame.projectY);

        width = canvas.width;
        height = canvas.height;
      }

      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
      ) {
        canvas.width = 1;
        canvas.height = 1;

        throw new Error("パーツの配置情報が不正です");
      }

      prepared.push({
        name: String(meta.name || "sheet part"),
        category:
          meta.category ||
          CATEGORY_OF[String(meta.name || "")] ||
          "未分類",
        canvas,
        x: x * scale,
        y: y * scale,
        width: width * scale,
        height: height * scale,
        order: readNumber(meta.order, prepared.length)
      });
    }

    if (!prepared.length) {
      throw new Error("読み込めるPNGパーツがありません");
    }

    prepared.sort((a, b) => a.order - b.order);

    // 全画像の読み込みが完了してから追加
    for (const item of prepared) {
      const created = createPart(state, {
        name: item.name,
        image: item.canvas,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height
      });

      created.category = item.category;
    }

    state.refreshPartList?.();
    state.requestRender?.();
    state.syncCanvasEmpty?.();

    return prepared.length;
  } catch (error) {
    releaseCanvases(prepared);
    throw error;
  }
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
  button.textContent = "📦 パーツZIPを読み込む";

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

      alert(
        error.message ||
        "ZIPの読み込みに失敗しました"
      );
    } finally {
      button.disabled = false;
      button.textContent = "📦 パーツZIPを読み込む";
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
