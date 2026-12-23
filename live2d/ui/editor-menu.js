
const menuItems = {
  file: [
    { label: "画像を読み込む", target: "importImageButton" },
    { label: "保存", target: "saveButton" },
    { label: "プロジェクト読み込み", target: "loadProjectButton" },
    { label: "書き出し", target: "exportButton" }
  ],
  edit: [
    { label: "元に戻す", target: "undoButton" },
    { label: "やり直す", target: "redoButton" }
  ],
  view: [
    { label: "拡大", target: "zoomInButton" },
    { label: "縮小", target: "zoomOutButton" },
    { label: "全体表示", target: "fitCanvasButton" },
    { label: "ツール欄の表示切替", action: "hide-tools" },
    { label: "設定欄の表示切替", action: "hide-properties" },
    { label: "集中表示の切替", action: "workspace-focus" }
  ],
  model: [
    { label: "パーツを追加", target: "addPartButton" },
    { label: "パラメータを追加", target: "addParameterButton" },
    { label: "デフォーマを追加", target: "addDeformerButton" }
  ],
  mesh: [
    { label: "メッシュツール", tool: "mesh" },
    { label: "三角形を追加", target: "addTriangleButton" },
    { label: "三角形を削除", target: "deleteTriangleButton" }
  ],
  animation: [
    { label: "アニメーション作成", target: "newAnimationButton" },
    { label: "再生", target: "playButton" },
    { label: "停止", target: "stopButton" },
    { label: "キーフレームを追加", target: "addKeyframeButton" },
    { label: "キーフレームを複製", target: "duplicateKeyframeButton" },
    { label: "キーフレームをコピー", target: "copyKeyframeButton" },
    { label: "キーフレームを貼り付け", target: "pasteKeyframeButton" },
    { label: "キーフレームを削除", target: "deleteKeyframeButton" }
  ],
  help: [
    { label: "操作について", message: "各メニューから機能を呼び出せるよ！" }
  ]
};

export function initializeEditorMenu() {
  const menuButtons = document.querySelectorAll(
    ".editor-menu button[data-menu]"
  );

  const dropdown = document.getElementById("menuDropdown");

  if (!dropdown) return;

  dropdown.hidden = true;

  Object.assign(dropdown.style, {
    position: "fixed",
    zIndex: "9999",
    minWidth: "180px",
    maxWidth: "calc(100vw - 16px)",
    maxHeight: "70vh",
    overflowY: "auto",
    padding: "6px",
    background: "#252535",
    border: "1px solid #666",
    borderRadius: "8px",
    boxShadow: "0 5px 20px rgba(0,0,0,0.35)"
  });

  let activeMenu = null;

  function closeMenu() {
    dropdown.hidden = true;
    dropdown.classList.remove("open", "show");
    dropdown.style.display = "none";
    activeMenu = null;
  }

  menuButtons.forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();

      const menuName = button.dataset.menu;

      if (activeMenu === menuName && !dropdown.hidden) {
        closeMenu();
        return;
      }

      activeMenu = menuName;
      dropdown.replaceChildren();

      const items = menuItems[menuName] || [];

      items.forEach(item => {
        const itemButton = document.createElement("button");

        itemButton.type = "button";
        itemButton.textContent = item.label;

        Object.assign(itemButton.style, {
          display: "block",
          width: "100%",
          minHeight: "40px",
          padding: "10px",
          margin: "2px 0",
          textAlign: "left",
          color: "#fff",
          background: "transparent",
          border: "none",
          borderRadius: "5px",
          fontSize: "14px"
        });

        itemButton.addEventListener("click", () => {
          if (item.target) {
            document.getElementById(item.target)?.click();
          }

          if (item.tool) {
            document.querySelector(
              `.tool-button[data-tool="${item.tool}"]`
            )?.click();
          }

          if (item.action) {
            const actions = [
              "hide-tools",
              "hide-properties",
              "workspace-focus"
            ];

            const index = actions.indexOf(item.action);

            if (index !== -1) {
             document
               .querySelectorAll(".workspace-control-button")[index]
               ?.click();
            }
          }

          if (item.message) {
            alert(item.message);
          }

          closeMenu();
        });

        dropdown.appendChild(itemButton);
      });

      const rect = button.getBoundingClientRect();

      dropdown.style.left =
        Math.max(8, Math.min(rect.left, window.innerWidth - 200)) + "px";

      dropdown.style.top = rect.bottom + "px";
      dropdown.hidden = false;
      dropdown.classList.add("open");
      dropdown.style.display = "block";
    });
  });

  document.addEventListener("click", event => {
    if (
      !dropdown.contains(event.target) &&
      !event.target.closest(".editor-menu")
    ) {
      closeMenu();
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });
}
