export function createManualCutout(image, points) {
  if (!image) {
    throw new Error("元画像がありません");
  }

  if (!Array.isArray(points) || points.length < 3) {
    throw new Error("3点以上で囲んでね");
  }

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("切り抜き画面を作れません");
  }

  context.save();
  context.beginPath();

  context.moveTo(points[0].x, points[0].y);

  for (let i = 1; i < points.length; i++) {
    context.lineTo(points[i].x, points[i].y);
  }

  context.closePath();
  context.clip();

  context.drawImage(image, 0, 0, width, height);
  context.restore();

  return canvas;
}
