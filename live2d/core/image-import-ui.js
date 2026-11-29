
import { loadImageFile } from "../assets/image-loader.js";
import { registerImage } from "../assets/image-manager.js";
import { createPart } from "../parts/part-manager.js";

export function initializeImageImportUI(state) {
  const input = document.createElement("input");

  input.type = "file";
  input.accept = "image/png,image/jpeg,image/webp,image/gif";
  input.multiple = true;
  input.hidden = true;

  document.body.appendChild(input);

  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);

    for (const file of files) {
      try {
        const image = await loadImageFile(file);

        const registeredImage = registerImage(state, image);

        if (!registeredImage) continue;

        createPart(state, {
          name: file.name,
          imageId: registeredImage.id,
          x: 0,
          y: 0,
          width: image.width,
          height: image.height
        });
      } catch (error) {
        console.error("画像の読み込みに失敗:", error);
      }
    }

    input.value = "";
    state.requestRender?.();
  });

  state.openImagePicker = () => {
    input.click();
  };

  return input;
}
