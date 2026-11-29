
export function createCutoutCanvas(image, mask) {
  if (!image || !mask) {
    throw new Error("画像またはマスクがありません");
  }

  const width =
    image.naturalWidth || image.width;

  const height =
    image.naturalHeight || image.height;

  if (!width || !height) {
    throw new Error("画像サイズを取得できません");
  }

  // 切り抜き後の画像
  const outputCanvas =
    document.createElement("canvas");

  outputCanvas.width = width;
  outputCanvas.height = height;

  const outputContext =
    outputCanvas.getContext("2d");

  if (!outputContext) {
    throw new Error("描画領域を作成できません");
  }

  outputContext.drawImage(
    image,
    0,
    0,
    width,
    height
  );

  // AIマスクを小さいサイズのまま調整
  const maskCanvas =
    document.createElement("canvas");

  maskCanvas.width = mask.width;
  maskCanvas.height = mask.height;

  const maskContext =
    maskCanvas.getContext("2d");

  if (!maskContext) {
    throw new Error("マスク領域を作成できません");
  }

  maskContext.putImageData(mask, 0, 0);

  // 境界の薄いノイズを抑え、輪郭を整える
  const maskData =
    maskContext.getImageData(
      0,
      0,
      mask.width,
      mask.height
    );

  const pixels = maskData.data;

  const lower = 18;
  const upper = 220;

  for (let i = 3; i < pixels.length; i += 4) {
    let alpha = pixels[i] / 255;

    alpha = Math.max(
      0,
      Math.min(
        1,
        (alpha * 255 - lower) / (upper - lower)
      )
    );

    // なめらかな境界に調整
    alpha = alpha * alpha * (3 - 2 * alpha);

    pixels[i] = Math.round(alpha * 255);
  }

  maskContext.putImageData(maskData, 0, 0);

  // マスクを元画像のサイズに拡大
  const scaledMask =
    document.createElement("canvas");

  scaledMask.width = width;
  scaledMask.height = height;

  const scaledContext =
    scaledMask.getContext("2d");

  if (!scaledContext) {
    throw new Error("マスク拡大に失敗しました");
  }

  scaledContext.imageSmoothingEnabled = true;

  scaledContext.drawImage(
    maskCanvas,
    0,
    0,
    width,
    height
  );

  // マスクの形に合わせて背景を透明化
  outputContext.globalCompositeOperation =
    "destination-in";

  outputContext.drawImage(
    scaledMask,
    0,
    0
  );

  outputContext.globalCompositeOperation =
    "source-over";

  return outputCanvas;
}
