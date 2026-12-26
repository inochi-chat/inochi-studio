
export function initializeCanvas(state) {
  const canvas = document.getElementById("live2dCanvas");

  if (!canvas) {
    throw new Error("Live2D canvas element was not found.");
  }

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Could not create 2D canvas context.");
  }

  state.canvas = canvas;
  state.context = context;

  // キャンバスのサイズを調整
  resizeCanvas(state);

  // ウィンドウサイズ変更時に再調整
  window.addEventListener("resize", () => {
    resizeCanvas(state);
  });

  // キャンバス領域のサイズ変更にも対応
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(() => {
      resizeCanvas(state);
    });

    observer.observe(canvas);

    state.canvasResizeObserver = observer;
  }

  console.log("Canvas Manager: Ready");

  return canvas;
}

export function resizeCanvas(state) {
  const canvas = state.canvas;

  if (!canvas) {
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;

  if (
    state.canvasWidth === rect.width &&
    state.canvasHeight === rect.height &&
    canvas.width === Math.max(1, Math.round(rect.width * pixelRatio)) &&
    canvas.height === Math.max(1, Math.round(rect.height * pixelRatio))
  ) {
    return;
  }

  const width = Math.max(1, Math.round(rect.width * pixelRatio));
  const height = Math.max(1, Math.round(rect.height * pixelRatio));

  // 表示サイズに合わせて内部解像度を設定
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  // 高解像度ディスプレイに対応
  state.context.setTransform(
    pixelRatio,
    0,
    0,
    pixelRatio,
    0,
    0
  );

  state.canvasWidth = rect.width;
  state.canvasHeight = rect.height;

  // canvas.width/height への代入で描画内容は消去される。
  // サイズが実際に変わったときは必ず描き直す（ドロワー開閉で
  // 最後のリサイズ後に描画が来ずモデルが消える問題の修正）。
  // 最終的な state.requestRender（main.js）は rAF で1フレームに
  // 集約されるので、連続リサイズでも最後のサイズで描かれる。
  // カメラは触らない。
  requestRenderAfterResize(state);
}

// 初期化中は state.requestRender がまだ定義されていないことがある
// （initializeCanvas は editor-init / main の定義より先に走る）。
// その場合は定義されるまで rAF で待ってから描き直す。
// 上限を付けて、初期化失敗時に無限に回らないようにする。
function requestRenderAfterResize(state) {
  if (typeof state.requestRender === "function") {
    state.resizeRenderAttemptsLeft = 0;
    state.requestRender();
    return;
  }

  // 待機中に再度リサイズされたら期限を延ばす。最後のリサイズから
  // 120フレーム以内に定義されれば、必ず最終サイズで描き直す。
  // リサイズが止まれば120フレームで打ち切るので無限には回らない。
  state.resizeRenderAttemptsLeft = 120;

  if (state.resizeRenderPending) {
    return;
  }

  state.resizeRenderPending = true;

  const tick = () => {
    state.resizeRenderPending = false;

    if (typeof state.requestRender === "function") {
      state.resizeRenderAttemptsLeft = 0;
      state.requestRender();
      return;
    }

    state.resizeRenderAttemptsLeft -= 1;

    if (state.resizeRenderAttemptsLeft <= 0) {
      return;
    }

    state.resizeRenderPending = true;
    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}
