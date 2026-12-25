
const SEE_THROUGH_URL =
  "https://huggingface.co/spaces/24yearsold/see-through-demo";

export function initializeSeeThroughUI() {
  const importButton =
    document.getElementById("importImageButton");

  if (!importButton) return;

  const button = document.createElement("button");

  button.type = "button";
  button.textContent = "✨ 高精度AIパーツ分け（See-through）";
  button.className = "wide-button";
  button.style.marginTop = "8px";

  button.addEventListener("click", () => {
    window.open(
      SEE_THROUGH_URL,
      "_blank",
      "noopener,noreferrer"
    );
  });

  const guide = document.createElement("p");
  guide.textContent =
    "画像をAIサイトにアップロード → PSDを保存 → このエディタでPSDを読み込んでね。";

  guide.style.fontSize = "12px";
  guide.style.lineHeight = "1.6";
  guide.style.color = "#aeb5cc";

  importButton.after(button);
  button.after(guide);
  // ✨便利機能グリッドができたらそちらへ移す（部品ペインの奥に埋まらないよう ?v=4600）
  {
    let tries = 0;
    const place = () => {
      const grid = document.querySelector("#featurePack .feature-grid");
      if (!grid) return false;
      button.style.marginTop = "";
      guide.style.gridColumn = "1 / -1";
      grid.append(button, guide);
      return true;
    };
    if (!place()) {
      const timer = setInterval(() => {
        if (place() || ++tries > 40) clearInterval(timer);
      }, 250);
    }
  }
}
