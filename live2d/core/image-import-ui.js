import { loadImageFile } from "../assets/image-loader.js";
import { loadPsdFile } from "../assets/psd-loader.js";
import { registerImage } from "../assets/image-manager.js";
import { createPart } from "../parts/part-manager.js";

// レイヤー名からパーツの種類を判定
function detectPartCategory(name) {
  const text = name.toLowerCase();

  const rules = [
    {
      category: "眉",
      words: ["眉", "eyebrow", "brow"]
    },
    {
      category: "口",
      words: ["口", "mouth", "lip"]
    },
    {
      category: "髪",
      words: [
        "髪",
        "hair",
        "bang",
        "fringe"
      ]
    },
    {
      category: "目",
      words: [
        "目",
        "eye",
        "eyewhite",
        "irides",
        "iris",
        "pupil",
        "eyelash"
      ]
    },
    {
      category: "顔",
      words: [
        "顔",
        "face",
        "skin",
        "nose",
        "ear"
      ]
    },
    {
      category: "服",
      words: [
        "服",
        "cloth",
        "dress",
        "shirt",
        "jacket",
        "handwear",
        "bottomwear",
        "topwear",
        "legwear",
        "footwear",
        "headwear"
      ]
    },
    {
      category: "体",
      words: [
        "体",
        "body",
        "arm",
        "leg",
        "hand",
        "neck",
        "tail"
      ]
    },
    {
      category: "その他",
      words: ["accessory", "装飾", "小物"]
    }
  ];

  for (const rule of rules) {
    if (rule.words.some(word => text.includes(word))) {
      return rule.category;
    }
  }

  return "未分類";
}

function importPsdLayers(state, psdData) {
  let importedCount = 0;

  function walkLayers(
    layers,
    parentVisible = true,
    parentOpacity = 1,
    parentName = ""
  ) {
    for (const layer of layers) {
      const visible =
        parentVisible && !layer.hidden;

      const opacity =
        parentOpacity * (layer.opacity ?? 1);

      const layerName = parentName
        ? `${parentName} / ${layer.name || "レイヤー"}`
        : layer.name || "レイヤー";

      if (layer.children?.length) {
        walkLayers(
          layer.children,
          visible,
          opacity,
          layerName
        );
        continue;
      }

      if (!visible || !layer.canvas) continue;

      const canvas = layer.canvas;

      const imageData = {
        image: canvas,
        name: layerName,
        type: "image/psd-layer",
        width: canvas.width,
        height: canvas.height,
        size: 0
      };

      const registeredImage = registerImage(
        state,
        imageData
      );

      if (!registeredImage) continue;

      const part = createPart(state, {
        name: layerName,
        image: registeredImage.image,
        x: layer.left ?? 0,
        y: layer.top ?? 0,
        width: canvas.width,
        height: canvas.height
      });

      part.opacity = opacity;
      part.category = detectPartCategory(layerName);

      importedCount++;
    }
  }

  walkLayers(psdData.children);

  return importedCount;
}

export function initializeImageImportUI(state) {
  const input = document.createElement("input");

  input.type = "file";
  input.removeAttribute("accept");
  input.multiple = true;
  input.hidden = true;

  document.body.appendChild(input);

  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);

    for (const file of files) {
      try {
        if (file.name.toLowerCase().endsWith(".psd")) {
          const psdData = await loadPsdFile(file);

          const count = importPsdLayers(
            state,
            psdData
          );

          console.log(
            `PSD読み込み完了: ${count}個のレイヤー`
          );

          continue;
        }

        const imageData = await loadImageFile(file);

        const registeredImage = registerImage(
          state,
          imageData
        );

        if (!registeredImage) continue;

        createPart(state, {
          name: file.name,
          image: registeredImage.image,
          x: 0,
          y: 0,
          width: imageData.width,
          height: imageData.height
        });

      } catch (error) {
        console.error(
          "画像・PSDの読み込みに失敗:",
          error
        );
      }
    }

    input.value = "";

    const emptyMessage =
      document.getElementById("canvasEmpty");

    if (state.parts.length > 0 && emptyMessage) {
      emptyMessage.style.display = "none";
    }

    state.refreshPartList?.();
    state.requestRender?.();
  });

  state.openImagePicker = () => {
    input.click();
  };

  return input;
}
