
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
    { label: "ツール欄の表示切替", control: "hide-tools" },
    { label: "設定欄の表示切替", control: "hide-properties" },
    { label: "集中表示の切替", control: "workspace-focus" }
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
    { label: "再生・一時停止", target: "playButton" },
    { label: "停止", target: "stopButton" },
    { label: "キーフレームを追加", target: "addKeyframeButton" },
    { label: "キーフレームを複製", target: "duplicateKeyframeButton" },
    { label: "キーフレームをコピー", target: "copyKeyframeButton" },
    { label: "キーフレームを貼り付け", target: "pasteKeyframeButton" },
    { label: "キーフレームを削除", target: "deleteKeyframeButton" }
  ],

  help: [
    {
      label: "操作について",
      message: "各メニューから編集機能を呼び出せるよ！"
    }
  ]
};

export function initializeEditorMenu() {
  const menuButtons = document.querySelectorAll(
    ".editor-menu button[data-menu]"
  );

  const dropdown = document.getElementById("menuDropdown");

  if (!dropdown || menuButtons.length === 0) {
    console.warn("エディターメニューを初期化できませんでした");
    return;
  }

  let activeMenu = null;

  Object.assign(dropdown.style, {
    position: "fixed",
    zIndex: "99999",
    minWidth: "180px",
    maxWidth: "calc(100vw - 16px)",
    maxHeight: "calc(100vh - 16px)",
    overflowY: "auto",
    overflowX: "hidden",
    boxSizing: "border-box",
    padding: "6px",
    background: "#fff7f9",
    color: "#3a2b32",
    border: "1px solid #f3cdd8",
    borderRadius: "10px",
    boxShadow: "0 5px 20px rgba(0,0,0,0.2)"
  });

  dropdown.hidden = true;
  dropdown.style.display = "none";

  function closeMenu() {
    dropdown.hidden = true;
    dropdown.style.display = "none";
    dropdown.classList.remove("open", "show");

    activeMenu = null;

    menuButtons.forEach(button => {
      button.setAttribute("aria-expanded", "false");
    });
  }

  function showMessage(message) {
    if (typeof window.showAppMessage === "function") {
      window.showAppMessage(message);
    } else {
      alert(message);
    }
  }

  function runMenuItem(item) {
    let target = null;

    if (item.target) {
      target = document.getElementById(item.target);

      if (!target) {
        showMessage(
          `「${item.label}」の操作ボタンが見つかりません。`
        );
        return;
      }

      if (target.disabled) {
        showMessage(
          `「${item.label}」は現在使用できません。`
        );
        return;
      }

      target.click();
      return;
    }

    if (item.tool) {
      target = document.querySelector(
        `.tool-button[data-tool="${item.tool}"]`
      );

      if (!target) {
        showMessage("メッシュツールが見つかりません。");
        return;
      }

      target.click();
      return;
    }

    if (item.control) {
      target = document.querySelector(
        `.workspace-control-button[data-control="${item.control}"]`
      );

      if (!target) {
        showMessage(
          `「${item.label}」の操作ボタンが見つかりません。`
        );
        return;
      }

      target.click();
      return;
    }

    if (item.message) {
      showMessage(item.message);
    }
  }

  function openMenu(button) {
    const menuName = button.dataset.menu;
    const items = menuItems[menuName];

    if (!items) return;

    if (activeMenu === menuName && !dropdown.hidden) {
      closeMenu();
      return;
    }

    activeMenu = menuName;
    dropdown.replaceChildren();

    menuButtons.forEach(menuButton => {
      menuButton.setAttribute(
        "aria-expanded",
        String(menuButton === button)
      );
    });

    // スマホでは左右パネルがドロワー化され、表示切替（control）は
    // 押しても見た目が変わらないため、メニューにも出さない。
    const visibleItems = window.matchMedia("(max-width: 820px)").matches
      ? items.filter(item => !item.control)
      : items;

    visibleItems.forEach(item => {
      const itemButton = document.createElement("button");

      itemButton.type = "button";
      itemButton.textContent = item.label;

      Object.assign(itemButton.style, {
        display: "block",
        width: "100%",
        minHeight: "42px",
        padding: "10px 12px",
        margin: "2px 0",
        boxSizing: "border-box",
        textAlign: "left",
        color: "#3a2b32",
        background: "transparent",
        border: "none",
        borderRadius: "7px",
        fontSize: "14px",
        touchAction: "manipulation",
        cursor: "pointer"
      });

      itemButton.addEventListener("click", () => {
        closeMenu();
        runMenuItem(item);
      });

      dropdown.appendChild(itemButton);
    });

    const rect = button.getBoundingClientRect();
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;

    dropdown.hidden = false;
    dropdown.style.display = "block";

    const menuWidth = Math.min(220, screenWidth - 16);

    dropdown.style.width = `${menuWidth}px`;

    const left = Math.max(
      8,
      Math.min(rect.left, screenWidth - menuWidth - 8)
    );

    dropdown.style.left = `${left}px`;

    // 画面内に収まるように上下位置を調整
    const menuHeight = dropdown.getBoundingClientRect().height;

    let top = rect.bottom + 5;

    if (top + menuHeight > screenHeight - 8) {
      top = rect.top - menuHeight - 5;
    }

    top = Math.max(
      8,
      Math.min(top, screenHeight - menuHeight - 8)
    );

    dropdown.style.top = `${top}px`;
    dropdown.classList.add("open");
  }

  menuButtons.forEach(button => {
    button.setAttribute("aria-haspopup", "true");
    button.setAttribute("aria-expanded", "false");

    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();

      openMenu(button);
    });
  });

  dropdown.addEventListener("click", event => {
    event.stopPropagation();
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

  window.addEventListener("resize", () => {
    if (!dropdown.hidden) {
      closeMenu();
    }
  });

  console.log("エディターメニュー初期化完了");
}
