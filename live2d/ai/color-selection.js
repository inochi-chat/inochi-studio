
export function createColorSelection(
  image,
  x,
  y,
  tolerance = 36
) {
  if (!image) {
    throw new Error("画像がありません");
  }

  const originalWidth =
    image.naturalWidth || image.width;

  const originalHeight =
    image.naturalHeight || image.height;

  if (!originalWidth || !originalHeight) {
    throw new Error("画像サイズを取得できません");
  }

  const maxSide = 1200;
  const scale = Math.min(
    1,
    maxSide / Math.max(originalWidth, originalHeight)
  );

  const width = Math.max(
    1,
    Math.round(originalWidth * scale)
  );

  const height = Math.max(
    1,
    Math.round(originalHeight * scale)
  );

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;

  const sourceContext = sourceCanvas.getContext("2d", {
    willReadFrequently: true
  });

  if (!sourceContext) {
    throw new Error("画像を読み込めません");
  }

  sourceContext.drawImage(
    image,
    0,
    0,
    width,
    height
  );

  const imageData = sourceContext.getImageData(
    0,
    0,
    width,
    height
  );

  const pixels = imageData.data;
  const total = width * height;

  const seedX = Math.floor(x * scale);
  const seedY = Math.floor(y * scale);

  if (
    seedX < 0 ||
    seedY < 0 ||
    seedX >= width ||
    seedY >= height
  ) {
    throw new Error("画像の範囲外です");
  }

  const seedIndex = (seedY * width + seedX) * 4;

  const seedR = pixels[seedIndex];
  const seedG = pixels[seedIndex + 1];
  const seedB = pixels[seedIndex + 2];
  const seedA = pixels[seedIndex + 3];

  if (seedA < 16) {
    throw new Error("透明な場所は選択できません");
  }

  const threshold = tolerance * tolerance * 3;

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  let head = 0;
  let tail = 0;

  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;

  const maskContext = mask.getContext("2d");

  if (!maskContext) {
    throw new Error("選択範囲を作れません");
  }

  const maskData = maskContext.createImageData(
    width,
    height
  );

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  function matches(index) {
    const p = index * 4;

    if (pixels[p + 3] < 16) {
      return false;
    }

    const dr = pixels[p] - seedR;
    const dg = pixels[p + 1] - seedG;
    const db = pixels[p + 2] - seedB;

    const da = pixels[p + 3] - seedA;

    return (
      dr * dr +
      dg * dg +
      db * db <= threshold &&
      Math.abs(da) <= tolerance * 2
    );
  }

  function addPixel(index) {
    if (visited[index]) return;
    if (!matches(index)) return;

    visited[index] = 1;
    queue[tail++] = index;
  }

  const seed = seedY * width + seedX;
  addPixel(seed);

  while (head < tail) {
    const index = queue[head++];

    const px = index % width;
    const py = Math.floor(index / width);

    const p = index * 4;

    maskData.data[p] = 255;
    maskData.data[p + 1] = 255;
    maskData.data[p + 2] = 255;
    maskData.data[p + 3] = 255;

    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);

    if (px > 0) {
      addPixel(index - 1);
    }

    if (px < width - 1) {
      addPixel(index + 1);
    }

    if (py > 0) {
      addPixel(index - width);
    }

    if (py < height - 1) {
      addPixel(index + width);
    }
  }

  if (tail === 0) {
    throw new Error("選択できる範囲がありません");
  }

  maskContext.putImageData(maskData, 0, 0);

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = originalWidth;
  maskCanvas.height = originalHeight;

  const maskOutputContext = maskCanvas.getContext("2d");

  if (!maskOutputContext) {
    throw new Error("選択マスクを作れません");
  }

  maskOutputContext.imageSmoothingEnabled = false;
  maskOutputContext.drawImage(
    mask,
    0,
    0,
    originalWidth,
    originalHeight
  );

  const cutoutCanvas = document.createElement("canvas");
  cutoutCanvas.width = originalWidth;
  cutoutCanvas.height = originalHeight;

  const cutoutContext = cutoutCanvas.getContext("2d");

  if (!cutoutContext) {
    throw new Error("切り抜き画像を作れません");
  }

  cutoutContext.drawImage(
    image,
    0,
    0,
    originalWidth,
    originalHeight
  );

  cutoutContext.globalCompositeOperation =
    "destination-in";

  cutoutContext.drawImage(maskCanvas, 0, 0);

  cutoutContext.globalCompositeOperation =
    "source-over";

  return {
    maskCanvas,
    cutoutCanvas,
    selectedPixels: tail,
    bounds: {
      x: Math.round(minX / scale),
      y: Math.round(minY / scale),
      width: Math.round((maxX - minX + 1) / scale),
      height: Math.round((maxY - minY + 1) / scale)
    },
    seedColor: {
      r: seedR,
      g: seedG,
      b: seedB
    }
  };
}
