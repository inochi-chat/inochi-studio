
import {
  renderPartForExport
} from "./export-renderer.js?v=10100";

// =========================
// 共通
// =========================

function toast(message) {
  let el = document.getElementById("featureToast");

  if (!el) {
    el = document.createElement("div");
    el.id = "featureToast";
    el.className = "feature-toast";
    document.body.appendChild(el);
  }

  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);

  el._timer = setTimeout(
    () => el.classList.remove("show"),
    3500
  );
}

export function sanitizeFileName(name) {
  const cleaned = String(name || "part")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|#%&{}$!'@+=`~]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 60);

  return cleaned || "part";
}

export function partFileNames(parts, numbered = true) {
  const used = new Set();
  return parts.map((part, index) => {
    let base = sanitizeFileName(part.name);
    if (numbered) base = `${String(index + 1).padStart(2, "0")}_${base}`;
    let candidate = base, i = 2;
    while (used.has(candidate)) candidate = `${base}-${i++}`;
    used.add(candidate);
    return `${candidate}.png`;
  });
}

// =========================
// ZIP作成
// =========================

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

export function crc32(bytes) {
  let crc = 0xffffffff;

  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRaw(bytes) {
  if (typeof DeflateStream === "undefined") return null;

  try {
    const stream = new Blob([bytes]).stream()
      .pipeThrough(new DeflateStream("deflate-raw"));

    const buffer = await new Response(stream).arrayBuffer();
    const output = new Uint8Array(buffer);

    return output.length < bytes.length ? output : null;
  } catch {
    return null;
  }
}

export async function createZipBytes(entries, options = {}) {
  if (!Array.isArray(entries) || entries.length > 300) {
    throw new Error("ZIPに含めるファイル数が不正です");
  }

  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;

  const now = new Date();

  const dosTime =
    ((now.getHours() & 31) << 11) |
    ((now.getMinutes() & 63) << 5) |
    (Math.floor(now.getSeconds() / 2) & 31);

  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) |
    (((now.getMonth() + 1) & 15) << 5) |
    (now.getDate() & 31);

  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.name !== "string" ||
      !entry.name ||
      entry.name.includes("/") ||
      entry.name.includes("\\") ||
      entry.name.includes("..")
    ) {
      throw new Error("ZIP内のファイル名が不正です");
    }

    const nameBytes = encoder.encode(entry.name);

    if (nameBytes.length > 65535) {
      throw new Error("ファイル名が長すぎます");
    }

    const data = entry.data instanceof Uint8Array
      ? entry.data
      : new Uint8Array(entry.data);

    const crc = crc32(data);

    let stored = data;
    let method = 0;

    if (options.compress !== false && data.length > 64) {
      const compressed = await deflateRaw(data);

      if (compressed) {
        stored = compressed;
        method = 8;
      }
    }

    const local = new DataView(new ArrayBuffer(30));

    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, method, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, stored.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);

    chunks.push(
      new Uint8Array(local.buffer),
      nameBytes,
      stored
    );

    const header = new DataView(new ArrayBuffer(46));

    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(8, 0x0800, true);
    header.setUint16(10, method, true);
    header.setUint16(12, dosTime, true);
    header.setUint16(14, dosDate, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, stored.length, true);
    header.setUint32(24, data.length, true);
    header.setUint16(28, nameBytes.length, true);
    header.setUint16(30, 0, true);
    header.setUint16(32, 0, true);
    header.setUint16(34, 0, true);
    header.setUint16(36, 0, true);
    header.setUint32(38, 0, true);
    header.setUint32(42, offset, true);

    central.push(
      new Uint8Array(header.buffer),
      nameBytes
    );

    offset += 30 + nameBytes.length + stored.length;

    if (
      offset > 0xffffffff ||
      central.length > 600
    ) {
      throw new Error("ZIPのサイズが上限を超えました");
    }
  }

  const centralSize = central.reduce(
    (sum, chunk) => sum + chunk.length,
    0
  );

  const end = new DataView(new ArrayBuffer(22));

  end.setUint32(0, 0x06054b50, true);
  end.setUint16(4, 0, true);
  end.setUint16(6, 0, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  end.setUint16(20, 0, true);

  const all = [
    ...chunks,
    ...central,
    new Uint8Array(end.buffer)
  ];

  const total = all.reduce(
    (sum, chunk) => sum + chunk.length,
    0
  );

  const output = new Uint8Array(total);
  let position = 0;

  for (const chunk of all) {
    output.set(chunk, position);
    position += chunk.length;
  }

  return output;
}

