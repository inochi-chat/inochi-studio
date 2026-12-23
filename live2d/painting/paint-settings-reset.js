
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
    >↺ ペイント設定を初期値に戻す</button>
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

  section.querySelector("#resetAllPaintSettings")
    .addEventListener("click", () => {
      if (!confirm("ペイント設定を初期値に戻しますか？")) {
        return;
      }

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

      setSymmetrySettings(state, {
        horizontal: false,
        vertical: false,
        showGuides: true,
        centerX: 0,
        centerY: 0
      });

      state.fillTolerance = 32;
      state.fillExpand = 1;

      state.refreshPaintUI?.();
      state.refreshSymmetryUI?.();
      state.requestRender?.();
    });
}
