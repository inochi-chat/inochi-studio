
import {
  createSegmentationTool
} from "./segmentation-tool.js";

import {
  createPart
} from "../parts/part-manager.js";

export function initializeSegmentationUI(state) {
  const importButton = document.getElementById("importImageButton");
  if (!importButton) return;

  const aiButton = document.createElement("button");
  aiButton.textContent = "✂️ AIでパーツを切り抜く";
  aiButton.className = "wide-button";
  aiButton.style.marginTop = "8px";
  importButton.after(aiButton);

  let tool = null;
  let source = null;
  let mode = "include";
  let isProcessing = false;

  let zoomScale = 1;
  let fitScale = 1;

  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 4;
  const ZOOM_STEP = 0.25;

  const createdParts = [];
  const activePointers = new Map();

  let gesture = null;

  const modal = document.createElement("div");

  modal.style.cssText = `
    position:fixed;
    inset:0;
    z-index:9999;
    background:rgba(15,15,25,0.97);
    display:none;
    flex-direction:column;
    align-items:center;
    padding:16px;
    overflow-y:auto;
    color:white;
  `;

  modal.innerHTML = `
    <h2>✂️ AIパーツ切り抜き</h2>

    <div style="
      width:100%;
      max-width:600px;
      padding:12px;
      border-radius:10px;
      background:#252638;
      margin-bottom:12px;
    ">
      <strong>① 切り抜きたい場所をタップ</strong>
      <p id="aiCutStatus" style="font-size:13px;">
        含めたい部分をタップしてね
      </p>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="aiIncludeButton"
          style="padding:10px;background:#245d83;color:white;border:2px solid #65caff;border-radius:8px;">
          ＋ 含める
        </button>

        <button id="aiExcludeButton"
          style="padding:10px;background:#713b49;color:white;border:2px solid transparent;border-radius:8px;">
          － 除外する
        </button>
      </div>

      <p style="font-size:11px;color:#bfc2d8;margin-bottom:0;">
        青く光っている部分が切り抜き対象だよ
      </p>
    </div>

    <div style="
      width:100%;
      max-width:600px;
      display:flex;
      justify-content:center;
      align-items:center;
      gap:10px;
      margin-bottom:10px;
      flex-wrap:wrap;
    ">
      <button id="aiZoomOut" style="padding:10px 16px;font-size:18px;">
        − 縮小
      </button>

      <button id="aiZoomReset" style="padding:10px 16px;">
        リセット
      </button>

      <button id="aiZoomIn" style="padding:10px 16px;font-size:18px;">
        ＋ 拡大
      </button>

      <span id="aiZoomLabel" style="font-size:12px;color:#c9cce0;">
        100%
      </span>
    </div>

    <div id="aiCutImageFrame" style="
      width:100%;
      max-width:600px;
      max-height:50vh;
      flex:0 0 auto;
      display:flex;
      align-items:flex-start;
      justify-content:flex-start;
      overflow:auto;
      background-color:#444;
      background-image:
        linear-gradient(45deg,#666 25%,transparent 25%),
        linear-gradient(-45deg,#666 25%,transparent 25%),
        linear-gradient(45deg,transparent 75%,#666 75%),
        linear-gradient(-45deg,transparent 75%,#666 75%);
      background-size:20px 20px;
      background-position:0 0,0 10px,10px -10px,-10px 0;
      overscroll-behavior:contain;
    ">
      <canvas id="aiCutCanvas" style="
        display:block;
        flex:0 0 auto;
        max-width:none;
        max-height:none;
        touch-action:none;
      "></canvas>
    </div>

    <div style="
      display:flex;
      gap:8px;
      flex-wrap:wrap;
      justify-content:center;
      margin:14px 0;
    ">
      <button id="aiPreviewButton">範囲を再確認</button>

      <button id="aiAcceptButton"
        style="background:#356c54;color:white;padding:10px 16px;">
        この部分をパーツに追加
      </button>

      <button id="aiCancelButton">閉じる</button>
    </div>

    <div style="
      width:100%;
      max-width:600px;
      padding:12px;
      border-radius:10px;
      background:#252638;
      margin-bottom:20px;
    ">
      <strong>② 今回作成したパーツ</strong>

      <p id="aiPartCount" style="font-size:12px;color:#bfc2d8;">
        まだパーツはありません
      </p>

      <div id="aiCreatedParts" style="
        display:grid;
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:10px;
      "></div>
    </div>
  `;

  document.body.appendChild(modal);

  const canvas = modal.querySelector("#aiCutCanvas");
  const context = canvas.getContext("2d");
  const status = modal.querySelector("#aiCutStatus");
  const createdPartsList = modal.querySelector("#aiCreatedParts");
  const partCount = modal.querySelector("#aiPartCount");
  const zoomLabel = modal.querySelector("#aiZoomLabel");
  const imageFrame = modal.querySelector("#aiCutImageFrame");

  function applyZoom() {
    if (!source) return;

    const width = source.image.naturalWidth || source.image.width;
    const height = source.image.naturalHeight || source.image.height;
    const displayScale = fitScale * zoomScale;

    canvas.style.setProperty(
      "width",
      `${width * displayScale}px`,
      "important"
    );

    canvas.style.setProperty(
      "height",
      `${height * displayScale}px`,
      "important"
    );

    zoomLabel.textContent = `${Math.round(zoomScale * 100)}%`;

    modal.querySelector("#aiZoomOut").disabled =
      zoomScale <= MIN_ZOOM;

    modal.querySelector("#aiZoomIn").disabled =
      zoomScale >= MAX_ZOOM;
  }

  function changeZoom(amount) {
    if (!source) return;

    zoomScale = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, zoomScale + amount)
    );

    applyZoom();
  }

  function resetZoom() {
    zoomScale = 1;
    applyZoom();

    imageFrame.scrollTo({
      left: 0,
      top: 0,
      behavior: "smooth"
    });
  }

  function findSource() {
    const selectedImageId = state.imageManager?.selectedImageId;

    const selectedImage = state.images?.find(
      item => item.id === selectedImageId
    );

    if (selectedImage) {
      const part = state.parts.find(
        item => item.image === selectedImage.image
      );

      if (part) {
        return {
          image: selectedImage.image,
          part
        };
      }
    }

    const selectedPart = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (selectedPart?.image) {
      return {
        image: selectedPart.image,
        part: selectedPart
      };
    }

    const firstPart = state.parts.find(item => item.image);

    if (firstPart) {
      return {
        image: firstPart.image,
        part: firstPart
      };
    }

    return null;
  }

  function drawImage(image) {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;

    if (!width || !height) {
      throw new Error("画像サイズを取得できません");
    }

    canvas.width = width;
    canvas.height = height;

    const maxWidth = Math.min(600, window.innerWidth - 48);
    const maxHeight = window.innerHeight * 0.50;

    fitScale = Math.min(
      maxWidth / width,
      maxHeight / height,
      1
    );

    canvas.style.setProperty("max-width", "none", "important");
    canvas.style.setProperty("max-height", "none", "important");
    canvas.style.setProperty("flex", "0 0 auto", "important");
    canvas.style.display = "block";

    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    applyZoom();
  }

  function drawMaskOverlay(mask) {
    if (!source || !mask) return;

    const width = source.image.naturalWidth || source.image.width;
    const height = source.image.naturalHeight || source.image.height;

    drawImage(source.image);

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = mask.width;
    maskCanvas.height = mask.height;

    const maskContext = maskCanvas.getContext("2d");
    maskContext.putImageData(mask, 0, 0);

    const tintCanvas = document.createElement("canvas");
    tintCanvas.width = width;
    tintCanvas.height = height;

    const tintContext = tintCanvas.getContext("2d");
    tintContext.fillStyle = "#00aaff";
    tintContext.fillRect(0, 0, width, height);

    tintContext.globalCompositeOperation = "destination-in";
    tintContext.drawImage(maskCanvas, 0, 0, width, height);
    tintContext.globalCompositeOperation = "source-over";

    context.save();
    context.globalAlpha = 0.65;
    context.drawImage(tintCanvas, 0, 0, width, height);
    context.restore();
  }

  function renderCreatedParts() {
    createdPartsList.innerHTML = "";

    partCount.textContent = createdParts.length === 0
      ? "まだパーツはありません"
      : `${createdParts.length}個のパーツを作成したよ`;

    createdParts.forEach((item, index) => {
      const card = document.createElement("div");

      card.style.cssText = `
        background:#34364b;
        border:1px solid #555a78;
        border-radius:8px;
        padding:8px;
        min-width:0;
      `;

      const preview = document.createElement("img");
      preview.src = item.image.toDataURL("image/png");
      preview.style.cssText = `
        width:100%;
        height:100px;
        object-fit:contain;
        background-color:#555;
        border-radius:5px;
      `;

      const name = document.createElement("div");
      name.textContent = `パーツ ${index + 1}`;
      name.style.cssText = `
        font-size:13px;
        font-weight:bold;
        margin-top:7px;
      `;

      const result = document.createElement("div");
      result.textContent = "✓ 追加済み";
      result.style.cssText = `
        color:#82e5a7;
        font-size:11px;
        margin-top:4px;
      `;

      card.appendChild(preview);
      card.appendChild(name);
      card.appendChild(result);
      createdPartsList.appendChild(card);
    });
  }

  async function closeModal() {
    if (tool) {
      tool.dispose();
      tool = null;
    }

    activePointers.clear();
    gesture = null;
    modal.style.display = "none";
    source = null;
    isProcessing = false;
  }

  async function showMaskPreview() {
    if (!tool || isProcessing) return;

    isProcessing = true;
    status.textContent = "AIが範囲を確認中…";

    try {
      await tool.preview();

      const mask = tool.getMask();

      if (!mask) {
        throw new Error("マスクがありません");
      }

      drawMaskOverlay(mask);
      status.textContent = "青い部分が切り抜き対象だよ";

    } catch (error) {
      console.error(error);
      status.textContent = "範囲の認識に失敗しました";

    } finally {
      isProcessing = false;
    }
  }

  // 拡大・縮小ボタン
  modal.querySelector("#aiZoomIn").addEventListener("click", () => {
    changeZoom(ZOOM_STEP);
  });

  modal.querySelector("#aiZoomOut").addEventListener("click", () => {
    changeZoom(-ZOOM_STEP);
  });

  modal.querySelector("#aiZoomReset").addEventListener("click", resetZoom);

  // 2本指の間隔を計算
  function getPointerDistance() {
    const points = [...activePointers.values()];

    if (points.length < 2) return 0;

    const dx = points[0].x - points[1].x;
    const dy = points[0].y - points[1].y;

    return Math.hypot(dx, dy);
  }

  // 2本指の中心位置
  function getPointerCenter() {
    const points = [...activePointers.values()];

    return {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2
    };
  }

  function startPinch() {
    if (activePointers.size < 2) return;

    const center = getPointerCenter();
    const frameRect = imageFrame.getBoundingClientRect();

    const displayedWidth = canvas.getBoundingClientRect().width;
    const displayedHeight = canvas.getBoundingClientRect().height;

    gesture = {
      type: "pinch",
      distance: getPointerDistance(),
      zoom: zoomScale,
      centerX: center.x,
      centerY: center.y,
      anchorX: (center.x - frameRect.left + imageFrame.scrollLeft) /
        Math.max(1, displayedWidth),
      anchorY: (center.y - frameRect.top + imageFrame.scrollTop) /
        Math.max(1, displayedHeight)
    };
  }

  function updatePinch() {
    if (!gesture || gesture.type !== "pinch") return;

    const distance = getPointerDistance();
    if (!distance || !gesture.distance) return;

    const center = getPointerCenter();
    const frameRect = imageFrame.getBoundingClientRect();

    zoomScale = Math.max(
      MIN_ZOOM,
      Math.min(
        MAX_ZOOM,
        gesture.zoom * distance / gesture.distance
      )
    );

    applyZoom();

    const newWidth = canvas.getBoundingClientRect().width;
    const newHeight = canvas.getBoundingClientRect().height;

    imageFrame.scrollLeft =
      gesture.anchorX * newWidth - (center.x - frameRect.left);

    imageFrame.scrollTop =
      gesture.anchorY * newHeight - (center.y - frameRect.top);
  }

  canvas.addEventListener("pointerdown", event => {
    if (!tool || !source || isProcessing) return;

    event.preventDefault();

    canvas.setPointerCapture(event.pointerId);

    activePointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY
    });

    if (activePointers.size >= 2) {
      startPinch();
      return;
    }

    gesture = {
      type: "pending",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY
    };
  });

  canvas.addEventListener("pointermove", event => {
    if (!activePointers.has(event.pointerId)) return;

    activePointers.set(event.pointerId, {
      ...activePointers.get(event.pointerId),
      x: event.clientX,
      y: event.clientY
    });

    if (activePointers.size >= 2) {
      if (!gesture || gesture.type !== "pinch") {
        startPinch();
      } else {
        updatePinch();
      }
      return;
    }

    if (!gesture || gesture.pointerId !== event.pointerId) return;

    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;

    if (
      gesture.type === "pending" &&
      Math.hypot(dx, dy) > 8 &&
      zoomScale > 1
    ) {
      gesture.type = "pan";
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
    }

    if (gesture.type === "pan") {
      imageFrame.scrollLeft -= event.clientX - gesture.lastX;
      imageFrame.scrollTop -= event.clientY - gesture.lastY;

      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
    }
  });

  async function finishPointer(event) {
    const wasSingleTap =
      activePointers.size === 1 &&
      gesture?.type === "pending" &&
      gesture.pointerId === event.pointerId;

    const startX = gesture?.startX;
    const startY = gesture?.startY;

    activePointers.delete(event.pointerId);

    if (wasSingleTap && startX !== undefined) {
      const moved = Math.hypot(
        event.clientX - startX,
        event.clientY - startY
      );

      if (moved <= 8 && tool && source && !isProcessing) {
        const rect = canvas.getBoundingClientRect();

        const x =
          (event.clientX - rect.left) *
          canvas.width / rect.width;

        const y =
          (event.clientY - rect.top) *
          canvas.height / rect.height;

        if (mode === "include") {
          tool.addIncludePoint(x, y);
        } else {
          tool.addExcludePoint(x, y);
        }

        await showMaskPreview();
      }
    }

    if (activePointers.size === 1) {
      const remaining = [...activePointers.entries()][0];

      gesture = {
        type: "pan",
        pointerId: remaining[0],
        startX: remaining[1].x,
        startY: remaining[1].y,
        lastX: remaining[1].x,
        lastY: remaining[1].y
      };
    } else {
      gesture = null;
    }
  }

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);

  aiButton.addEventListener("click", async () => {
    source = findSource();

    if (!source) {
      alert("先に画像を読み込んでね");
      return;
    }

    zoomScale = 1;
    modal.style.display = "flex";
    status.textContent = "AIモデルを準備しています…";

    renderCreatedParts();

    try {
      drawImage(source.image);

      tool = await createSegmentationTool(source.image);

      status.textContent = "含めたい部分をタップしてね";

    } catch (error) {
      console.error(error);

      status.textContent = "AIの読み込みに失敗しました";

      alert("AIモデルを読み込めませんでした。通信環境を確認してね。");
    }
  });

  modal.querySelector("#aiIncludeButton").addEventListener("click", () => {
    mode = "include";

    modal.querySelector("#aiIncludeButton").style.borderColor = "#65caff";
    modal.querySelector("#aiExcludeButton").style.borderColor = "transparent";

    status.textContent = "含めたい部分をタップしてね";
  });

  modal.querySelector("#aiExcludeButton").addEventListener("click", () => {
    mode = "exclude";

    modal.querySelector("#aiExcludeButton").style.borderColor = "#ff9aaa";
    modal.querySelector("#aiIncludeButton").style.borderColor = "transparent";

    status.textContent = "除外したい部分をタップしてね";
  });

  modal.querySelector("#aiPreviewButton").addEventListener("click", showMaskPreview);

  modal.querySelector("#aiAcceptButton").addEventListener("click", async () => {
    if (!tool || !source || isProcessing) return;

    const mask = tool.getMask();

    if (!mask) {
      alert("先に画像の切り抜きたい部分をタップしてね");
      return;
    }

    isProcessing = true;
    status.textContent = "パーツを作成しています…";

    try {
      const cutout = await tool.preview();

      const part = createPart(state, {
        name: `AI切り抜きパーツ ${createdParts.length + 1}`,
        image: cutout,
        x: source.part.x,
        y: source.part.y,
        width: cutout.width,
        height: cutout.height
      });

      if (!part) {
        throw new Error("パーツを作成できませんでした");
      }

      createdParts.push({
        image: cutout,
        part
      });

      source.part.visible = false;
      state.requestRender?.();

      renderCreatedParts();

      tool.dispose();

      tool = await createSegmentationTool(source.image);

      drawImage(source.image);

      mode = "include";

      modal.querySelector("#aiIncludeButton").style.borderColor = "#65caff";
      modal.querySelector("#aiExcludeButton").style.borderColor = "transparent";

      status.textContent =
        "次のパーツを切り抜けるよ。青い部分が切り抜き対象だよ";

    } catch (error) {
      console.error(error);

      status.textContent = "パーツの追加に失敗しました";
      alert("パーツの追加に失敗しました");

    } finally {
      isProcessing = false;
    }
  });

  modal.querySelector("#aiCancelButton").addEventListener("click", closeModal);

  console.log("AI Segmentation UI: Ready");
}