// =========================
// 変形後の範囲計算
// =========================

function getTransformedPartBounds(part, rendered) {
  const width = part.width ||
    part.image?.naturalWidth ||
    part.image?.width ||
    1;

  const height = part.height ||
    part.image?.naturalHeight ||
    part.image?.height ||
    1;

  const minX = rendered.exportOffsetX ?? 0;
  const minY = rendered.exportOffsetY ?? 0;
  const maxX = minX + rendered.width;
  const maxY = minY + rendered.height;

  const centerX = width / 2;
  const centerY = height / 2;

  const angle =
    ((part.rotation ?? 0) + (part.physicsRotation ?? 0)) *
    Math.PI / 180;

  const scaleX = part.scaleX ?? 1;
  const scaleY = part.scaleY ?? 1;

  const corners = [
    [minX, minY],
    [maxX, minY],
    [minX, maxY],
    [maxX, maxY]
  ];

  const points = corners.map(([x, y]) => {
    const dx = (x - centerX) * scaleX;
    const dy = (y - centerY) * scaleY;

    return {
      x: centerX + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: centerY + dx * Math.sin(angle) + dy * Math.cos(angle)
    };
  });

  return {
    minX: Math.min(...points.map(point => point.x)),
    minY: Math.min(...points.map(point => point.y)),
    maxX: Math.max(...points.map(point => point.x)),
    maxY: Math.max(...points.map(point => point.y))
  };
}

function partBounds(state, parts) {
  if (!parts.length) {
    return {
      minX: 0,
      minY: 0,
      width: 1,
      height: 1
    };
  }

  const rectangles = [];

  for (const part of parts) {
    const rendered = renderPartForExport(state, part);

    try {
      const rect = getTransformedPartBounds(part, rendered);

      rectangles.push({
        minX: (part.x ?? 0) + rect.minX,
        minY: (part.y ?? 0) + rect.minY,
        maxX: (part.x ?? 0) + rect.maxX,
        maxY: (part.y ?? 0) + rect.maxY
      });
    } finally {
      if (rendered && rendered !== part.image) {
        rendered.width = 1;
        rendered.height = 1;
      }
    }
  }

  const minX = Math.floor(
    Math.min(...rectangles.map(rect => rect.minX))
  );

  const minY = Math.floor(
    Math.min(...rectangles.map(rect => rect.minY))
  );

  const maxX = Math.ceil(
    Math.max(...rectangles.map(rect => rect.maxX))
  );

  const maxY = Math.ceil(
    Math.max(...rectangles.map(rect => rect.maxY))
  );

  return {
    minX,
    minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY)
  };
}

// =========================
// 編集情報
// =========================

function cloneJSON(value, fallback = null) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return fallback;
  }
}

function getPartDeformer(state, part) {
  return (state.deformers || []).find(item =>
    item.partId === part.id
  ) || null;
}

function getPartMesh(state, part) {
  return (state.meshes || []).find(item =>
    item.partId === part.id
  ) || null;
}

