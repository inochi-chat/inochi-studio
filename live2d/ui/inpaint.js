// =========================
// 自動塗り足し（インペイント）
// 顔パーツに目・口が付いたままの時、囲んで消すと
// 周りの肌色で自動で埋める。髪・服の隠れた部分にも使える。
// 全部端末内で処理（無料・外部送信なし）。
// main.js に2行足すだけ:
//   import { initializeInpaint } from "./ui/inpaint.js?v=10100";
//   initializeInpaint(state);
// =========================

import { createPart } from "../parts/part-manager.js?v=10100";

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
  el._timer = setTimeout(() => el.classList.remove("show"), 3000);
}

function imageSize(image) {
  return {
    w: image.naturalWidth || image.width,
    h: image.naturalHeight || image.height
  };
}

function toCanvas(image, maxSide = 1024) {
  const { w, h } = imageSize(image);
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- 塗り足し本体（ピラミッド拡散） ----------
// mask: Uint8Array(0=そのまま, 255=埋める)。中間値は縁のぼかし。
// 粗い縮小画像で大まかに埋めてから拡大しながら整えるので、
// 大きい目・口でも周りの色が自然につながる。
export function inpaintData(data, width, height, mask,
  smoothness = 1) {
  const levels = [];
  let w = width, h = height;
  let src = new Float32Array(width * height * 3);
  let known = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p++) {
    src[p * 3] = data[p * 4];
    src[p * 3 + 1] = data[p * 4 + 1];
    src[p * 3 + 2] = data[p * 4 + 2];
    known[p] = mask[p] < 128 && data[p * 4 + 3] > 8 ? 1 : 0;
  }
  // 境目の色の中央値（肌など面積の大きい色）を求め、
  // 髪の黒やまつ毛の赤など外れた色の引きを弱める
  const boundary = [[], [], []];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!known[p]) continue;
      const nearMask =
        (x > 0 && !known[p - 1]) || (x < width - 1 && !known[p + 1])
        || (y > 0 && !known[p - width])
        || (y < height - 1 && !known[p + width]);
      if (nearMask) {
        boundary[0].push(src[p * 3]);
        boundary[1].push(src[p * 3 + 1]);
        boundary[2].push(src[p * 3 + 2]);
      }
    }
  }
  // 境目で一番多い色の集まり（肌など）を基準色にする
  const bins = new Map();
  for (let i = 0; i < boundary[0].length; i++) {
    const key = `${boundary[0][i] >> 5},${boundary[1][i] >> 5},`
      + `${boundary[2][i] >> 5}`;
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(i);
  }
  let mainBin = [];
  for (const indices of bins.values()) {
    if (indices.length > mainBin.length) mainBin = indices;
  }
  const medianOf = values => values.length
    ? values.sort((a, b) => a - b)[values.length >> 1] : 128;
  const boundaryMedian = mainBin.length
    ? [0, 1, 2].map(c =>
      medianOf(mainBin.map(i => boundary[c][i])))
    : boundary.map(medianOf);
  const knownWeight = (r, g, b) => {
    const dr = r - boundaryMedian[0];
    const dg = g - boundaryMedian[1];
    const db = b - boundaryMedian[2];
    const dist2 = dr * dr + dg * dg + db * db;
    return 0.12 + 1.8 * Math.exp(-dist2 / (2 * 55 * 55));
  };

  levels.push({ w, h, src, known });
  while (Math.max(w, h) > 48 && levels.length < 7) {
    const nw = Math.max(1, Math.ceil(w / 2));
    const nh = Math.max(1, Math.ceil(h / 2));
    const nsrc = new Float32Array(nw * nh * 3);
    const nknown = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let r = 0, g = 0, b = 0, count = 0, anyMask = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(w - 1, x * 2 + dx);
            const sy = Math.min(h - 1, y * 2 + dy);
            const sp = sy * w + sx;
            if (known[sp]) {
              r += src[sp * 3]; g += src[sp * 3 + 1];
              b += src[sp * 3 + 2]; count++;
            } else anyMask = 1;
          }
        }
        const p = y * nw + x;
        if (count && !anyMask) {
          nsrc[p * 3] = r / count;
          nsrc[p * 3 + 1] = g / count;
          nsrc[p * 3 + 2] = b / count;
          nknown[p] = 1;
        } else if (count) {
          // 一部だけ埋める場所は初期値だけ入れて未知扱い
          nsrc[p * 3] = r / count;
          nsrc[p * 3 + 1] = g / count;
          nsrc[p * 3 + 2] = b / count;
        }
      }
    }
    levels.push({ w: nw, h: nh, src: nsrc, known: nknown });
    w = nw; h = nh; src = nsrc; known = nknown;
  }

  // 粗い順に拡散（既知ピクセルは固定、未知は近傍平均へ寄せる）
  for (let li = levels.length - 1; li >= 0; li--) {
    const level = levels[li];
    if (li < levels.length - 1) {
      // 1つ粗い結果を拡大して未知部分の初期値にする
      const coarse = levels[li + 1];
      for (let y = 0; y < level.h; y++) {
        for (let x = 0; x < level.w; x++) {
          const p = y * level.w + x;
          if (level.known[p]) continue;
          const cx = Math.min(coarse.w - 1, (x / 2) | 0);
          const cy = Math.min(coarse.h - 1, (y / 2) | 0);
          const cp = cy * coarse.w + cx;
          level.src[p * 3] = coarse.src[cp * 3];
          level.src[p * 3 + 1] = coarse.src[cp * 3 + 1];
          level.src[p * 3 + 2] = coarse.src[cp * 3 + 2];
        }
      }
    }
    const iterations = Math.round(
      (li === levels.length - 1 ? 220 : 60) * smoothness);
    const { w: lw, h: lh, src: ls, known: lk } = level;
    for (let it = 0; it < iterations; it++) {
      for (let y = 0; y < lh; y++) {
        for (let x = 0; x < lw; x++) {
          const p = y * lw + x;
          if (lk[p]) continue;
          let r = 0, g = 0, b = 0, weight = 0;
          const add = (nx, ny) => {
            if (nx < 0 || ny < 0 || nx >= lw || ny >= lh) return;
            const np = ny * lw + nx;
            // 既知ピクセルは境目の中央値に近い色ほど強く引く
            const wgt = knownWeight(ls[np * 3], ls[np * 3 + 1],
              ls[np * 3 + 2]) * (lk[np] ? 1.4 : 1);
            r += ls[np * 3] * wgt;
            g += ls[np * 3 + 1] * wgt;
            b += ls[np * 3 + 2] * wgt;
            weight += wgt;
          };
          add(x - 1, y); add(x + 1, y); add(x, y - 1); add(x, y + 1);
          if (!weight) continue;
          ls[p * 3] = r / weight;
          ls[p * 3 + 1] = g / weight;
          ls[p * 3 + 2] = b / weight;
        }
      }
    }
  }

  // 元画像へ書き戻し（maskの中間値で縁をぼかす。透明部分は触らない）
  const filled = levels[0].src;
  let filledCount = 0;
  for (let p = 0; p < width * height; p++) {
    const m = mask[p] / 255;
    if (m <= 0 || data[p * 4 + 3] <= 8) continue;
    for (let c = 0; c < 3; c++) {
      data[p * 4 + c] = Math.round(
        data[p * 4 + c] * (1 - m) + filled[p * 3 + c] * m);
    }
    if (m > 0.5) filledCount++;
  }
  return filledCount;
}

