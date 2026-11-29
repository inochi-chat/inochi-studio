
import {
  createSegmentationTool
} from "./segmentation-tool.js";

import {
  createPart
} from "../parts/part-manager.js";

export function initializeSegmentationUI(state) {
  const importButton =
    document.getElementById("importImageButton");

  if (!importButton) return;

  const aiButton = document.createElement("button");

  aiButton.textContent = "✂️ AIでパーツを切り抜く";
  aiButton.className = "wide-button";
  aiButton.style.marginTop = "8px";

  importButton.after(aiButton);

  let tool = null;
  let source = null;
  let mode = "include";

  const modal = document.createElement("div");

  modal.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: rgba(0,0,0,0.92);
    display: none;
    flex-direction: column;
    align-items: center;
    padding: 16px;
    overflow-y: auto;
    color: white;
  `;

  modal.innerHTML = `
    <h2>AIパーツ切り抜き</h2>

    <p id="aiCutStatus">
      切り抜きたい場所をタップしてね
    </p>

    <div id="aiCutImageFrame" style="
      width: 100%;
      max-width: 600px;
      max-height: 55vh;
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: auto;
      background:
        linear-gradient(45deg,#555 25%,transparent 25%),
        linear-gradient(-45deg,#555 25%,transparent 25%),
        linear-gradient(45deg,transparent 75%,#555 75%),
        linear-gradient(-45deg,transparent 75%,#555 75%);
      background-size: 20px 20px;
      background-position: 0 0,0 10px,10px -10px,-10px 0;
    ">
      <canvas id="aiCutCanvas" style="
        display: block;
        flex: 0 0 auto;
        max-width: none;
        max-height: none;
        height: auto;
        touch-action: pan-y;
      "></canvas>
    </div>

    <div style="
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 14px;
    ">
      <button id="aiIncludeButton">＋ 含める</button>
      <button id="aiExcludeButton">－ 除外する</button>
      <button id="aiPreviewButton">プレビュー</button>
      <button id="aiAcceptButton">パーツに追加</button>
      <button id="aiCancelButton">閉じる</button>
    </div>
  `;

  document.body.appendChild(modal);

  const canvas =
    modal.querySelector("#aiCutCanvas");

  const context = canvas.getContext("2d");

  const status =
    modal.querySelector("#aiCutStatus");

  function findSource() {
    const selectedImageId =
      state.imageManager?.selectedImageId;

    const selectedImage =
      state.images?.find(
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

    const firstPart = state.parts.find(
      item => item.image
    );

    if (firstPart) {
      return {
        image: firstPart.image,
        part: firstPart
      };
    }

    return null;
  }

  function drawImage(image) {
    const width =
      image.naturalWidth || image.width;

    const height =
      image.naturalHeight || image.height;

    if (!width || !height) {
      throw new Error("画像サイズを取得できません");
    }

    canvas.width = width;
    canvas.height = height;

    const maxWidth = Math.min(
      600,
      window.innerWidth - 48
    );

    const maxHeight =
      window.innerHeight * 0.55;

    const scale = Math.min(
      maxWidth / width,
      maxHeight / height,
      1
    );

    const displayWidth = width * scale;
    const displayHeight = height * scale;

    canvas.style.setProperty(
      "width",
      `${displayWidth}px`,
      "important"
    );

    canvas.style.setProperty(
      "height",
      `${displayHeight}px`,
      "important"
    );

    canvas.style.setProperty(
      "aspect-ratio",
      `${width} / ${height}`,
      "important"
    );

    canvas.style.setProperty(
      "max-width",
      "none",
      "important"
    );

    canvas.style.setProperty(
      "max-height",
      "none",
      "important"
    );

    canvas.style.setProperty(
      "flex",
      "0 0 auto",
      "important"
    );

    canvas.style.display = "block";

    context.clearRect(
      0,
      0,
      width,
      height
    );

    context.drawImage(
      image,
      0,
      0,
      width,
      height
    );
  }

  async function closeModal() {
    if (tool) {
      tool.dispose();
      tool = null;
    }

    modal.style.display = "none";
    source = null;
  }

  aiButton.addEventListener("click", async () => {
    source = findSource();

    if (!source) {
      alert("先に画像を読み込んでね");
      return;
    }

    modal.style.display = "flex";
    status.textContent = "AIモデルを準備しています…";

    try {
      drawImage(source.image);

      tool = await createSegmentationTool(
        source.image
      );

      status.textContent =
        "切り抜きたい部分をタップしてね";

    } catch (error) {
      console.error(error);

      status.textContent =
        "AIの読み込みに失敗しました";

      alert(
        "AIモデルを読み込めませんでした。通信環境を確認してね。"
      );
    }
  });

  canvas.addEventListener(
    "pointerdown",
    async event => {
      if (!tool || !source) return;

      event.preventDefault();

      const rect =
        canvas.getBoundingClientRect();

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

      status.textContent =
        "AIで範囲を調整しています…";

      try {
        const preview = await tool.preview();

        context.clearRect(
          0,
          0,
          canvas.width,
          canvas.height
        );

        context.drawImage(
          preview,
          0,
          0,
          canvas.width,
          canvas.height
        );

        status.textContent =
          "タップで追加・除外できます";

      } catch (error) {
        console.error(error);

        status.textContent =
          "範囲の認識に失敗しました";
      }
    }
  );

  modal.querySelector("#aiIncludeButton")
    .addEventListener("click", () => {
      mode = "include";

      status.textContent =
        "含めたい場所をタップしてね";
    });

  modal.querySelector("#aiExcludeButton")
    .addEventListener("click", () => {
      mode = "exclude";

      status.textContent =
        "除外したい場所をタップしてね";
    });

  modal.querySelector("#aiPreviewButton")
    .addEventListener("click", async () => {
      if (!tool) return;

      status.textContent =
        "プレビューを作成中…";

      try {
        const preview = await tool.preview();

        context.clearRect(
          0,
          0,
          canvas.width,
          canvas.height
        );

        context.drawImage(
          preview,
          0,
          0,
          canvas.width,
          canvas.height
        );

        status.textContent =
          "プレビューできたよ";

      } catch (error) {
        console.error(error);

        status.textContent =
          "プレビューに失敗しました";
      }
    });

  modal.querySelector("#aiAcceptButton")
    .addEventListener("click", async () => {
      if (!tool || !source) return;

      const mask = tool.getMask();

      if (!mask) {
        alert("先に切り抜き範囲を選んでね");
        return;
      }

      try {
        const cutout = await tool.preview();

        const part = createPart(state, {
          name: "AI切り抜きパーツ",
          image: cutout,
          x: source.part.x,
          y: source.part.y,
          width: cutout.width,
          height: cutout.height
        });

        if (part) {
          source.part.visible = false;
        }

        state.requestRender?.();

        await closeModal();

        alert("パーツを追加したよ！");

      } catch (error) {
        console.error(error);

        alert("パーツの追加に失敗しました");
      }
    });

  modal.querySelector("#aiCancelButton")
    .addEventListener("click", closeModal);

  console.log("AI Segmentation UI: Ready");
}
