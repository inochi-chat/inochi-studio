
// =========================
// パーツ別PNG一括書き出し
// ブラシの塗りも含めてPNGに書き出す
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
  el._timer = setTimeout(() => el.classList.remove("show"), 3500);
}

// ---------- ファイル名 ----------
export function sanitizeFileName(name) {
  const cleaned = String(name || "part")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|#%&{}$!'@+=`~]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  return cleaned || "part";
}

export function partFileNames(parts, numbered = true) {
  const used = new Map();

  return parts.map((part, index) => {
    let base = sanitizeFileName(part.name);

    if (numbered) {
      base = `${String(index + 1).padStart(2, "0")}_${base}`;
    }

    const count = (used.get(base) || 0) + 1;
    used.set(base, count);

    if (count > 1) base = `${base}-${count}`;

    return `${base}.png`;
  });
}

// ---------- ZIP作成 ----------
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
    const out = new Uint8Array(buffer);

    return out.length < bytes.length ? out : null;
  } catch {
    return null;
  }
}

export async function createZipBytes(entries, options = {}) {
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
    const nameBytes = encoder.encode(entry.name);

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
    header.setUint32(42, offset, true);

    central.push(
      new Uint8Array(header.buffer),
      nameBytes
    );

    offset += 30 + nameBytes.length + stored.length;
  }

  const centralSize = central.reduce(
    (sum, c) => sum + c.length,
    0
  );

  const end = new DataView(new ArrayBuffer(22));

  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [
    ...chunks,
    ...central,
    new Uint8Array(end.buffer)
  ];

  const total = all.reduce(
    (sum, c) => sum + c.length,
    0
  );

  const out = new Uint8Array(total);
  let pos = 0;

  for (const chunk of all) {
    out.set(chunk, pos);
    pos += chunk.length;
  }

  return out;
}

// ---------- パーツ情報 ----------
export function buildManifest(state, parts, fileNames, mode, bounds) {
  return {
    format: "inochi-parts-png",
    version: 1,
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

    parts: parts.map((part, index) => ({
      file: fileNames[index],
      name: part.name || "",
      category: part.category || "",
      order: index,
      x: part.x ?? 0,
      y: part.y ?? 0,
      width: part.width ?? 0,
      height: part.height ?? 0,
      rotation: part.rotation || 0,
      scaleX: part.scaleX ?? 1,
      scaleY: part.scaleY ?? 1,
      opacity: part.opacity ?? 1,
      visible: part.visible !== false
    }))
  };
}

function partBounds(parts) {
  const minX = Math.min(...parts.map(p => p.x ?? 0));
  const minY = Math.min(...parts.map(p => p.y ?? 0));

  const maxX = Math.max(
    ...parts.map(p => (p.x ?? 0) + (p.width ?? 0))
  );

  const maxY = Math.max(
    ...parts.map(p => (p.y ?? 0) + (p.height ?? 0))
  );

  return {
    minX,
    minY,
    width: Math.max(1, Math.round(maxX - minX)),
    height: Math.max(1, Math.round(maxY - minY))
  };
}

// ---------- 画像とブラシ塗りを合成 ----------

function drawExportTaperedStroke(context, stroke) {
  const points = stroke.points || [];
  if (!points.length) return;

  const size = Math.max(1, stroke.size || 1);
  const taper = Math.max(0, Math.min(1, stroke.taper ?? 0));

  context.strokeStyle = stroke.color || "#ff6699";
  context.fillStyle = stroke.color || "#ff6699";
  context.lineCap = "round";
  context.lineJoin = "round";

  if (points.length === 1) {
    context.beginPath();
    context.arc(
      points[0].x,
      points[0].y,
      size / 2,
      0,
      Math.PI * 2
    );
    context.fill();
    return;
  }

  const lengths = [];
  let totalLength = 0;

  for (let i = 1; i < points.length; i++) {
    const distance = Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    );

    lengths.push(distance);
    totalLength += distance;
  }

  if (totalLength < 0.001 || taper <= 0) {
    context.lineWidth = size;
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);

    for (let i = 1; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];

      context.quadraticCurveTo(
        current.x,
        current.y,
        (current.x + next.x) / 2,
        (current.y + next.y) / 2
      );
    }

    const last = points[points.length - 1];
    context.lineTo(last.x, last.y);
    context.stroke();
    return;
  }

  const taperLength = totalLength * taper * 0.35;
  let traveled = 0;

  for (let i = 0; i < lengths.length; i++) {
    const start = points[i];
    const end = points[i + 1];
    const distance = lengths[i];

    if (distance < 0.001) continue;

    const middle = traveled + distance / 2;

    const startFactor = taperLength > 0
      ? Math.min(1, middle / taperLength)
      : 1;

    const endFactor = taperLength > 0
      ? Math.min(1, (totalLength - middle) / taperLength)
      : 1;

    const factor = Math.max(
      0.08,
      Math.min(startFactor, endFactor)
    );

    context.lineWidth = size * factor;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();

    traveled += distance;
  }
}


