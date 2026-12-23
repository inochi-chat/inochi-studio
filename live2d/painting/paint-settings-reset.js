
import {
  setPaintSettings,
  setSymmetrySettings
} from "./paint-manager.js";

export function initializePaintSettingsReset(state) {
  const panel = document.getElementById("paintSettings");

  if (!panel || panel.querySelector("#resetAllPaintSettings")) {
    return;
  }

  const section = document.createElement("div");
  section.className = "paint-control";

  section.innerHTML = `
    <div class="paint-label">設定の初期化</div>

    <button
      type="button"
      id="resetAllPaintSettings"
      class="paint-action-button"
      style="width:100%;"
    >
      ↺ ペイント設定を初期値に戻す
    </button>

    <div class="paint-help">
      色・太さ・不透明度・筆圧・対称編集などを初期化します。
      描いた線とマイパレットは消えません。
    </div>
  `;

  const title = panel.querySelector(".panel-title");

  if (title) {
    title.after(section);
  } else {
    panel.prepend(section);
  }

  const resetButton = section.querySelector(
    "#resetAllPaintSettings"
  );

  resetButton.addEventListener("click", () => {
    if (!confirm("ペイント設定を初期値に戻しますか？")) {
      return;
    }

    // ブラシ設定を初期化
    setPaintSettings(state, {
      color: "#ff6699",
      size: 12,
      opacity: 1,
      eraser: false,
      smoothing: 0.35,
      taper: 0.35,
      brushShape: "round",
      pressureSensitivity: 1
    });

    // 選択中パーツを取得
    const part = state.parts?.find(
      item => item.id === state.selectedPartId
    );

    const image = part?.image;

    // パーツ画像のサイズを優先
    const width =
      image?.naturalWidth ||
      image?.width ||
      state.canvasWidth ||
      0;

    const height =
      image?.naturalHeight ||
      image?.height ||
      state.canvasHeight ||
      0;

    // 対称編集設定を初期化
    setSymmetrySettings(state, {
      horizontal: false,
      vertical: false,
      showGuides: true,
      centerX: width / 2,
      centerY: height / 2
    });

    // バケツ設定を初期化
    state.fillTolerance = 32;
    state.fillExpand = 1;

    // 表示を更新
    state.refreshPaintUI?.();
    state.refreshSymmetryUI?.();
    state.requestRender?.();

    console.log("Paint Settings: Reset");
  });

  console.log("Paint Settings Reset: Ready");
}