export function buildManifest(
  state,
  parts,
  fileNames,
  mode,
  bounds
) {
  return {
    format: "inochi-parts-png",
    version: 4,
    project: state.project?.name || "inochi-model",
    exportedAt: new Date().toISOString(),
    mode,

    canvas: bounds
      ? {
          width: bounds.width,
          height: bounds.height,
          offsetX: bounds.minX,
          offsetY: bounds.minY
        }
      : null,

    parts: parts.map((part, index) => {
      const mesh = getPartMesh(state, part);
      const deformer = getPartDeformer(state, part);

      const rendered = renderPartForExport(state, part);

      try {
        const rect = getTransformedPartBounds(part, rendered);

        const cropX = Math.floor(rect.minX);
        const cropY = Math.floor(rect.minY);
        const cropWidth = Math.max(
          1,
          Math.ceil(rect.maxX) - cropX
        );
        const cropHeight = Math.max(
          1,
          Math.ceil(rect.maxY) - cropY
        );

        return {
          id: part.id,
          file: fileNames[index],
          name: part.name || "",
          category: part.category || "",
          order: index,

          x: part.x ?? 0,
          y: part.y ?? 0,
          width: part.width ?? part.image?.width ?? 0,
          height: part.height ?? part.image?.height ?? 0,

          exportFrame: mode === "crop"
            ? {
                offsetX: cropX,
                offsetY: cropY,
                width: cropWidth,
                height: cropHeight,
                projectX: (part.x ?? 0) + cropX,
                projectY: (part.y ?? 0) + cropY
              }
            : {
                offsetX: 0,
                offsetY: 0,
                width: bounds?.width ?? 0,
                height: bounds?.height ?? 0,
                projectX: bounds?.minX ?? 0,
                projectY: bounds?.minY ?? 0
              },

          rotation: part.rotation ?? 0,
          physicsRotation: part.physicsRotation ?? 0,
          scaleX: part.scaleX ?? 1,
          scaleY: part.scaleY ?? 1,
          opacity: part.opacity ?? 1,
          visible: part.visible !== false,

          colorAdjustment: {
            brightness: part.brightness ?? 0,
            contrast: part.contrast ?? 0,
            saturation: part.saturation ?? 0,
            hue: part.hue ?? 0
          },

          maskStrokes: cloneJSON(part.maskStrokes, []),
          paintStrokes: cloneJSON(part.paintStrokes, []),

          mesh: mesh ? cloneJSON(mesh) : null,
          deformer: deformer ? cloneJSON(deformer) : null
        };
      } finally {
        if (rendered && rendered !== part.image) {
          rendered.width = 1;
          rendered.height = 1;
        }
      }
    })
  };
}

// =========================
// PNG描画
// =========================

function drawPartCanvas(state, part, mode, bounds) {
  const rendered = renderPartForExport(state, part);

  try {
    const width = part.width ||
      part.image?.naturalWidth ||
      part.image?.width ||
      1;

    const height = part.height ||
      part.image?.naturalHeight ||
      part.image?.height ||
      1;

    const rect = getTransformedPartBounds(part, rendered);

    const canvas = document.createElement("canvas");

    if (mode === "full") {
      canvas.width = bounds.width;
      canvas.height = bounds.height;
    } else {
      canvas.width = Math.max(
        1,
        Math.ceil(rect.maxX) - Math.floor(rect.minX)
      );

      canvas.height = Math.max(
        1,
        Math.ceil(rect.maxY) - Math.floor(rect.minY)
      );
    }

    const context = canvas.getContext("2d");

    if (!context) {
      canvas.width = 1;
      canvas.height = 1;
      throw new Error("PNGキャンバスを作成できません");
    }

    const centerX = mode === "full"
      ? (part.x ?? 0) + width / 2 - bounds.minX
      : width / 2 - rect.minX;

    const centerY = mode === "full"
      ? (part.y ?? 0) + height / 2 - bounds.minY
      : height / 2 - rect.minY;

    try {
      context.save();

      context.globalAlpha = Math.max(
        0,
        Math.min(1, part.opacity ?? 1)
      );

      context.translate(centerX, centerY);

      context.rotate(
        ((part.rotation ?? 0) + (part.physicsRotation ?? 0)) *
        Math.PI / 180
      );

      context.scale(
        part.scaleX ?? 1,
        part.scaleY ?? 1
      );

      context.drawImage(
        rendered,
        (rendered.exportOffsetX ?? 0) - width / 2,
        (rendered.exportOffsetY ?? 0) - height / 2,
        rendered.width,
        rendered.height
      );
    } catch (error) {
      canvas.width = 1;
      canvas.height = 1;
      throw error;
    } finally {
      context.restore();
    }

    return canvas;
  } finally {
    if (rendered && rendered !== part.image) {
      rendered.width = 1;
      rendered.height = 1;
    }
  }
}

