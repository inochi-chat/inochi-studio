
const STORAGE_KEY = "inochi-tool-box";
const MOBILE = "(max-width: 820px)";

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export function initializeTopBar(state) {
  if (document.getElementById("mobileTopBar")) return;

  const mq = window.matchMedia(MOBILE);

  const toolSection = document.querySelector(
    ".left-panel .panel-section .tool-grid"
  )?.closest(".panel-section");

  const leftPanel = document.querySelector(".left-panel");

  if (!toolSection || !leftPanel) return;

  toolSection.id = "toolSection";

  // =====================================
  // 上部ナビゲーション
  // =====================================

  const bar = document.createElement("nav");
  bar.id = "mobileTopBar";
  bar.className = "mobile-top-bar";

  bar.innerHTML = `
    <button type="button" data-top="canvas" class="active">
      キャンバス
    </button>
    <button type="button" data-top="tools">ツール</button>
    <button type="button" data-top="parts">パーツ</button>
    <button type="button" data-top="settings">設定</button>
    <button type="button" data-top="timeline">タイムライン</button>
    <button type="button" data-top="undo" aria-label="戻す">↶</button>
    <button type="button" data-top="redo" aria-label="やり直し">↷</button>
  `;

  const guide = document.getElementById("guideBar");
  const menu = document.querySelector(".editor-menu");

  if (guide) {
    guide.after(bar);
  } else if (menu) {
    menu.after(bar);
  } else {
    document.body.prepend(bar);
  }

  // =====================================
  // フローティングツール箱
  // =====================================

  const box = document.createElement("section");
  box.id = "toolBox";
  box.className = "tool-box";

  box.innerHTML = `
    <div class="tool-box-header" title="ドラッグで移動">
      <span class="tool-box-grip">⠿</span>
      <span class="tool-box-title">ツール</span>
      <button type="button" class="tool-box-reset"
        title="位置と大きさを戻す">位置リセット</button>
      <button type="button" class="tool-box-collapse"
        aria-label="折りたたむ">－</button>
    </div>

    <div class="tool-box-body"></div>

    <div class="tool-box-resize"
      title="ドラッグでサイズ変更"></div>
  `;

  document.body.appendChild(box);

  const boxBody = box.querySelector(".tool-box-body");
  const header = box.querySelector(".tool-box-header");
  const collapseBtn = box.querySelector(".tool-box-collapse");
  const resizeHandle = box.querySelector(".tool-box-resize");
  const resetBtn = box.querySelector(".tool-box-reset");

  const saved = loadSaved();

  let boxState = {
    x: Number.isFinite(saved.x) ? saved.x : 8,
    y: Number.isFinite(saved.y) ? saved.y : null,
    w: Number.isFinite(saved.w) ? saved.w : 248,
    h: Number.isFinite(saved.h) ? saved.h : null,
    collapsed: !!saved.collapsed,
    hidden: saved.hidden !== undefined ? !!saved.hidden : true
  };

  // =====================================
  // 保存
  // =====================================

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(boxState)
      );
    } catch (error) {
      console.warn("ツール箱の状態を保存できませんでした", error);
    }
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, Math.max(min, max)));
  }

  function defaultTop() {
    // 下部ナビ（bar）の下ではなく、ヘッダー＋メニュー行の下に出す
    const menu = document.querySelector(".editor-menu");
    const header = document.querySelector(".editor-header");
    const anchor = menu && menu.offsetParent !== null ? menu : header;
    const bottom = anchor ? anchor.getBoundingClientRect().bottom : 110;
    return Math.round(bottom + 6);
  }

  // =====================================
  // 位置・サイズ調整
  // =====================================

  function clampBox() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    boxState.w = clamp(boxState.w, 168, vw - 8);

    if (boxState.h !== null) {
      boxState.h = clamp(boxState.h, 120, vh - 8);
    }

    boxState.x = clamp(boxState.x, 0, vw - boxState.w);

    if (boxState.y !== null) {
      // 下部ナビの上に、ツールが押せる高さを残して収める
      const maxTop = Math.max(0, vh - 76 - 180);
      if (boxState.y > maxTop) boxState.y = null;
      else boxState.y = clamp(boxState.y, 0, maxTop);
    }
  }

  // =====================================
  // 上部バーの状態更新
  // =====================================

  function syncBar() {
    const tab = state.getMobileTab?.() || "canvas";

    bar.querySelectorAll("button[data-top]").forEach(button => {
      const name = button.dataset.top;

      let active = false;

      if (name === "tools") {
        active = !boxState.hidden && mq.matches;
      } else if (name === "parts") {
        active = tab === "tools";
      } else if (name === "canvas") {
        active = tab === "canvas" && boxState.hidden;
      } else {
        active = tab === name;
      }

      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  // =====================================
  // ツール箱の表示更新
  // =====================================

  function applyBox() {
    clampBox();

    box.style.left = `${boxState.x}px`;
    box.style.top = `${boxState.y ?? defaultTop()}px`;
    box.style.width = `${boxState.w}px`;

    box.style.height = boxState.h !== null
      ? `${boxState.h}px`
      : "";

    box.classList.toggle("collapsed", boxState.collapsed);

    box.classList.toggle(
      "hidden",
      boxState.hidden || !mq.matches
    );

    collapseBtn.textContent = boxState.collapsed ? "＋" : "－";

    syncBar();
  }

  // =====================================
  // ツール欄の移動
  // =====================================

  function placeToolSection() {
    // サイドパネル表示中はツール欄の置き場所をそちらに任せる
    if (document.body.classList.contains("side-panels-on")) return;

    if (mq.matches) {
      if (toolSection.parentElement !== boxBody) {
        boxBody.appendChild(toolSection);
      }
    } else {
      if (toolSection.parentElement !== leftPanel) {
        leftPanel.prepend(toolSection);
      }

      boxState.hidden = true;
    }

    applyBox();
  }

  // =====================================
  // タブ操作
  // =====================================

  function showToolBox() {
    // サイドパネル表示中はツールカテゴリを開く
    if (document.body.classList.contains("side-panels-on")) {
      state.openSidePanel?.("tools");
      return;
    }

    boxState.hidden = false;
    boxState.collapsed = false;
    // 画面外に保存された位置は初期位置に戻す
    if (boxState.y !== null && boxState.y > window.innerHeight - 256) {
      boxState.y = null;
    }

    state.setMobileTab?.("canvas");

    persist();
    applyBox();
  }

  function hideToolBox() {
    boxState.hidden = true;

    persist();
    applyBox();
  }

  function selectTab(name) {
    if (name === "tools") {
      showToolBox();
      return;
    }

    if (name === "parts") {
      hideToolBox();
      state.setMobileTab?.("tools");
      syncBar();
      return;
    }

    if (name === "canvas") {
      hideToolBox();
      state.setMobileTab?.("canvas");
      syncBar();
      return;
    }

    hideToolBox();

    const current = state.getMobileTab?.();

    state.setMobileTab?.(
      current === name ? "canvas" : name
    );

    syncBar();
  }

  // =====================================
  // タブ状態の同期
  // =====================================

  document.addEventListener("inochi:mobile-tab", () => {
    syncBar();
    applyBox();
  });

  // =====================================
  // 上部バーのクリック
  // =====================================

  bar.addEventListener("click", event => {
    const button = event.target.closest("button[data-top]");

    if (!button) return;

    const name = button.dataset.top;

    if (name === "undo") {
      document.getElementById("undoButton")?.click();
      return;
    }

    if (name === "redo") {
      document.getElementById("redoButton")?.click();
      return;
    }

    if (name === "tools") {
      if (boxState.hidden) {
        showToolBox();
      } else {
        hideToolBox();
      }

      return;
    }

    selectTab(name);
  });

  // =====================================
  // ツール箱のドラッグ移動
  // =====================================

  let dragPointerId = null;

  header.addEventListener("pointerdown", event => {
    if (!mq.matches) return;
    if (event.target.closest("button")) return;

    event.preventDefault();

    dragPointerId = event.pointerId;

    const rect = box.getBoundingClientRect();

    const startX = event.clientX - rect.left;
    const startY = event.clientY - rect.top;

    try {
      header.setPointerCapture(event.pointerId);
    } catch {
      dragPointerId = null;
      return;
    }

    function move(e) {
      if (dragPointerId !== e.pointerId) return;

      boxState.x = e.clientX - startX;
      boxState.y = e.clientY - startY;

      applyBox();
    }

    function release(e) {
      if (dragPointerId !== e.pointerId) return;

      dragPointerId = null;

      try {
        if (header.hasPointerCapture(e.pointerId)) {
          header.releasePointerCapture(e.pointerId);
        }
      } catch {
        // 既に解放されている場合
      }

      header.removeEventListener("pointermove", move);
      header.removeEventListener("pointerup", release);
      header.removeEventListener("pointercancel", release);

      persist();
    }

    header.addEventListener("pointermove", move);
    header.addEventListener("pointerup", release);
    header.addEventListener("pointercancel", release);
  });

  // =====================================
  // ツール箱のサイズ変更
  // =====================================

  let resizePointerId = null;

  resizeHandle.addEventListener("pointerdown", event => {
    if (!mq.matches) return;

    event.preventDefault();
    event.stopPropagation();

    resizePointerId = event.pointerId;

    const startW = box.offsetWidth;
    const startH = box.offsetHeight;
    const startX = event.clientX;
    const startY = event.clientY;

    try {
      resizeHandle.setPointerCapture(event.pointerId);
    } catch {
      resizePointerId = null;
      return;
    }

    function move(e) {
      if (resizePointerId !== e.pointerId) return;

      boxState.w = startW + e.clientX - startX;
      boxState.h = startH + e.clientY - startY;
      boxState.collapsed = false;

      applyBox();
    }

    function release(e) {
      if (resizePointerId !== e.pointerId) return;

      resizePointerId = null;

      try {
        if (resizeHandle.hasPointerCapture(e.pointerId)) {
          resizeHandle.releasePointerCapture(e.pointerId);
        }
      } catch {
        // 既に解放されている場合
      }

      resizeHandle.removeEventListener("pointermove", move);
      resizeHandle.removeEventListener("pointerup", release);
      resizeHandle.removeEventListener("pointercancel", release);

      persist();
    }

    resizeHandle.addEventListener("pointermove", move);
    resizeHandle.addEventListener("pointerup", release);
    resizeHandle.addEventListener("pointercancel", release);
  });

  // =====================================
  // 折りたたみ
  // =====================================

  collapseBtn.addEventListener("click", () => {
    boxState.collapsed = !boxState.collapsed;

    persist();
    applyBox();
  });

  // =====================================
  // 位置リセット
  // =====================================

  resetBtn.addEventListener("click", () => {
    boxState = {
      x: 8,
      y: null,
      w: 248,
      h: null,
      collapsed: false,
      hidden: false
    };

    persist();
    applyBox();
  });

  // =====================================
  // 画面サイズ変更
  // =====================================

  window.addEventListener("resize", () => {
    placeToolSection();
  });

  window.addEventListener("orientationchange", () => {
    placeToolSection();
  });

  if (mq.addEventListener) {
    mq.addEventListener("change", placeToolSection);
  } else {
    mq.addListener(placeToolSection);
  }

  // =====================================
  // 初期化
  // =====================================

  placeToolSection();
  syncBar();
}