function drawExportFillPaint(context, stroke) {
  const width = Math.max(1, stroke.width || 1);
  const runs = stroke.runs || [];

  context.fillStyle = stroke.color || "#ff6699";

  for (let i = 0; i < runs.length; i += 2) {
    let index = runs[i];
    let remaining = runs[i + 1];

    while (remaining > 0) {
      const y = Math.floor(index / width);
      const x = index % width;
      const length = Math.min(remaining, width - x);

      context.fillRect(x, y, length, 1);

      index += length;
      remaining -= length;
    }
  }
}

function drawPartCanvas(part, mode, bounds) {
  const width = Math.max(1, Math.round(part.width ?? 0));
  const height = Math.max(1, Math.round(part.height ?? 0));

  const combined = document.createElement("canvas");
  combined.width = width;
  combined.height = height;

  const combinedCtx = combined.getContext("2d");

  if (!combinedCtx) {
    throw new Error("画像を書き出せません");
  }

  combinedCtx.drawImage(part.image, 0, 0, width, height);

  const paintLayer = document.createElement("canvas");
  paintLayer.width = width;
  paintLayer.height = height;

  const paintCtx = paintLayer.getContext("2d");

  if (!paintCtx) {
    throw new Error("塗りレイヤーを作成できません");
  }

  for (const stroke of part.paintStrokes || []) {
    paintCtx.save();

    paintCtx.globalAlpha = Math.max(
      0,
      Math.min(1, stroke.opacity ?? 1)
    );

    paintCtx.globalCompositeOperation =
      stroke.eraser ? "destination-out" : "source-over";

    if (stroke.type === "fill") {
      drawExportFillPaint(paintCtx, stroke);
    } else {
      drawExportTaperedStroke(paintCtx, stroke);
    }

    paintCtx.restore();
  }

  paintCtx.save();
  paintCtx.globalCompositeOperation = "destination-in";
  paintCtx.drawImage(part.image, 0, 0, width, height);
  paintCtx.restore();

  combinedCtx.drawImage(paintLayer, 0, 0);

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("PNGキャンバスを作成できません");
  }

  if (mode === "full") {
    canvas.width = bounds.width;
    canvas.height = bounds.height;

    ctx.globalAlpha = Math.min(1, part.opacity ?? 1);

    ctx.translate(
      (part.x ?? 0) - bounds.minX + width / 2,
      (part.y ?? 0) - bounds.minY + height / 2
    );

    ctx.rotate((part.rotation || 0) * Math.PI / 180);

    ctx.scale(
      part.scaleX ?? 1,
      part.scaleY ?? 1
    );

    ctx.drawImage(
      combined,
      -width / 2,
      -height / 2,
      width,
      height
    );
  } else {
    canvas.width = width;
    canvas.height = height;

    ctx.globalAlpha = Math.min(1, part.opacity ?? 1);
    ctx.translate(width / 2, height / 2);
    ctx.rotate((part.rotation || 0) * Math.PI / 180);

    ctx.scale(
      (part.scaleX ?? 1) < 0 ? -1 : 1,
      (part.scaleY ?? 1) < 0 ? -1 : 1
    );

    ctx.drawImage(
      combined,
      -width / 2,
      -height / 2,
      width,
      height
    );
  }

  return canvas;
}



function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async blob => {
      if (!blob) {
        reject(new Error("PNGを作れませんでした"));
        return;
      }

      resolve(
        new Uint8Array(await blob.arrayBuffer())
      );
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

// ---------- 書き出しパネル ----------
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
        選んだパーツを透明PNGにして、ZIPにまとめて出します。
        ブラシで塗った色も含まれます。
      </p>

      <div class="pe-options">
        <label>
          サイズ方式
          <select class="pe-mode">
            <option value="full">
              キャンバス全体サイズ（重ねると位置が合う）
            </option>
            <option value="crop">
              パーツの大きさで切り抜き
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
          ${Math.round(part.width ?? 0)}×${Math.round(part.height ?? 0)}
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

    const bounds = partBounds(allParts);
    const fileNames = partFileNames(parts, numbered);

    const entries = [];

    for (let i = 0; i < parts.length; i++) {
      status.textContent =
        `PNG作成中… ${i + 1}/${parts.length}`;

      const canvas = drawPartCanvas(
        parts[i],
        mode,
        bounds
      );

      entries.push({
        name: fileNames[i],
        data: await canvasToPngBytes(canvas)
      });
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
      status.textContent = "";
      toast(error.message || "書き出しに失敗しました");
    } finally {
      button.disabled = false;
    }
  };

  // ZIP書き出し
  q(".pe-zip").addEventListener("click", event =>
    busy(event.currentTarget, async () => {
      const { parts, blob } = await makeZip();

      downloadBlob(blob, zipFileName());

      status.textContent =
        `${parts.length}パーツをZIPで書き出しました（${formatSize(blob.size)}）`;

      toast("ZIPを書き出しました。ファイルアプリで展開してね");
    })
  );

  // 共有シート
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

  // 1枚ずつ書き出し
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

// ---------- ボタン追加 ----------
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