// ---------- モーダル ----------
function openInpaintModal(state, handoff = null) {
  const parts = (state.parts || []).filter(part => part.image);
  if (!parts.length) {
    toast("先に画像を読み込んでね");
    return false;
  }
  let part = parts.find(p => p.id === handoff?.partId)
    || parts.find(p => p.id === state.selectedPartId)
    || parts.slice().sort(
      (a, b) => b.width * b.height - a.width * a.height)[0];

  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.innerHTML = `
    <div class="feature-modal-card">
      <h2>🖌️ 自動塗り足し</h2>
      <p class="feature-note">目・口など消したい所をピンクで囲んで
      「自動で塗り足す」を押すと、周りの肌色で埋まります。
      まつ毛まで少し大きめに囲むのがコツ。</p>
      <label class="feature-slider">対象パーツ
        <select class="inpaint-part"></select>
      </label>
      <div class="feature-canvas-wrap inpaint-wrap">
        <canvas class="feature-canvas inpaint-canvas"></canvas>
      </div>
      <div class="feature-row">
        <button type="button" class="inpaint-eyes">👀 目を囲む</button>
        <button type="button" class="inpaint-mouth">👄 口を囲む</button>
      </div>
      <div class="feature-row">
        <button type="button" class="inpaint-brush active">🖌 囲むブラシ</button>
        <button type="button" class="inpaint-rect">▭ 四角で囲む</button>
        <button type="button" class="inpaint-erase">🧽 囲みを消す</button>
      </div>
      <label class="feature-slider">ブラシの大きさ
        <input type="range" class="inpaint-size" min="8" max="140" value="44">
      </label>
      <label class="feature-slider">なめらかさ
        <input type="range" class="inpaint-smooth" min="40" max="220" value="100">
      </label>
      <div class="feature-row">
        <button type="button" class="inpaint-run">✨ 自動で塗り足す</button>
        <button type="button" class="inpaint-undo">↶ 戻す</button>
        <button type="button" class="inpaint-clear">囲みクリア</button>
      </div>
      <p class="feature-note inpaint-handoff-note" style="display:none"></p>
      <div class="feature-row">
        <button type="button" class="inpaint-to-select"
          style="min-height:44px;flex:1">🪄 この囲みを自動選択へ</button>
      </div>
      <p class="feature-note">キャンバス長押しで塗る前と比較できます。</p>
      <div class="feature-row">
        <button type="button" class="inpaint-apply">このパーツに適用</button>
        <button type="button" class="inpaint-apply-new">新しいパーツにする</button>
      </div>
      <button type="button" class="feature-close">閉じる</button>
    </div>`;
  document.body.appendChild(modal);

  const select = modal.querySelector(".inpaint-part");
  for (const p of parts) {
    const option = document.createElement("option");
    option.value = p.id;
    option.textContent = p.name || "パーツ";
    select.appendChild(option);
  }
  select.value = part.id;

  const canvas = modal.querySelector(".inpaint-canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let work = null;      // 現在の画像
  let original = null;  // 比較用（開いた時点）
  let maskCanvas = null;
  let undoStack = [];
  let tool = "brush";
  let brushSize = 44;
  let comparing = false;

  const loadPart = () => {
    work = toCanvas(part.image, 1024);
    original = toCanvas(part.image, 1024);
    canvas.width = work.width;
    canvas.height = work.height;
    maskCanvas = document.createElement("canvas");
    maskCanvas.width = work.width;
    maskCanvas.height = work.height;
    undoStack = [];
    redraw();
  };

  const redraw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(comparing ? original : work, 0, 0);
    if (!comparing) {
      // マスクをピンク半透明で重ねる
      const tint = document.createElement("canvas");
      tint.width = canvas.width;
      tint.height = canvas.height;
      const tctx = tint.getContext("2d");
      tctx.drawImage(maskCanvas, 0, 0);
      tctx.globalCompositeOperation = "source-in";
      tctx.fillStyle = "rgba(255,60,140,0.55)";
      tctx.fillRect(0, 0, tint.width, tint.height);
      ctx.drawImage(tint, 0, 0);
    }
  };

  const snapshot = () => {
    const copy = document.createElement("canvas");
    copy.width = work.width;
    copy.height = work.height;
    copy.getContext("2d").drawImage(work, 0, 0);
    undoStack.push(copy);
    if (undoStack.length > 10) undoStack.shift();
  };

  select.addEventListener("change", () => {
    part = parts.find(p => p.id === select.value) || part;
    handoffToken++;
    loadPart();
    toast(`「${part.name || "パーツ"}」を対象にしました`);
  });

  const toolButtons = {
    brush: modal.querySelector(".inpaint-brush"),
    rect: modal.querySelector(".inpaint-rect"),
    erase: modal.querySelector(".inpaint-erase")
  };
  const setTool = name => {
    tool = name;
    for (const [key, button] of Object.entries(toolButtons)) {
      button.classList.toggle("active", key === name);
    }
  };
  toolButtons.brush.addEventListener("click", () => setTool("brush"));
  toolButtons.rect.addEventListener("click", () => setTool("rect"));
  toolButtons.erase.addEventListener("click", () => setTool("erase"));
  modal.querySelector(".inpaint-size")
    .addEventListener("input", e => {
      brushSize = Number(e.target.value);
    });

  // 目・口プリセット（パーツの不透明範囲から推定）
  const opaqueBox = () => {
    const data = work.getContext("2d")
      .getImageData(0, 0, work.width, work.height).data;
    let minX = work.width, minY = work.height, maxX = 0, maxY = 0;
    for (let y = 0; y < work.height; y += 2) {
      for (let x = 0; x < work.width; x += 2) {
        if (data[(y * work.width + x) * 4 + 3] > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX <= minX) {
      return { x: 0, y: 0, w: work.width, h: work.height };
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  };
  const addEllipse = (cx, cy, rx, ry) => {
    const mctx = maskCanvas.getContext("2d");
    mctx.fillStyle = "#fff";
    mctx.beginPath();
    mctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    mctx.fill();
  };
  modal.querySelector(".inpaint-eyes").addEventListener("click", () => {
    const box = opaqueBox();
    const cy = box.y + box.h * 0.42;
    addEllipse(box.x + box.w * 0.30, cy, box.w * 0.17, box.h * 0.11);
    addEllipse(box.x + box.w * 0.70, cy, box.w * 0.17, box.h * 0.11);
    redraw();
    toast("目を囲みました。ずれてたらブラシで直してね");
  });
  modal.querySelector(".inpaint-mouth").addEventListener("click", () => {
    const box = opaqueBox();
    addEllipse(box.x + box.w * 0.50, box.y + box.h * 0.72,
      box.w * 0.13, box.h * 0.07);
    redraw();
    toast("口を囲みました。ずれてたらブラシで直してね");
  });
  modal.querySelector(".inpaint-clear").addEventListener("click", () => {
    maskCanvas.getContext("2d")
      .clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    redraw();
  });

  // ブラシ／四角／長押し比較
  let drawing = false;
  let rectStart = null;
  let pressTimer = null;
  const posOf = event => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * canvas.width,
      y: (event.clientY - rect.top) / rect.height * canvas.height,
      scale: canvas.width / rect.width
    };
  };
  const brushAt = event => {
    const { x, y, scale } = posOf(event);
    const mctx = maskCanvas.getContext("2d");
    mctx.save();
    if (tool === "erase") {
      mctx.globalCompositeOperation = "destination-out";
    }
    mctx.fillStyle = "#fff";
    mctx.beginPath();
    mctx.arc(x, y, brushSize * scale / 2, 0, Math.PI * 2);
    mctx.fill();
    mctx.restore();
    redraw();
  };
  canvas.addEventListener("pointerdown", event => {
    canvas.setPointerCapture(event.pointerId);
    pressTimer = setTimeout(() => {
      comparing = true;
      redraw();
    }, 450);
    if (tool === "rect") {
      rectStart = posOf(event);
    } else {
      drawing = true;
      brushAt(event);
    }
  });
  canvas.addEventListener("pointermove", event => {
    if (comparing) return;
    clearTimeout(pressTimer);
    if (drawing) brushAt(event);
    else if (rectStart) {
      const { x, y } = posOf(event);
      redraw();
      ctx.save();
      ctx.strokeStyle = "rgba(255,60,140,0.9)";
      ctx.lineWidth = Math.max(2, canvas.width / 200);
      ctx.strokeRect(rectStart.x, rectStart.y,
        x - rectStart.x, y - rectStart.y);
      ctx.restore();
    }
  });
  const endPointer = event => {
    clearTimeout(pressTimer);
    if (comparing) {
      comparing = false;
      redraw();
    }
    if (rectStart && event.clientX !== undefined) {
      const { x, y } = posOf(event);
      const mctx = maskCanvas.getContext("2d");
      mctx.fillStyle = "#fff";
      mctx.fillRect(Math.min(rectStart.x, x),
        Math.min(rectStart.y, y),
        Math.abs(x - rectStart.x), Math.abs(y - rectStart.y));
      redraw();
    }
    drawing = false;
    rectStart = null;
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  modal.querySelector(".inpaint-run")
    .addEventListener("click", async () => {
      const mctx = maskCanvas.getContext("2d",
        { willReadFrequently: true });
      const maskData = mctx.getImageData(
        0, 0, maskCanvas.width, maskCanvas.height).data;
      const mask = new Uint8Array(maskCanvas.width * maskCanvas.height);
      let masked = 0;
      for (let p = 0; p < mask.length; p++) {
        mask[p] = maskData[p * 4 + 3];
        if (mask[p] > 128) masked++;
      }
      if (!masked) {
        toast("先に消したい所を囲んでね");
        return;
      }
      snapshot();
      toast("塗り足しています…");
      await new Promise(resolve => setTimeout(resolve, 30));
      const wctx = work.getContext("2d", { willReadFrequently: true });
      const imageData = wctx.getImageData(
        0, 0, work.width, work.height);
      const smoothness = Number(
        modal.querySelector(".inpaint-smooth").value) / 100;
      inpaintData(imageData.data, work.width, work.height,
        mask, smoothness);
      wctx.putImageData(imageData, 0, 0);
      mctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      redraw();
      toast("塗り足しました。長押しで前と比較できるよ");
    });

  modal.querySelector(".inpaint-undo").addEventListener("click", () => {
    const prev = undoStack.pop();
    if (!prev) { toast("戻せる作業がありません"); return; }
    work.getContext("2d").clearRect(0, 0, work.width, work.height);
    work.getContext("2d").drawImage(prev, 0, 0);
    redraw();
  });

  // ---- 自動選択との受け渡し ----
  let handoffToken = 0;
  const applyInpaintHandoff = incoming => {
    if (!incoming || (!incoming.maskCanvas && !incoming.maskDataUrl)) return;
    const token = ++handoffToken;
    const partIdAtStart = part.id;
    const alive = () => token === handoffToken
      && part.id === partIdAtStart && modal.isConnected;
    const applyMask = maskSource => {
      if (!alive()) return;
      const mctx = maskCanvas.getContext("2d");
      mctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      // 大きさが違っても今の作業サイズへ合わせて写す
      mctx.drawImage(maskSource, 0, 0, maskCanvas.width, maskCanvas.height);
      redraw();
      const note = modal.querySelector(".inpaint-handoff-note");
      const b = incoming.bounds;
      note.textContent = "🪄自動選択の範囲を囲みとして受け取りました"
        + (b ? `（${b.width}×${b.height}px）` : "")
        + "。そのまま「自動で塗り足す」を押せます。";
      note.style.display = "";
      toast("選択範囲を囲みとして受け取りました");
    };
    const applyMaskStep = () => {
      if (incoming.maskCanvas) { applyMask(incoming.maskCanvas); return; }
      const maskImage = new Image();
      maskImage.onload = () => applyMask(maskImage);
      maskImage.src = incoming.maskDataUrl;
    };
    if (incoming.sourceDataUrl) {
      // 選択画面で塗った/消した途中の絵から始める（比較用も同じ絵）
      const sourceImage = new Image();
      sourceImage.onload = () => {
        if (!alive()) return;
        for (const target of [work, original]) {
          const tctx = target.getContext("2d");
          tctx.clearRect(0, 0, target.width, target.height);
          tctx.drawImage(sourceImage, 0, 0, target.width, target.height);
        }
        applyMaskStep();
      };
      sourceImage.onerror = applyMaskStep;
      sourceImage.src = incoming.sourceDataUrl;
    } else {
      applyMaskStep();
    }
  };

  modal.querySelector(".inpaint-to-select")
    .addEventListener("click", () => {
      const mctx = maskCanvas.getContext("2d",
        { willReadFrequently: true });
      const data = mctx.getImageData(
        0, 0, maskCanvas.width, maskCanvas.height).data;
      let minX = maskCanvas.width, minY = maskCanvas.height;
      let maxX = -1, maxY = -1, masked = 0;
      for (let y = 0; y < maskCanvas.height; y++) {
        for (let x = 0; x < maskCanvas.width; x++) {
          if (data[(y * maskCanvas.width + x) * 4 + 3] > 0) {
            masked++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (!masked) {
        toast("先に消したい所を囲んでね");
        return;
      }
      const maskCopy = document.createElement("canvas");
      maskCopy.width = maskCanvas.width;
      maskCopy.height = maskCanvas.height;
      maskCopy.getContext("2d").drawImage(maskCanvas, 0, 0);
      const payload = {
        source: "inpaint",
        partId: part.id,
        partName: part.name || "パーツ",
        width: work.width,
        height: work.height,
        bounds: { x: minX, y: minY,
          width: maxX - minX + 1, height: maxY - minY + 1 },
        maskCanvas: maskCopy,
        maskDataUrl: maskCopy.toDataURL("image/png"),
        sourceDataUrl: work.toDataURL("image/png"),
        createdAt: Date.now(),
        consumed: false
      };
      window.__inochiSelectHandoff = payload;
      window.dispatchEvent(new CustomEvent(
        "inochi:select-tools-handoff", { detail: payload }));
      if (payload.consumed) {
        modal.remove();
      } else {
        toast("囲みを渡しました。🪄自動選択を開くと選択されています");
      }
    });

  const finish = asNew => {
    const result = document.createElement("canvas");
    result.width = work.width;
    result.height = work.height;
    result.getContext("2d").drawImage(work, 0, 0);
    if (asNew) {
      const created = createPart(state, {
        name: `${part.name || "パーツ"} 塗り足し`,
        image: result,
        x: part.x, y: part.y,
        width: part.width, height: part.height
      });
      created.category = part.category || "未分類";
    } else {
      part.image = result;
    }
    modal.remove();
    state.refreshPartList?.();
    state.requestRender?.();
    toast("塗り足しを適用しました");
  };
  modal.querySelector(".inpaint-apply")
    .addEventListener("click", () => finish(false));
  modal.querySelector(".inpaint-apply-new")
    .addEventListener("click", () => finish(true));
  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());

  loadPart();
  if (handoff) applyInpaintHandoff(handoff);
  return true;
}

// ---------- ボタン追加（✨便利機能グリッドへ） ----------
let inpaintHandoffBound = false;
export function initializeInpaint(state) {
  if (!inpaintHandoffBound) {
    inpaintHandoffBound = true;
    window.addEventListener("inochi:inpaint-handoff", event => {
      const payload = event.detail || window.__inochiInpaintHandoff;
      if (!payload) return;
      payload.consumed = openInpaintModal(state, payload) === true;
      if (payload.consumed
        && window.__inochiInpaintHandoff === payload) {
        window.__inochiInpaintHandoff = null;
      }
    });
  }
  let tries = 0;
  const addButton = () => {
    if (document.getElementById("inpaintButton")) return;
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButton, 300);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.id = "inpaintButton";
    button.textContent = "🖌️ 自動塗り足し";
    button.addEventListener("click", () => {
      const pending = window.__inochiInpaintHandoff;
      window.__inochiInpaintHandoff = null;
      openInpaintModal(state, pending || null);
    });
    grid.appendChild(button);
  };
  addButton();
}