function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async blob => {
      if (!blob) {
        reject(new Error("PNGを作れませんでした"));
        return;
      }

      try {
        resolve(
          new Uint8Array(await blob.arrayBuffer())
        );
      } catch (error) {
        reject(error);
      }
    }, "image/png");
  });
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes}B`;

  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)}KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

// =========================
// 書き出しパネル
// =========================

function openPartExport(state) {
  document.querySelector(".part-export-modal")?.remove();

  const allParts = (state.parts || []).filter(
    part => part.image
  );

  if (!allParts.length) {
    toast("パーツがありません。先に画像かPSDを読み込んでね");
    return;
  }

  const modal = document.createElement("div");

  modal.className = "feature-modal part-export-modal";

  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🗂️ パーツ別PNGを書き出し</h2>

      <p class="pe-note">
        メッシュ・ワープ変形、マスク、色調補正、
        ブラシ塗りを反映して透明PNGに書き出します。
      </p>

      <div class="pe-options">
        <label>
          サイズ方式
          <select class="pe-mode">
            <option value="full">
              キャンバス全体サイズ（重ねると位置が合う）
            </option>
            <option value="crop">
              変形後の範囲で切り抜き
            </option>
          </select>
        </label>

        <label class="pe-check">
          <input type="checkbox" class="pe-hidden" checked>
          非表示パーツも含める
        </label>

        <label class="pe-check">
          <input type="checkbox" class="pe-numbered" checked>
          ファイル名に番号を付ける
        </label>
      </div>

      <div class="pe-list"></div>

      <div class="pe-actions">
        <button type="button" class="pe-zip">
          🗂️ ZIPで書き出し
        </button>

        <button type="button" class="pe-share">
          📤 共有シートで送る
        </button>

        <button type="button" class="pe-each">
          1枚ずつ書き出し
        </button>

        <button type="button" class="feature-close">
          閉じる
        </button>
      </div>

      <p class="pe-status"></p>
    </div>
  `;

  document.body.appendChild(modal);

  const q = selector => modal.querySelector(selector);
  const list = q(".pe-list");
  const status = q(".pe-status");

  const renderList = () => {
    const includeHidden = q(".pe-hidden").checked;

    list.innerHTML = "";

    allParts.forEach((part, index) => {
      const row = document.createElement("label");
      row.className = "pe-row";

      const hidden = part.visible === false;

      row.innerHTML = `
        <input type="checkbox" data-index="${index}"
          ${hidden && !includeHidden ? "" : "checked"}>

        <span class="pe-name"></span>

        <span class="pe-meta">
          ${Math.round(part.width ?? part.image.width ?? 0)}×${Math.round(part.height ?? part.image.height ?? 0)}
          ${hidden ? "・非表示" : ""}
        </span>
      `;

      row.querySelector(".pe-name").textContent =
        part.name || `パーツ${index + 1}`;

      list.appendChild(row);
    });
  };

  renderList();

  q(".pe-hidden").addEventListener("change", renderList);

  q(".feature-close").addEventListener("click", () => {
    modal.remove();
  });

  const selectedParts = () =>
    [...list.querySelectorAll("input:checked")]
      .map(input => allParts[Number(input.dataset.index)]);

  const buildEntries = async () => {
    const parts = selectedParts();

    if (!parts.length) {
      throw new Error("パーツを選んでね");
    }

    const mode = q(".pe-mode").value;
    const numbered = q(".pe-numbered").checked;

    const bounds = mode === "full"
      ? partBounds(state, parts)
      : null;

    const fileNames = partFileNames(parts, numbered);
    const entries = [];

    try {
      for (let i = 0; i < parts.length; i++) {
        status.textContent =
          `PNG作成中… ${i + 1}/${parts.length}`;

        const canvas = drawPartCanvas(
          state,
          parts[i],
          mode,
          bounds
        );

        try {
          entries.push({
            name: fileNames[i],
            data: await canvasToPngBytes(canvas)
          });
        } finally {
          canvas.width = 1;
          canvas.height = 1;
        }

        await new Promise(resolve =>
          setTimeout(resolve, 0)
        );
      }

      const manifest = buildManifest(
        state,
        parts,
        fileNames,
        mode,
        bounds
      );

      entries.push({
        name: "parts.json",
        data: new TextEncoder().encode(
          JSON.stringify(manifest, null, 2)
        )
      });

      return { parts, entries };
    } catch (error) {
      entries.length = 0;
      throw error;
    }
  };

  const zipFileName = () =>
    `${sanitizeFileName(state.project?.name || "inochi-model")}-parts.zip`;

  const makeZip = async () => {
    const { parts, entries } = await buildEntries();

    status.textContent = "ZIPにまとめています…";

    const bytes = await createZipBytes(entries);

    return {
      parts,
      blob: new Blob(
        [bytes],
        { type: "application/zip" }
      )
    };
  };

  const busy = async (button, work) => {
    button.disabled = true;

    try {
      await work();
    } catch (error) {
      console.error("Part export error:", error);
      status.textContent = "";
      toast(error.message || "書き出しに失敗しました");
    } finally {
      button.disabled = false;
    }
  };

  q(".pe-zip").addEventListener("click", event =>
    busy(event.currentTarget, async () => {
      const { parts, blob } = await makeZip();

      downloadBlob(blob, zipFileName());

      status.textContent =
        `${parts.length}パーツを書き出しました（${formatSize(blob.size)}）`;

      toast("ZIPを書き出しました。ファイルアプリで展開してね");
    })
  );

  q(".pe-share").addEventListener("click", event =>
    busy(event.currentTarget, async () => {
      const { parts, blob } = await makeZip();

      const file = new File(
        [blob],
        zipFileName(),
        { type: "application/zip" }
      );

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: zipFileName()
        });

        status.textContent =
          `${parts.length}パーツのZIPを共有しました（${formatSize(blob.size)}）`;
      } else {
        downloadBlob(blob, zipFileName());

        status.textContent =
          "共有シートが使えないのでZIPをダウンロードしました";
      }
    })
  );

  q(".pe-each").addEventListener("click", event =>
    busy(event.currentTarget, async () => {
      const { parts, entries } = await buildEntries();

      const pngs = entries.filter(
        entry => entry.name.endsWith(".png")
      );

      for (let i = 0; i < pngs.length; i++) {
        status.textContent =
          `書き出し中… ${i + 1}/${pngs.length}`;

        downloadBlob(
          new Blob(
            [pngs[i].data],
            { type: "image/png" }
          ),
          pngs[i].name
        );

        await new Promise(resolve =>
          setTimeout(resolve, 450)
        );
      }

      status.textContent =
        `${parts.length}枚のPNGを書き出しました`;

      toast("PNGを書き出しました");
    })
  );
}

// =========================
// ボタン追加
// =========================

export function initializePartExport(state) {
  let tries = 0;

  const addButton = () => {
    if (document.getElementById("partExportButton")) {
      return;
    }

    const grid = document.querySelector(
      "#featurePack .feature-grid"
    );

    if (!grid) {
      if (++tries < 40) {
        setTimeout(addButton, 300);
      }
      return;
    }

    const button = document.createElement("button");

    button.type = "button";
    button.id = "partExportButton";
    button.textContent = "🗂️ パーツ別PNGを書き出し";

    button.addEventListener("click", () => {
      openPartExport(state);
    });

    grid.appendChild(button);
  };

  addButton();
}
