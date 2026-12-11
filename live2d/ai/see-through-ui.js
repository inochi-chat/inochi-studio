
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
}
