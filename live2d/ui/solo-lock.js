// 選択中だけ動く（ソロ固定）モード
// ONの間、移動・回転・拡大縮小・メッシュ・変形・ブラシ・パラメータ連動は
// 選択中パーツだけに効き、他のパーツは固定される。
// 別パーツをタップした時は選択だけ切り替わり、そのドラッグでは動かない
// （もう一度ドラッグすると新しい選択パーツが動く）。

const STORAGE_KEY = "inochiSoloLock";

export function initializeSoloLock(state) {
  let on = false;
  try {
    on = localStorage.getItem(STORAGE_KEY) === "1";
  } catch (_) { /* 保存できない環境ではOFFのまま */ }
  state.soloLock = on;

  const toast = message => {
    if (state.partSelectToast) { state.partSelectToast(message); return; }
    const el = document.createElement("div");
    el.textContent = message;
    el.style.cssText =
      "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);" +
      "background:rgba(40,30,50,.92);color:#fff;padding:10px 16px;" +
      "border-radius:999px;font-size:14px;z-index:10000;pointer-events:none;" +
      "max-width:88vw;text-align:center";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  };
  state.soloLockToast = toast;

  let tries = 0;
  const addButton = () => {
    if (document.getElementById("soloLockButton")) return;
    const grid = document.querySelector(".tool-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButton, 300);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.id = "soloLockButton";
    button.className = "tool-button solo-lock-button";
    button.title = "ONの間、選択中パーツだけが動き、他は固定されます";
    const render = () => {
      button.textContent = state.soloLock
        ? "🔒 選択中だけ動く：ON"
        : "🔓 選択中だけ動く：OFF";
      button.classList.toggle("active", !!state.soloLock);
      button.setAttribute("aria-pressed", state.soloLock ? "true" : "false");
    };
    button.addEventListener("click", () => {
      state.soloLock = !state.soloLock;
      try {
        localStorage.setItem(STORAGE_KEY, state.soloLock ? "1" : "0");
      } catch (_) { /* 保存できなくても今回だけ有効 */ }
      render();
      const part = (state.parts || []).find(
        p => p.id === state.selectedPartId
      );
      toast(state.soloLock
        ? `🔒 選択中だけ動きます${part ? `（今は「${part.name || "パーツ"}」）` : ""}。他は固定です`
        : "🔓 固定を解除しました");
      state.requestRender?.();
    });
    grid.appendChild(button);
    render();
  };
  addButton();
}
