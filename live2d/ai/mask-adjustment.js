
export function adjustSelectionMask(image, originalMask, amount = 0) {
  if (!image || !originalMask) {
    throw new Error("画像または選択範囲がありません");
  }

  const width = originalMask.width;
  const height = originalMask.height;

  const sourceContext = originalMask.getContext("2d", {
    willReadFrequently: true
  });

  const maskData = sourceContext.getImageData(
    0, 0, width, height
  );

  const steps = Math.min(10, Math.abs(Math.round(amount)));
  const expand = amount > 0;

  for (let step = 0; step < steps; step++) {
    const input = maskData.data;
    const output = new Uint8ClampedArray(input);

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const index = (y * width + x) * 4;

        const neighbors = [
          index,
          index - 4,
          index + 4,
          index - width * 4,
          index + width * 4
        ];

        if (expand) {
          if (neighbors.some(i => input[i + 3] > 0)) {
            output[index + 3] = 255;
          }
        } else {
          if (neighbors.some(i => input[i + 3] === 0)) {
            output[index + 3] = 0;
          }
        }
      }
    }

    maskData.data.set(output);
  }

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = width;
  maskCanvas.height = height;

  const maskContext = maskCanvas.getContext("2d");
  maskContext.putImageData(maskData, 0, 0);

  const cutoutCanvas = document.createElement("canvas");
  cutoutCanvas.width = width;
  cutoutCanvas.height = height;

  const cutoutContext = cutoutCanvas.getContext("2d");
  cutoutContext.drawImage(image, 0, 0, width, height);

  cutoutContext.globalCompositeOperation = "destination-in";
  cutoutContext.drawImage(maskCanvas, 0, 0);
  cutoutContext.globalCompositeOperation = "source-over";

  return {
    maskCanvas,
    cutoutCanvas
  };
}

export function smoothSelectionMask(image, originalMask, amount = 0) {
  if (!image || !originalMask) {
    throw new Error("画像または選択範囲がありません");
  }

  const width = originalMask.width;
  const height = originalMask.height;

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = width;
  maskCanvas.height = height;

  const maskContext = maskCanvas.getContext("2d");

  maskContext.filter = `blur(${Math.max(0, amount)}px)`;
  maskContext.drawImage(originalMask, 0, 0);
  maskContext.filter = "none";

  const cutoutCanvas = document.createElement("canvas");
  cutoutCanvas.width = width;
  cutoutCanvas.height = height;

  const cutoutContext = cutoutCanvas.getContext("2d");
  cutoutContext.drawImage(image, 0, 0, width, height);

  cutoutContext.globalCompositeOperation = "destination-in";
  cutoutContext.drawImage(maskCanvas, 0, 0);
  cutoutContext.globalCompositeOperation = "source-over";

  return {
    maskCanvas,
    cutoutCanvas
  };
}
