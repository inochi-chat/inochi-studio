
import { createSegmentationTool } from "./segmentation-tool.js?v=10100";
import { createPart } from "../parts/part-manager.js?v=10100";
import { createColorSelection } from "./color-selection.js?v=10100";
import { createSelectionTools } from "./selection-tools.js?v=10100";
import { createColorSelectionSettings } from "./color-selection-settings.js?v=10100";
import { createManualCutout } from "./manual-cutout.js?v=10100";
import { adjustSelectionMask } from "./mask-adjustment.js?v=10100";
import { smoothSelectionMask } from "./mask-adjustment.js?v=10100";

export function initializeSegmentationUI(state) {
  const importButton = document.getElementById("importImageButton");
  if (!importButton) return;

  const aiButton = document.createElement("button");
  aiButton.textContent = "✂️ AIでパーツを切り抜く";
  aiButton.className = "wide-button";
  aiButton.style.marginTop = "8px";
  importButton.after(aiButton);
  // ✨便利機能グリッドができたらそちらへ移す（部品ペインの奥に埋まらないよう ?v=4600）
  {
    let tries = 0;
    const place = () => {
      const grid = document.querySelector("#featurePack .feature-grid");
      if (!grid) return false;
      aiButton.style.marginTop = "";
      grid.appendChild(aiButton);
      return true;
    };
    if (!place()) {
      const timer = setInterval(() => {
        if (place() || ++tries > 40) clearInterval(timer);
      }, 250);
    }
  }

  let tool = null;
  let source = null;
  let mode = "include";
  let isProcessing = false;

  let zoomScale = 1;
  let fitScale = 1;
  let selectionMode = "ai";

  const selectionTools = createSelectionTools();
  const colorSettings = createColorSelectionSettings();

  let colorSelection = null;
  let originalColorSelection = null;

  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 4;
  const ZOOM_STEP = 0.25;

  const createdParts = [];

  const modal = document.createElement("div");
  modal.id = "aiCutModal";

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
      <strong>① 切り抜き方法を選択</strong>

      <div style="
        display:flex;
        gap:8px;
        flex-wrap:wrap;
        margin:10px 0;
      ">
        <button id="aiModeButton"
          style="padding:10px;background:#245d83;color:white;border:2px solid #65caff;border-radius:8px;">
          AI切り抜き
        </button>

        <button id="freehandModeButton"
          style="padding:10px;background:#55516f;color:white;border:2px solid transparent;border-radius:8px;">
          ✏️ フリーハンド
        </button>

        <button id="polygonModeButton"
          style="padding:10px;background:#55516f;color:white;border:2px solid transparent;border-radius:8px;">
          ◇ 多角形
        </button>

        <button id="colorModeButton"
          style="padding:10px;background:#55516f;color:white;border:2px solid transparent;border-radius:8px;">
          🪄 自動選択
        </button>
      </div>

      <style>
        #aiCutModal button { min-height:44px; }
      </style>

      <p id="aiSourceInfo" style="font-size:13px;font-weight:bold;color:#ffd7e8;margin:0 0 6px;">
        元のパーツ: （未選択）
      </p>

      <p id="aiCutStatus" style="font-size:13px;">
        含めたい部分をタップしてね
      </p>

      <label id="aiHideSourceLabel" style="display:flex;align-items:center;gap:8px;font-size:13px;margin:8px 0;min-height:44px;">
        <input id="aiHideSourceCheckbox" type="checkbox" checked style="width:22px;height:22px;">
        <span id="aiHideSourceText">追加したら元のパーツを非表示にする</span>
      </label>

      <div id="colorSettingsPanel" style="
        display:none;
        margin:10px 0;
        padding:10px;
        border-radius:8px;
        background:#34364b;
      ">
        <label for="colorToleranceSlider" style="display:block;font-size:13px;">
          色の許容範囲：
          <span id="colorToleranceValue">36</span>
        </label>

        <input
          id="colorToleranceSlider"
          type="range"
          min="1"
          max="100"
          value="36"
          style="width:100%;margin-top:8px;"
        >

        <p style="font-size:11px;color:#bfc2d8;margin:6px 0 0;">
          小さくすると似た色だけ、大きくすると少し違う色も選択するよ。
          変更後は画像をもう一度タップしてね。
        </p>
      </div>

      <div id="maskAdjustmentPanel" style="
        display:none;
        margin:10px 0;
        padding:10px;
        border-radius:8px;
        background:#34364b;
      ">
        <label for="maskAdjustmentSlider" style="display:block;font-size:13px;">
          選択範囲の広さ：
          <span id="maskAdjustmentValue">0</span>
        </label>

        <input
          id="maskAdjustmentSlider"
          type="range"
          min="-10"
          max="10"
          value="0"
          step="1"
          style="width:100%;margin-top:8px;"
        >

        <p style="font-size:11px;color:#bfc2d8;margin:6px 0 0;">
          マイナスで範囲を狭く、プラスで範囲を広くするよ。
          0に戻すと元の範囲になるよ。
        </p>
      </div>

 <div id="maskSmoothPanel" style="
  display:none;
  margin:10px 0;
  padding:10px;
  border-radius:8px;
  background:#34364b;
">
  <label for="maskSmoothSlider" style="display:block;font-size:13px;">
    ふちのぼかし：
    <span id="maskSmoothValue">0</span>
  </label>

  <input
    id="maskSmoothSlider"
    type="range"
    min="0"
    max="8"
    value="0"
    step="1"
    style="width:100%;margin-top:8px;"
  >

  <p style="font-size:11px;color:#bfc2d8;margin:6px 0 0;">
    数字を大きくすると、切り抜きのふちがなめらかになるよ。
  </p>
</div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="aiIncludeButton"
          style="padding:10px;background:#245d83;color:white;border:2px solid #65caff;border-radius:8px;">
          ＋ 含める
        </button>

        <button id="aiExcludeButton"
          style="padding:10px;background:#713b49;color:white;border:2px solid transparent;border-radius:8px;">
          － 除外する
        </button>

        <button id="aiUndoPointButton"
          style="padding:10px;background:#55516f;color:white;border:2px solid transparent;border-radius:8px;">
          ↩ 1つ戻す
        </button>

        <button id="selectionUndoButton"
          style="padding:10px;background:#55516f;color:white;border-radius:8px;">
          ↩ 線を戻す
        </button>

        <button id="polygonCloseButton"
          style="padding:10px;background:#356c54;color:white;border-radius:8px;">
          ✓ 範囲を閉じる
        </button>
      </div>

      <p style="font-size:11px;color:#bfc2d8;margin-bottom:0;">
        フリーハンドは指でなぞってね。多角形は順番に点を置いて、範囲を閉じてね。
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
      width:100%;
      max-width:600px;
      padding:12px;
      background:#252638;
      border-radius:10px;
      margin-top:10px;
    ">
      <strong>③ パーツの名前</strong>

      <select id="aiPartPreset" style="
        width:100%;
        padding:12px;
        margin-top:8px;
        border-radius:8px;
        font-size:16px;
      ">
        <option value="右目">右目</option>
        <option value="左目">左目</option>
        <option value="右眉">右眉</option>
        <option value="左眉">左眉</option>
        <option value="口">口</option>
        <option value="前髪">前髪</option>
        <option value="後ろ髪">後ろ髪</option>
        <option value="顔">顔</option>
        <option value="その他">その他</option>
      </select>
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
  const sourceInfo = modal.querySelector("#aiSourceInfo");
  const hideSourceCheckbox = modal.querySelector("#aiHideSourceCheckbox");
  const hideSourceText = modal.querySelector("#aiHideSourceText");
  const createdPartsList = modal.querySelector("#aiCreatedParts");
  const partCount = modal.querySelector("#aiPartCount");
  const zoomLabel = modal.querySelector("#aiZoomLabel");
  const imageFrame = modal.querySelector("#aiCutImageFrame");

  const colorToleranceSlider =
    modal.querySelector("#colorToleranceSlider");

  const colorToleranceValue =
    modal.querySelector("#colorToleranceValue");

  const maskAdjustmentSlider =
    modal.querySelector("#maskAdjustmentSlider");

  const maskAdjustmentValue =
    modal.querySelector("#maskAdjustmentValue");

  const maskSmoothSlider =
  modal.querySelector("#maskSmoothSlider");

  const maskSmoothValue =
  modal.querySelector("#maskSmoothValue");
  
  let touchStart = null;
  let pinchStart = null;

  function resetColorSelection() {
    colorSelection = null;
    originalColorSelection = null;

    maskAdjustmentSlider.value = "0";
    maskAdjustmentValue.textContent = "0";
  }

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
          part,
          kind: "selected"
        };
      }
    }

    const selectedPart = state.parts.find(
      item => item.id === state.selectedPartId
    );

    if (selectedPart?.image) {
      return {
        image: selectedPart.image,
        part: selectedPart,
        kind: "selected"
      };
    }

    const firstPart = state.parts.find(item => item.image);

    if (firstPart) {
      return {
        image: firstPart.image,
        part: firstPart,
        kind: "fallback"
      };
    }

    return null;
  }

  function sourceName() {
    return source?.part?.name || "名前なしパーツ";
  }

  function refreshSourceInfo() {
    if (!source) {
      sourceInfo.textContent = "元のパーツ: （未選択）";
      hideSourceCheckbox.disabled = true;
      hideSourceText.textContent =
        "追加したら元のパーツを非表示にする";
      return;
    }

    const locked = Boolean(source.part.locked);
    sourceInfo.textContent =
      `元のパーツ: ${sourceName()}` + (locked ? "（🔒固定中）" : "");
    hideSourceCheckbox.disabled = locked;
    if (locked) hideSourceCheckbox.checked = false;
    hideSourceText.textContent = locked
      ? "🔒固定中の元パーツは非表示にしないよ"
      : "追加したら元のパーツを非表示にする";
  }

  // AIモデル取得。容量は取得先が返さないため数値は出さず、
  // 経過秒数と案内をモーダル内ステータスに表示する。
  async function loadAiTool() {
    const startedAt = Date.now();
    const tick = () => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      status.textContent =
        "AIモデルを準備しています…（初回はダウンロードがあるよ。" +
        `Wi-Fi推奨・${sec}秒経過）`;
    };
    tick();
    const timer = setInterval(tick, 1000);

    try {
      tool = await createSegmentationTool(source.image);
      return true;
    } catch (error) {
      console.error(error);
      tool = null;
      const reason = error?.message ? `（${error.message}）` : "";
      status.textContent =
        `AIモデルの読み込みに失敗しました${reason}。` +
        "通信環境を確認して「AI切り抜き」をもう一度押すか、" +
        "🪄自動選択・フリーハンド・多角形を使ってね。" +
        "プロジェクトは変更していません。";
      return false;
    } finally {
      clearInterval(timer);
    }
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

  function drawColorSelectionOverlay(selection) {
    if (!source || !selection) return;

    const width = source.image.naturalWidth || source.image.width;
    const height = source.image.naturalHeight || source.image.height;

    drawImage(source.image);

    const tintCanvas = document.createElement("canvas");
    tintCanvas.width = width;
    tintCanvas.height = height;

    const tintContext = tintCanvas.getContext("2d");
    if (!tintContext) return;

    tintContext.fillStyle = "#00aaff";
    tintContext.fillRect(0, 0, width, height);

    tintContext.globalCompositeOperation = "destination-in";
    tintContext.drawImage(selection.maskCanvas, 0, 0);

    context.save();
    context.globalAlpha = 0.6;
    context.drawImage(tintCanvas, 0, 0);
    context.restore();
  }

  function getCanvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();

    return {
      x: (clientX - rect.left) * canvas.width / rect.width,
      y: (clientY - rect.top) * canvas.height / rect.height
    };
  }

  function renderSelection() {
    if (!source) return;

    drawImage(source.image);
    selectionTools.draw(context);
  }

  function updateSelectionMode(nextMode) {
    selectionMode = nextMode;
    resetColorSelection();

    const colorPanel = modal.querySelector("#colorSettingsPanel");
    const maskPanel = modal.querySelector("#maskAdjustmentPanel");

    const smoothPanel = modal.querySelector("#maskSmoothPanel");

if (smoothPanel) {
  smoothPanel.style.setProperty(
    "display",
    nextMode === "color" ? "block" : "none",
    "important"
  );
}

    if (colorPanel) {
      colorPanel.style.setProperty(
        "display",
        nextMode === "color" ? "block" : "none",
        "important"
      );
    }

    if (maskPanel) {
      maskPanel.style.setProperty(
        "display",
        nextMode === "color" ? "block" : "none",
        "important"
      );
    }

    const buttons = {
      ai: modal.querySelector("#aiModeButton"),
      freehand: modal.querySelector("#freehandModeButton"),
      polygon: modal.querySelector("#polygonModeButton"),
      color: modal.querySelector("#colorModeButton")
    };

    Object.entries(buttons).forEach(([key, button]) => {
      const active = key === nextMode;

      button.style.borderColor = active
        ? "#65caff"
        : "transparent";

      button.style.background = active
        ? "#245d83"
        : "#55516f";
    });

    if (nextMode === "freehand") {
      selectionTools.setMode("freehand");
      status.textContent = "指でなぞって切り抜き範囲を描いてね";

    } else if (nextMode === "polygon") {
      selectionTools.setMode("polygon");
      status.textContent = "切り抜きたい場所を順番にタップしてね";

    } else if (nextMode === "color") {
      selectionTools.clear();
      status.textContent = "切り抜きたい場所を1回タップしてね";

    } else {
      selectionTools.clear();
      status.textContent = "含めたい部分をタップしてね";
    }

    if (source) {
      if (nextMode === "ai") {
        drawImage(source.image);
      } else {
        renderSelection();
      }
    }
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
      name.textContent =
        item.part.name || `パーツ ${index + 1}`;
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

    selectionTools.clear();
    resetColorSelection();

    touchStart = null;
    pinchStart = null;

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

  modal.querySelector("#aiZoomIn").addEventListener("click", () => {
    changeZoom(ZOOM_STEP);
  });

  modal.querySelector("#aiZoomOut").addEventListener("click", () => {
    changeZoom(-ZOOM_STEP);
  });

  modal.querySelector("#aiZoomReset").addEventListener("click", resetZoom);

  function getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;

    return Math.hypot(dx, dy);
  }

  function getTouchCenter(touches) {
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2
    };
  }

  function startPinch(touches) {
    const center = getTouchCenter(touches);
    const rect = canvas.getBoundingClientRect();

    pinchStart = {
      distance: getTouchDistance(touches),
      zoom: zoomScale,
      anchorX: (center.x - rect.left) / Math.max(1, rect.width),
      anchorY: (center.y - rect.top) / Math.max(1, rect.height)
    };

    touchStart = null;
  }

  function movePinch(touches) {
    if (!pinchStart) return;

    const distance = getTouchDistance(touches);
    if (!distance || !pinchStart.distance) return;

    const center = getTouchCenter(touches);
    const frameRect = imageFrame.getBoundingClientRect();

    zoomScale = Math.max(
      MIN_ZOOM,
      Math.min(
        MAX_ZOOM,
        pinchStart.zoom * distance / pinchStart.distance
      )
    );

    applyZoom();

    const rect = canvas.getBoundingClientRect();

    const targetX = pinchStart.anchorX * rect.width;
    const targetY = pinchStart.anchorY * rect.height;

    imageFrame.scrollLeft =
      targetX - (center.x - frameRect.left);

    imageFrame.scrollTop =
      targetY - (center.y - frameRect.top);
  }

  function handleTouchStart(event) {
    if (!source) {
      status.textContent = "先に画像を読み込んで、パーツを選んでね";
      return;
    }
    if (isProcessing) return;
    if (selectionMode === "ai" && !tool) {
      status.textContent =
        "AIモデルがまだ準備できていないよ。" +
        "「AI切り抜き」を押して再試行するか、🪄自動選択を使ってね";
      return;
    }

    event.preventDefault();

    if (event.touches.length >= 2) {
      startPinch(event.touches);
      return;
    }

    const touch = event.touches[0];

    touchStart = {
      x: touch.clientX,
      y: touch.clientY,
      lastX: touch.clientX,
      lastY: touch.clientY,
      moved: false
    };

    if (selectionMode === "freehand") {
      const point = getCanvasPoint(
        touch.clientX,
        touch.clientY
      );

      selectionTools.start(point.x, point.y);
      renderSelection();
    }
  }

  function handleTouchMove(event) {
    if (!source || isProcessing || (selectionMode === "ai" && !tool)) return;

    event.preventDefault();

    if (event.touches.length >= 2) {
      if (!pinchStart) {
        startPinch(event.touches);
      } else {
        movePinch(event.touches);
      }
      return;
    }

    if (!touchStart) return;

    const touch = event.touches[0];

    if (selectionMode === "freehand") {
      const point = getCanvasPoint(
        touch.clientX,
        touch.clientY
      );

      selectionTools.move(point.x, point.y);
      renderSelection();
      return;
    }

    if (selectionMode !== "ai") return;

    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;

    if (Math.hypot(dx, dy) > 8) {
      touchStart.moved = true;
    }

    if (touchStart.moved) {
      imageFrame.scrollLeft -=
        touch.clientX - touchStart.lastX;

      imageFrame.scrollTop -=
        touch.clientY - touchStart.lastY;
    }

    touchStart.lastX = touch.clientX;
    touchStart.lastY = touch.clientY;
  }

  async function handleTouchEnd(event) {
    if (!source || isProcessing || (selectionMode === "ai" && !tool)) return;

    event.preventDefault();

    if (event.touches.length < 2) {
      pinchStart = null;
    }

    if (event.touches.length > 0) {
      const touch = event.touches[0];

      touchStart = {
        x: touch.clientX,
        y: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        moved: true
      };

      return;
    }

    const changedTouch = event.changedTouches[0];

    if (!changedTouch) {
      touchStart = null;
      return;
    }

    if (selectionMode === "freehand") {
      selectionTools.finish();
      touchStart = null;
      renderSelection();
      return;
    }

    if (selectionMode === "polygon") {
      const point = getCanvasPoint(
        changedTouch.clientX,
        changedTouch.clientY
      );

      selectionTools.start(point.x, point.y);
      touchStart = null;
      renderSelection();
      return;
    }

    if (selectionMode === "color") {
      const wasColorTap =
        touchStart && !touchStart.moved && !pinchStart;

      if (!wasColorTap) {
        touchStart = null;
        return;
      }

      const point = getCanvasPoint(
        changedTouch.clientX,
        changedTouch.clientY
      );

      touchStart = null;

      try {
        status.textContent = "色のつながりを調べているよ…";

        const selection = createColorSelection(
          source.image,
          point.x,
          point.y,
          colorSettings.getTolerance()
        );

        originalColorSelection = selection;
        colorSelection = selection;

        maskAdjustmentSlider.value = "0";
        maskAdjustmentValue.textContent = "0";

        drawColorSelectionOverlay(colorSelection);

        status.textContent =
          "青い部分が自動選択されたよ。よければパーツに追加してね";

      } catch (error) {
        console.error(error);

        resetColorSelection();
        drawImage(source.image);

        status.textContent =
          error.message || "自動選択できなかったよ";
      }

      return;
    }

    const wasTap =
      touchStart && !touchStart.moved && !pinchStart;

    if (wasTap) {
      const point = getCanvasPoint(
        changedTouch.clientX,
        changedTouch.clientY
      );

      if (mode === "include") {
        tool.addIncludePoint(point.x, point.y);
      } else {
        tool.addExcludePoint(point.x, point.y);
      }

      touchStart = null;
      await showMaskPreview();
      return;
    }

    touchStart = null;
  }

  imageFrame.style.touchAction = "none";
  canvas.style.touchAction = "none";

  imageFrame.addEventListener(
    "touchstart",
    handleTouchStart,
    { passive: false }
  );

  imageFrame.addEventListener(
    "touchmove",
    handleTouchMove,
    { passive: false }
  );

  imageFrame.addEventListener(
    "touchend",
    handleTouchEnd,
    { passive: false }
  );

  imageFrame.addEventListener(
    "touchcancel",
    () => {
      touchStart = null;
      pinchStart = null;
    },
    { passive: false }
  );

  aiButton.addEventListener("click", async () => {
    source = findSource();

    zoomScale = 1;
    selectionTools.clear();
    resetColorSelection();
    selectionMode = "ai";
    modal.style.display = "flex";
    renderCreatedParts();
    hideSourceCheckbox.checked = true;
    refreshSourceInfo();

    if (!source) {
      status.textContent =
        "切り抜く元のパーツがありません。" +
        "先に画像を読み込んで、パーツを選んでから開いてね。" +
        "プロジェクトは変更していません。";
      return;
    }

    if (source.kind === "fallback") {
      status.textContent =
        `選択中のパーツが無いので、最初のパーツ「${sourceName()}」を使うよ。` +
        "違う場合は閉じて、切り抜きたいパーツを選んでから開いてね";
    }

    try {
      drawImage(source.image);
    } catch (error) {
      console.error(error);
      status.textContent =
        "元パーツの画像を表示できませんでした。プロジェクトは変更していません。";
      return;
    }

    if (await loadAiTool()) {
      updateSelectionMode("ai");
      if (source.kind === "fallback") {
        status.textContent =
          `元のパーツ「${sourceName()}」の含めたい部分をタップしてね` +
          "（違う場合は閉じてパーツを選び直してね）";
      } else {
        status.textContent = "含めたい部分をタップしてね";
      }
    }
  });

  modal.querySelector("#aiModeButton").addEventListener(
    "click",
    async () => {
      updateSelectionMode("ai");
      if (!source) {
        status.textContent = "先に画像を読み込んで、パーツを選んでね";
        return;
      }
      if (!tool && !isProcessing) {
        isProcessing = true;
        try {
          if (await loadAiTool()) {
            status.textContent = "含めたい部分をタップしてね";
          }
        } finally {
          isProcessing = false;
        }
      }
    }
  );

  modal.querySelector("#freehandModeButton").addEventListener(
    "click",
    () => updateSelectionMode("freehand")
  );

  modal.querySelector("#polygonModeButton").addEventListener(
    "click",
    () => updateSelectionMode("polygon")
  );

  modal.querySelector("#colorModeButton").addEventListener(
    "click",
    () => updateSelectionMode("color")
  );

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

  modal.querySelector("#aiUndoPointButton").addEventListener("click", async () => {
    if (isProcessing) return;
    if (!tool) {
      status.textContent = "AIモデルがまだ準備できていないよ";
      return;
    }

    if (tool.getPointCount() === 0) {
      status.textContent = "取り消せるタップはありません";
      return;
    }

    isProcessing = true;
    status.textContent = "直前のタップを取り消しています…";

    try {
      await tool.undoLastPoint();
      isProcessing = false;
      await showMaskPreview();
      status.textContent = "直前のタップを取り消したよ";

    } catch (error) {
      console.error(error);
      status.textContent = "取り消しに失敗しました";

    } finally {
      isProcessing = false;
    }
  });

  modal.querySelector("#selectionUndoButton").addEventListener("click", () => {
    if (selectionMode === "ai") {
      status.textContent = "AI方式では「↩ 1つ戻す」を使ってね";
      return;
    }

    selectionTools.undo();
    renderSelection();
    status.textContent = "最後の線または点を取り消したよ";
  });

  modal.querySelector("#polygonCloseButton").addEventListener("click", () => {
    if (selectionMode !== "polygon") {
      status.textContent = "多角形モードで使ってね";
      return;
    }

    if (!selectionTools.closePolygon()) {
      status.textContent = "3つ以上の点を置いてね";
      return;
    }

    renderSelection();
    status.textContent = "範囲を閉じたよ";
  });

  modal.querySelector("#aiPreviewButton").addEventListener(
    "click",
    () => {
      if (selectionMode === "ai") {
        showMaskPreview();

      } else if (selectionMode === "color") {
        if (colorSelection) {
          drawColorSelectionOverlay(colorSelection);
          status.textContent = "青い部分が自動選択された範囲だよ";
        } else {
          status.textContent = "先に画像をタップして自動選択してね";
        }

      } else {
        renderSelection();
        status.textContent = "今の範囲を表示しているよ";
      }
    }
  );

  modal.querySelector("#aiAcceptButton").addEventListener("click", async () => {
    if (isProcessing) return;
    if (!source) {
      status.textContent = "先に画像を読み込んで、パーツを選んでね";
      return;
    }
    if (selectionMode === "ai" && !tool) {
      status.textContent =
        "AIモデルがまだ準備できていないよ。" +
        "「AI切り抜き」を押して再試行するか、🪄自動選択を使ってね";
      return;
    }

    if (selectionMode === "freehand" || selectionMode === "polygon") {
      if (!selectionTools.isSelectionClosed()) {
        status.textContent = "先に切り抜き範囲を閉じてね";
        return;
      }

      const points = selectionTools.getPoints();

      if (points.length < 3) {
        status.textContent = "3点以上で範囲を囲んでね";
        return;
      }

    } else if (selectionMode === "color") {
      if (!colorSelection) {
        status.textContent = "先に画像をタップして自動選択してね";
        return;
      }

    } else {
      const mask = tool.getMask();

      if (!mask) {
        status.textContent = "先に画像の切り抜きたい部分をタップしてね";
        return;
      }
    }

    const presetName =
      modal.querySelector("#aiPartPreset").value;

    const baseName =
      presetName === "その他"
        ? "パーツ"
        : presetName;

    const usedNames = new Set(
      state.parts.map(part => part.name)
    );

    let partName = baseName;
    let number = 2;

    while (usedNames.has(partName)) {
      partName = `${baseName} ${number}`;
      number++;
    }

    isProcessing = true;
    status.textContent = "パーツを作成しています…";

    try {
      let cutout;

      if (selectionMode === "ai") {
        cutout = await tool.preview();

      } else if (selectionMode === "color") {
        cutout = colorSelection.cutoutCanvas;

      } else {
        cutout = createManualCutout(
          source.image,
          selectionTools.getPoints()
        );
      }

      const part = createPart(state, {
        name: partName,
        image: cutout,
        x: source.part.x,
        y: source.part.y,
        width: cutout.width,
        height: cutout.height
      });

      if (!part) {
        throw new Error("パーツを作成できませんでした");
      }

      const categoryMap = {
        "右目": "目",
        "左目": "目",
        "右眉": "眉",
        "左眉": "眉",
        "口": "口",
        "前髪": "髪",
        "後ろ髪": "髪",
        "顔": "顔",
        "その他": "その他"
      };

part.category = categoryMap[presetName] || "未分類";

      state.refreshPartList?.();
      
      createdParts.push({
        image: cutout,
        part
      });

      const sourceLocked = Boolean(source.part.locked);
      const hideSource = !sourceLocked && hideSourceCheckbox.checked;
      if (hideSource) {
        source.part.visible = false;
      }
      const sourceNote = sourceLocked
        ? "（🔒の元パーツはそのまま残したよ）"
        : hideSource
          ? `（元のパーツ「${sourceName()}」は非表示にしたよ）`
          : `（元のパーツ「${sourceName()}」はそのまま残したよ）`;
      refreshSourceInfo();
      state.requestRender?.();

      renderCreatedParts();

      selectionTools.clear();
      zoomScale = 1;

      if (selectionMode === "ai") {
        if (tool) {
          tool.dispose();
          tool = null;
        }

        if (await loadAiTool()) {
          updateSelectionMode("ai");
          status.textContent =
            "パーツを追加したよ。次の部分も切り抜けるよ" + sourceNote;
        } else {
          status.textContent =
            "パーツは追加できたよ" + sourceNote +
            "。AIの再準備に失敗したので、🪄自動選択等を使ってね";
        }

      } else if (selectionMode === "color") {
        resetColorSelection();
        drawImage(source.image);

        status.textContent =
          "パーツを追加したよ。次の場所もタップできるよ" + sourceNote;

      } else {
        renderSelection();

        status.textContent =
          "パーツを追加したよ。次の部分も囲めるよ" + sourceNote;
      }

    } catch (error) {
      console.error(error);

      status.textContent =
        "パーツの追加に失敗しました" +
        (error?.message ? `（${error.message}）` : "");

    } finally {
      isProcessing = false;
    }
  });

  modal.querySelector("#aiCancelButton").addEventListener(
    "click",
    closeModal
  );

  colorToleranceSlider.addEventListener("input", () => {
    const value = colorSettings.setTolerance(
      colorToleranceSlider.value
    );

    colorToleranceValue.textContent = String(value);

    resetColorSelection();

    if (selectionMode === "color" && source) {
      drawImage(source.image);
      status.textContent =
        "設定を変えたよ。画像をもう一度タップしてね";
    }
  });

  maskAdjustmentSlider.addEventListener("input", () => {
    const value = Number(maskAdjustmentSlider.value);

    maskAdjustmentValue.textContent = String(value);

    if (
      !source ||
      !originalColorSelection ||
      selectionMode !== "color"
    ) {
      return;
    }

    try {
      const adjusted = adjustSelectionMask(
        source.image,
        originalColorSelection.maskCanvas,
        value
      );

      colorSelection = {
        ...originalColorSelection,
        ...adjusted
      };

      drawColorSelectionOverlay(colorSelection);
      status.textContent = "選択範囲を調整したよ";

    } catch (error) {
      console.error(error);
      status.textContent = "選択範囲の調整に失敗したよ";
    }
  });

  maskSmoothSlider.addEventListener("input", () => {
  const value = Number(maskSmoothSlider.value);

  maskSmoothValue.textContent = String(value);

  if (
    !source ||
    !originalColorSelection ||
    selectionMode !== "color"
  ) {
    return;
  }

  try {
    const adjusted = adjustSelectionMask(
      source.image,
      originalColorSelection.maskCanvas,
      Number(maskAdjustmentSlider.value)
    );

    const smoothed = smoothSelectionMask(
      source.image,
      adjusted.maskCanvas,
      value
    );

    colorSelection = {
      ...originalColorSelection,
      ...smoothed
    };

    drawColorSelectionOverlay(colorSelection);
    status.textContent = "ふちをなめらかにしたよ";

  } catch (error) {
    console.error(error);
    status.textContent = "ぼかしに失敗したよ";
  }
});

  console.log("AI Segmentation UI: Ready");
}
