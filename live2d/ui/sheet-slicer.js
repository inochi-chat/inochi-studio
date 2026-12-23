
// =========================
// パーツシート切り出し 2.0
// 白背景除去・パーツ検出・自動命名・PNG ZIP出力
// =========================

import { createPart } from "../parts/part-manager.js";

import { NAME_OPTIONS, CATEGORY_OF, detectSheetParts, assignNames }
  from "./sheet-slicer-core.js?v=3300";

export { detectSheetParts, assignNames };


function toast(message) {
  let el = document.getElementById("sheetSlicerToast");

  if (!el) {
    el = document.createElement("div");
    el.id = "sheetSlicerToast";
    el.className = "sheet-slicer-toast";
    document.body.appendChild(el);
  }

  el.textContent = message;
  el.classList.add("show");

  clearTimeout(el._timer);
  el._timer = setTimeout(
    () => el.classList.remove("show"),
    3000
  );
}

// ---------- PNG切り出し ----------
function cutPartCanvas(source, detected, part) {
  const w = part.x1 - part.x0 + 1;
  const h = part.y1 - part.y0 + 1;

  const src = source.getContext("2d", {
    willReadFrequently: true
  }).getImageData(part.x0, part.y0, w, h);

  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;

  const ctx = out.getContext("2d");
  const img = ctx.createImageData(w, h);
  const sw = source.width;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (part.y0 + y) * sw + part.x0 + x;
      const di = (y * w + x) * 4;

      if (detected.label[si] !== part.id) continue;

      img.data[di] = src.data[di];
      img.data[di + 1] = src.data[di + 1];
      img.data[di + 2] = src.data[di + 2];

      // 検出されたパーツ内部の白色も保持する
      img.data[di + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return out;
}

// ---------- モーダル ----------
function openSlicerModal(state) {
  const modal = document.createElement("div");
  modal.className = "sheet-slicer-modal";

  modal.innerHTML = `
    <div class="sheet-slicer-card">
      <h2>🧩 パーツシートを切り出す</h2>

      <p class="sheet-slicer-note">
        パーツが並んだシート画像を選ぶと、
        背景を除去して1個ずつ切り分けます。
        名前を確認して追加できます。
      </p>

      <label class="sheet-slicer-file">
        📷 シート画像を選ぶ
        <input type="file" accept="image/*" hidden>
      </label>

      <div class="sheet-slicer-sliders" hidden>
        <label>
          最小サイズ
          <input type="range" data-opt="minArea"
            min="30" max="1200" step="10" value="150">
          <span>150</span>
        </label>

        <label>
          くっつき許容
          <input type="range" data-opt="merge"
            min="0" max="8" value="2">
          <span>2</span>
        </label>

        <label>
          白の強さ
          <input type="range" data-opt="white"
            min="200" max="252" value="232">
          <span>232</span>
        </label>

        <label>
          橋を切る強さ
          <input type="range" data-opt="bridge"
            min="0" max="4" value="2">
          <span>2</span>
        </label>

        <label class="sheet-slicer-check">
          <input type="checkbox" class="sheet-slicer-adaptive" checked>
          背景の白さを自動調整
        </label>

        <div class="sheet-slicer-bulk">
          <button type="button" data-bulk="all">全部選ぶ</button>
          <button type="button" data-bulk="none">全部外す</button>
          <button type="button" data-bulk="invert">反転</button>
          <button type="button" data-bulk="big">大きいものだけ</button>
          <button type="button" data-bulk="rename">名前の頭に付ける</button>
          <button type="button" data-bulk="delete">選んだものを一覧から消す</button>
        </div>

        <div class="sheet-slicer-bulk">
          <label>
            並び順
            <select class="sheet-slicer-sort">
              <option value="pos">位置順</option>
              <option value="size">大きい順</option>
              <option value="name">名前順</option>
            </select>
          </label>

          <label>
            配置
            <select class="sheet-slicer-arrange">
              <option value="sheet">シートの位置のまま</option>
              <option value="grid">格子に並べる</option>
            </select>
          </label>
        </div>
      </div>

      <p class="sheet-slicer-status"></p>
      <div class="sheet-slicer-grid"></div>

      <div class="sheet-slicer-actions">
        <button type="button" class="sheet-slicer-add" disabled>
          選んだパーツを追加
        </button>
        <button type="button" class="sheet-slicer-add-all" disabled>
          全部追加
        </button>
        <button type="button" class="sheet-slicer-zip" disabled>
          PNG ZIPで書き出し
        </button>
        <button type="button" class="sheet-slicer-close">
          閉じる
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const fileInput = modal.querySelector('input[type="file"]');
  const sliders = modal.querySelector(".sheet-slicer-sliders");
  const status = modal.querySelector(".sheet-slicer-status");
  const grid = modal.querySelector(".sheet-slicer-grid");
  const addBtn = modal.querySelector(".sheet-slicer-add");
  const addAllBtn = modal.querySelector(".sheet-slicer-add-all");
  const zipBtn = modal.querySelector(".sheet-slicer-zip");

  let source = null;
  let originalWidth = 0;
  let originalHeight = 0;
  let detected = null;
  let entries = [];

  const options = () => {
    const o = {};

    modal.querySelectorAll("[data-opt]").forEach(input => {
      o[input.dataset.opt] = Number(input.value);
    });

    o.adaptive =
      modal.querySelector(".sheet-slicer-adaptive")?.checked;

    return o;
  };

  function render() {
    if (!source) return;

    status.textContent = "切り分けています…";

    requestAnimationFrame(() => setTimeout(() => {
      try {
        const ctx = source.getContext("2d", {
          willReadFrequently: true
        });

        const imageData = ctx.getImageData(
          0, 0, source.width, source.height
        );

        detected = detectSheetParts(imageData, options());

        const assigned = assignNames(
          detected.parts,
          source.width,
          source.height
        );

        entries = [];
        grid.innerHTML = "";

        for (const part of detected.parts) {
          const canvas = cutPartCanvas(source, detected, part);

          const cell = document.createElement("div");
          cell.className = "sheet-slicer-cell";

          const thumb = document.createElement("div");
          thumb.className = "sheet-slicer-thumb";

          const img = document.createElement("img");
          img.src = canvas.toDataURL("image/png");
          img.alt = "";

          thumb.appendChild(img);

          const row = document.createElement("label");
          row.className = "sheet-slicer-row";

          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.checked = part.area >= 300;

          const size = document.createElement("span");
          size.textContent =
            `${part.x1 - part.x0 + 1}×${part.y1 - part.y0 + 1}`;

          row.append(checkbox, size);

          const select = document.createElement("select");

          for (const [name] of NAME_OPTIONS) {
            const opt = document.createElement("option");
            opt.value = name;
            opt.textContent = name;
            select.appendChild(opt);
          }

          select.value = assigned.get(part.id) || "その他";

          cell.append(thumb, row, select);
          grid.appendChild(cell);

          entries.push({
            part,
            canvas,
            checkbox,
            select,
            cell
          });
        }

        status.textContent =
          `${detected.parts.length}個のパーツが見つかりました。名前とチェックを確認してね。`;

        addBtn.disabled =
          addAllBtn.disabled =
          zipBtn.disabled =
            entries.length === 0;

      } catch (error) {
        console.error(error);
        status.textContent = "切り分けに失敗しました。画像サイズを確認してね。";
        toast("パーツの検出に失敗しました");
      }
    }, 30));
  }

  // ---------- 画像読み込み ----------
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);

      originalWidth = image.naturalWidth;
      originalHeight = image.naturalHeight;

      const scale = Math.min(
        1,
        1600 / Math.max(originalWidth, originalHeight)
      );

      source = document.createElement("canvas");
      source.width = Math.max(1, Math.round(originalWidth * scale));
      source.height = Math.max(1, Math.round(originalHeight * scale));

      source.getContext("2d").drawImage(
        image,
        0,
        0,
        source.width,
        source.height
      );

      sliders.hidden = false;
      render();
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      toast("画像を読み込めませんでした");
    };

    image.src = url;
  });

  let debounce = null;

  sliders.addEventListener("input", event => {
    const input = event.target.closest("[data-opt]");
    if (!input) return;

    input.nextElementSibling.textContent = input.value;

    clearTimeout(debounce);
    debounce = setTimeout(render, 350);
  });

  modal.querySelector(".sheet-slicer-adaptive")
    .addEventListener("change", render);

  // ---------- 並び替え ----------
  const sortSelect = modal.querySelector(".sheet-slicer-sort");

  sortSelect.addEventListener("change", () => {
    const mode = sortSelect.value;

    const sorted = [...entries].sort((a, b) => {
      if (mode === "size") {
        return b.part.area - a.part.area;
      }

      if (mode === "name") {
        return a.select.value.localeCompare(b.select.value);
      }

      return a.part.y0 - b.part.y0 ||
        a.part.x0 - b.part.x0;
    });

    for (const e of sorted) {
      grid.appendChild(e.cell);
    }
  });

  // ---------- 一括操作 ----------
  sliders.addEventListener("click", event => {
    const action =
      event.target.closest("[data-bulk]")?.dataset.bulk;

    if (!action) return;

    if (action === "all") {
      entries.forEach(e => e.checkbox.checked = true);
    }

    if (action === "none") {
      entries.forEach(e => e.checkbox.checked = false);
    }

    if (action === "invert") {
      entries.forEach(
        e => e.checkbox.checked = !e.checkbox.checked
      );
    }

    if (action === "big") {
      entries.forEach(
        e => e.checkbox.checked = e.part.area >= 1500
      );
    }

    if (action === "rename") {
      const prefix = prompt(
        "名前の頭に付ける文字（例: hanabi-）",
        ""
      );

      if (!prefix) return;

      for (const e of entries.filter(x => x.checkbox.checked)) {
        const opt = document.createElement("option");
        opt.value = prefix + e.select.value;
        opt.textContent = opt.value;

        e.select.appendChild(opt);
        e.select.value = opt.value;
      }

      toast("名前を変更しました");
    }

    if (action === "delete") {
      const before = entries.length;

      entries = entries.filter(e => {
        if (e.checkbox.checked) {
          e.cell.remove();
          return false;
        }

        return true;
      });

      toast(`${before - entries.length}個を一覧から消しました`);

      addBtn.disabled =
        addAllBtn.disabled =
        zipBtn.disabled =
          entries.length === 0;
    }
  });

  // ---------- ZIP書き出し ----------
  async function exportZip() {
    const list = entries.filter(e => e.checkbox.checked);

    if (!list.length) {
      toast("書き出すパーツを選んでね");
      return;
    }

    const enc = new TextEncoder();
    const files = [];
    const used = new Map();

    const scaleX = originalWidth / source.width;
    const scaleY = originalHeight / source.height;

    list.forEach((e, i) => {
      let name = e.select.value.replace(/[\\/:*?"<>|]/g, "_");

      const seen = used.get(name) || 0;
      used.set(name, seen + 1);

      if (seen) {
        name = `${name}-${seen + 1}`;
      }

      const x = e.part.x0;
      const y = e.part.y0;
      const width = e.canvas.width;
      const height = e.canvas.height;

      files.push({
        name: `${String(i + 1).padStart(2, "0")}_${name}.png`,
        canvas: e.canvas,
        meta: {
          name: e.select.value,

          // 切り出し画像上の位置
          x,
          y,
          width,
          height,

          // 元画像のサイズ
          sourceWidth: originalWidth,
          sourceHeight: originalHeight,

          // 元画像に対する相対位置・サイズ
          xRatio: x / source.width,
          yRatio: y / source.height,
          widthRatio: width / source.width,
          heightRatio: height / source.height,

          // 元画像ピクセル換算
          originalX: x * scaleX,
          originalY: y * scaleY,
          originalPartWidth: width * scaleX,
          originalPartHeight: height * scaleY
        }
      });
    });

    const blobs = [];

    for (const f of files) {
      const blob = await new Promise(resolve =>
        f.canvas.toBlob(resolve, "image/png")
      );

      if (!blob) {
        throw new Error("PNGの作成に失敗しました");
      }

      blobs.push({
        name: f.name,
        data: new Uint8Array(await blob.arrayBuffer())
      });
    }

    blobs.push({
      name: "parts.json",
      data: enc.encode(JSON.stringify({
        format: "inochi-sheet-parts",
        version: 2,
        source: {
          width: originalWidth,
          height: originalHeight,
          processedWidth: source.width,
          processedHeight: source.height
        },
        parts: files.map(f => ({
          file: f.name,
          ...f.meta
        }))
      }, null, 2))
    });

    // CRC32
    const crcTable = [];

    for (let n = 0; n < 256; n++) {
      let c = n;

      for (let k = 0; k < 8; k++) {
        c = c & 1
          ? 0xEDB88320 ^ (c >>> 1)
          : c >>> 1;
      }

      crcTable[n] = c >>> 0;
    }

    const crc32 = bytes => {
      let c = 0xFFFFFFFF;

      for (const byte of bytes) {
        c = crcTable[(c ^ byte) & 0xFF] ^ (c >>> 8);
      }

      return (c ^ 0xFFFFFFFF) >>> 0;
    };

    const chunks = [];
    const central = [];
    let offset = 0;

    for (const f of blobs) {
      const nameBytes = enc.encode(f.name);
      const crc = crc32(f.data);

      const head = new DataView(new ArrayBuffer(30));

      head.setUint32(0, 0x04034b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true);
      head.setUint32(14, crc, true);
      head.setUint32(18, f.data.length, true);
      head.setUint32(22, f.data.length, true);
      head.setUint16(26, nameBytes.length, true);

      chunks.push(
        new Uint8Array(head.buffer),
        nameBytes,
        f.data
      );

      const cen = new DataView(new ArrayBuffer(46));

      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, f.data.length, true);
      cen.setUint32(24, f.data.length, true);
      cen.setUint16(28, nameBytes.length, true);
      cen.setUint32(42, offset, true);

      central.push(
        new Uint8Array(cen.buffer),
        nameBytes
      );

      offset += 30 + nameBytes.length + f.data.length;
    }

    const centralSize = central.reduce(
      (sum, chunk) => sum + chunk.length,
      0
    );

    const end = new DataView(new ArrayBuffer(22));

    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, blobs.length, true);
    end.setUint16(10, blobs.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);

    const zip = new Blob([
      ...chunks,
      ...central,
      new Uint8Array(end.buffer)
    ], {
      type: "application/zip"
    });

    const a = document.createElement("a");
    const zipUrl = URL.createObjectURL(zip);

    a.href = zipUrl;
    a.download = "sheet-parts.zip";
    a.click();

    setTimeout(() => URL.revokeObjectURL(zipUrl), 4000);

    toast(`${list.length}個をZIPで書き出しました`);
  }

  zipBtn.addEventListener("click", () => {
    exportZip().catch(error => {
      console.error(error);
      toast("ZIPの書き出しに失敗しました");
    });
  });

  // ---------- スタジオへ追加 ----------
  function addEntries(list) {
    if (!list.length) {
      toast("追加するパーツを選んでね");
      return;
    }

    if (!source) {
      toast("先にシート画像を選んでね");
      return;
    }

    const scale = Math.min(1, 1200 / source.width);
    const arrange =
      modal.querySelector(".sheet-slicer-arrange")?.value;

    let gx = 20;
    let gy = 20;
    let rowH = 0;

    const used = new Map();

    for (const entry of list) {
      let name = entry.select.value;

      if (name === "その他") {
        name = "sheet part";
      }

      const seen =
        (used.get(name) || 0) +
        (state.parts || []).filter(
          p => p.name?.startsWith(name)
        ).length;

      used.set(name, (used.get(name) || 0) + 1);

      if (seen > 0 && !name.startsWith("expression:")) {
        name = `${name} ${seen + 1}`;
      }

      let px = entry.part.x0 * scale;
      let py = entry.part.y0 * scale;

      if (arrange === "grid") {
        const pw = entry.canvas.width * scale;
        const ph = entry.canvas.height * scale;

        if (gx + pw > 1180) {
          gx = 20;
          gy += rowH + 16;
          rowH = 0;
        }

        px = gx;
        py = gy;

        gx += pw + 16;
        rowH = Math.max(rowH, ph);
      }

      const created = createPart(state, {
        name,
        image: entry.canvas,
        x: px,
        y: py,
        width: entry.canvas.width * scale,
        height: entry.canvas.height * scale
      });

      created.category =
        CATEGORY_OF[entry.select.value] || "未分類";
    }

    state.refreshPartList?.();
    state.requestRender?.();

    modal.remove();

    toast(
      `${list.length}個のパーツを追加しました。配置を整えてね。`
    );
  }

  addBtn.addEventListener("click", () => {
    addEntries(entries.filter(e => e.checkbox.checked));
  });

  addAllBtn.addEventListener("click", () => {
    addEntries(entries);
  });

  modal.querySelector(".sheet-slicer-close")
    .addEventListener("click", () => modal.remove());
}

// ---------- 初期化 ----------
export function initializeSheetSlicer(state) {
  if (document.getElementById("sheetSlicerButton")) return;

  const panel =
    document.getElementById("featuresAllPanel") ||
    document.getElementById("featurePack");

  const button = document.createElement("button");

  button.type = "button";
  button.id = "sheetSlicerButton";
  button.textContent = "🧩 パーツシートを切り出す";

  button.addEventListener("click", () => {
    openSlicerModal(state);
  });

  if (panel) {
    panel.appendChild(button);
  } else {
    document.body.appendChild(button);
  }
}
