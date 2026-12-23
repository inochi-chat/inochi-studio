
import {
  setPaintSettings,
  setSymmetrySettings
} from "./paint-manager.js";

export function initializePaintSettingsReset(state) {
  const panel = document.getElementById("paintSettings");

  if (!panel) {
    console.warn("Paint Reset: 設定パネルがありません");
    return;
  }

  if (panel.querySelector("#resetAllPaintSettings")) {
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
      style="width:100%; min-height:46px;"
    >
      ↺ ペイント設定を初期値に戻す
    </button>

    <div
      id="paintResetStatus"
      class="paint-help"
      role="status"
      aria-live="polite"
    >
      描いた線とマイパレットは消えません。
    </div>
  `;

  const title = panel.querySelector(".panel-title");

  if (title) {
    title.after(section);
  } else {
    panel.appendChild(section);
  }

  const button = section.querySelector(
    "#resetAllPaintSettings"
  );

  const status = section.querySelector(
    "#paintResetStatus"
  );

  button.addEventListener("click", () => {
    try {
      button.disabled = true;
      status.textContent = "設定を初期化しています...";

      const paintResult = setPaintSettings(state, {
        color: "#ff6699",
        size: 12,
        opacity: 1,
        eraser: false,
        smoothing: 0.35,
        taper: 0.35,
        brushShape: "round",
        pressureSensitivity: 1
      });

      if (!paintResult) {
        throw new Error("ブラシ設定を初期化できませんでした");
      }

      const part = state.parts?.find(
        item => item.id === state.selectedPartId
      );

      const image = part?.image;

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

      setSymmetrySettings(state, {
        horizontal: false,
        vertical: false,
        showGuides: true,
        centerX: width / 2,
        centerY: height / 2
      });

      state.fillTolerance = 32;
      state.fillExpand = 1;

      state.refreshPaintUI?.();
      state.refreshSymmetryUI?.();
      state.requestRender?.();

      status.textContent = "✓ ペイント設定を初期値に戻しました。";
      status.style.color = "#8ee6ad";

      console.log("Paint Settings Reset: Success");

    } catch (error) {
      console.error("Paint Settings Reset Error:", error);

      status.textContent =
        "初期化に失敗しました: " + error.message;

      status.style.color = "#ff8b9b";

    } finally {
      button.disabled = false;
    }
  });

  console.log("Paint Settings Reset: Ready");
}
