
import { loadImageFile } from "../assets/image-loader.js";
import { registerImage } from "../assets/image-manager.js";
import { createPart } from "../parts/part-manager.js";

export function initializeImageImportUI(state) {
  const input = document.createElement("input");

  input.type = "file";
  input.accept = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
  input.multiple = true;
  input.hidden = true;

  document.body.appendChild(input);

  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);

    for (const file of files) {
      try {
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
        console.error("画像の読み込みに失敗:", error);
      }
    }

    input.value = "";

    const emptyMessage = document.getElementById("canvasEmpty");

    if (state.parts.length > 0 && emptyMessage) {
      emptyMessage.style.display = "none";
    }

    state.requestRender?.();
  });

  state.openImagePicker = () => {
    input.click();
  };

  return input;
}
