
const PSD_LIBRARY_URL =
  "https://cdn.jsdelivr.net/npm/ag-psd@31.0.0/+esm";

let psdModulePromise = null;

export async function loadPsdFile(file) {
  if (!file || !file.name.toLowerCase().endsWith(".psd")) {
    throw new Error("PSDファイルを選択してください");
  }

  if (!psdModulePromise) {
    psdModulePromise = import(PSD_LIBRARY_URL).catch(error => {
      psdModulePromise = null;
      throw error;
    });
  }

  const psdModule = await psdModulePromise;
  const buffer = await file.arrayBuffer();

  const psd = psdModule.readPsd(buffer, {
    skipThumbnail: true,
    skipLayerImageData: false,
    useImageData: true
  });

  if (!psd.children || psd.children.length === 0) {
    throw new Error("PSDに読み込めるレイヤーがありません");
  }

  return {
    name: file.name,
    width: psd.width,
    height: psd.height,
    children: psd.children,
    psd
  };
}
