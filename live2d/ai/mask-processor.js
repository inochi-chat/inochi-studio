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

  // 元画像を描くキャンバス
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

  // AIマスクを描くキャンバス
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

  // マスクの形に合わせて背景を透明化
  outputContext.globalCompositeOperation =
    "destination-in";

  outputContext.imageSmoothingEnabled = true;

  outputContext.drawImage(
    maskCanvas,
    0,
    0,
    width,
    height
  );

  outputContext.globalCompositeOperation =
    "source-over";

  return outputCanvas;
}
