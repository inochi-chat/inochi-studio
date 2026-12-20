// メッシュ点（白い丸の束）の表示切替
// 既定は「自動」: メッシュ／変形ツールの時だけ、選択中パーツの点を表示する。
// ボタンを押すたびに 自動 → 常に表示 → 非表示 と切り替わり、設定は保存される。

const STORAGE_KEY = "inochiMeshPointsMode";
const MODES = ["auto", "always", "never"];
const LABELS = {
  auto: "👁 メッシュ点：自動",
  always: "👁 メッシュ点：表示",
  never: "🙈 メッシュ点：非表示"
};

export function initializeMeshPoints(state) {
  let mode = "auto";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (MODES.includes(saved)) mode = saved;
  } catch (_) { /* 保存できない環境では自動のまま */ }

  state.meshPointsMode = mode;

  let tries = 0;
  const addButton = () => {
    if (document.getElementById("meshPointsButton")) return;
    const grid = document.querySelector(".tool-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButton, 300);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.id = "meshPointsButton";
    button.className = "tool-button mesh-points-button";
    button.title = "メッシュの白い点の表示を切り替えます（自動／表示／非表示）";
    const render = () => {
      button.textContent = LABELS[state.meshPointsMode] || LABELS.auto;
      button.classList.toggle("active", state.meshPointsMode === "always");
    };
    button.addEventListener("click", () => {
      const index = MODES.indexOf(state.meshPointsMode);
      state.meshPointsMode = MODES[(index + 1) % MODES.length];
      try {
        localStorage.setItem(STORAGE_KEY, state.meshPointsMode);
      } catch (_) { /* 保存できなくても今回だけ有効 */ }
      render();
      state.requestRender?.();
    });
    render();
    grid.appendChild(button);
  };
  addButton();
}
