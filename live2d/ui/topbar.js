
// =========================
// INOCHI STUDIO
// MOBILE TOP BAR + FLOATING TOOL BOX 3.2
// ・自由移動、サイズ変更
// ・位置とサイズを保存
// ・画面回転、サイズ変更に対応
// ・PCでは元の左パネルへ戻す
// =========================

const STORAGE_KEY = "inochi-tool-box";
const MOBILE = "(max-width: 820px)";

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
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

  // =========================
  // 上バー
  // =========================

  const bar = document.createElement("nav");

  bar.id = "mobileTopBar";
  bar.className = "mobile-top-bar";

  bar.innerHTML = `
    <button type="button" data-top="canvas" class="active">
      キャンバス
    </button>

    <button type="button" data-top="tools">
      ツール
    </button>

    <button type="button" data-top="parts">
      パーツ
    </button>

    <button type="button" data-top="settings">
      設定
    </button>

    <button type="button" data-top="timeline">
      タイムライン
    </button>

    <button type="button" data-top="undo" aria-label="戻す">
      ↶
    </button>

    <button type="button" data-top="redo" aria-label="やり直し">
      ↷
    </button>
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

  // =========================
  // ツール箱
  // =========================

  const box = document.createElement("section");

  box.id = "toolBox";
  box.className = "tool-box";

  box.innerHTML = `
    <div class="tool-box-header" title="ドラッグで移動">
      <span class="tool-box-grip">⠿</span>
      <span class="tool-box-title">ツール</span>

      <button type="button" class="tool-box-reset">
        位置リセット
      </button>

      <button
        type="button"
        class="tool-box-collapse"
        aria-label="折りたたむ"
      >
        －
      </button>
    </div>

    <div class="tool-box-body"></div>

    <div
      class="tool-box-resize"
      title="ドラッグでサイズ変更"
    ></div>
  `;

  document.body.appendChild(box);

  const boxBody = box.querySelector(".tool-box-body");
  const header = box.querySelector(".tool-box-header");
  const resize = box.querySelector(".tool-box-resize");
  const collapseBtn = box.querySelector(".tool-box-collapse");
  const resetBtn = box.querySelector(".tool-box-reset");

  // =========================
  // 保存データ
  // =========================

  const saved = loadSaved();

  let boxState = {
    x: Number.isFinite(saved.x) ? saved.x : 8,
    y: Number.isFinite(saved.y) ? saved.y : null,
    w: Number.isFinite(saved.w) ? saved.w : 248,
    h: Number.isFinite(saved.h) ? saved.h : null,
    collapsed: !!saved.collapsed,
    hidden: !!saved.hidden
  };

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(boxState)
      );
    } catch (error) {
      console.warn("ツール箱の保存に失敗:", error);
    }
  }

  // =========================
  // 画面内に収める
  // =========================

  function clampBox() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    boxState.w = Math.max(
      168,
      Math.min(boxState.w, vw - 8)
    );

    if (boxState.h !== null) {
      boxState.h = Math.max(
        120,
        Math.min(boxState.h, vh - 8)
      );
    }

    boxState.x = Math.max(
      0,
      Math.min(boxState.x, vw - Math.min(64, boxState.w))
    );

    if (boxState.y !== null) {
      boxState.y = Math.max(
        0,
        Math.min(boxState.y, vh - 56)
      );
    }
  }

  function defaultTop() {
    return Math.round(
      bar.getBoundingClientRect().bottom + 6
    );
  }

  function syncBar() {
    const tab = state.getMobileTab?.() || "canvas";

    bar.querySelectorAll("button[data-top]").forEach(button => {
      const name = button.dataset.top;

      let active = false;

      if (name === "tools") {
        active = !boxState.hidden;
      } else if (name === "parts") {
        active = tab === "tools";
      } else if (name === "canvas") {
        active = tab === "canvas" && boxState.hidden;
      } else {
        active = tab === name;
      }

      button.classList.toggle("active", active);
    });
  }

  // =========================
  // 表示更新
  // =========================

  function applyBox() {
    clampBox();

    box.style.left = boxState.x + "px";
    box.style.top = (boxState.y ?? defaultTop()) + "px";
    box.style.width = boxState.w + "px";
    box.style.height =
      boxState.h !== null ? boxState.h + "px" : "";

    box.classList.toggle(
      "collapsed",
      boxState.collapsed
    );

    box.classList.toggle(
      "hidden",
      boxState.hidden || !mq.matches
    );

    collapseBtn.textContent =
      boxState.collapsed ? "＋" : "－";

    syncBar();
  }

  // =========================
  // ツール欄の移動
  // =========================

  function placeToolSection() {
    if (mq.matches) {
      if (toolSection.parentElement !== boxBody) {
        boxBody.appendChild(toolSection);
      }
    } else {
      if (toolSection.parentElement !== leftPanel) {
        leftPanel.prepend(toolSection);
      }
    }

    applyBox();
  }

  // =========================
  // 上バー操作
  // =========================

  document.addEventListener(
    "inochi:mobile-tab",
    syncBar
  );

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
      boxState.hidden = !boxState.hidden;

      if (!boxState.hidden) {
        boxState.collapsed = false;
      }

      persist();
      applyBox();
      return;
    }

    if (name === "canvas") {
      boxState.hidden = true;

      persist();

      state.setMobileTab?.("canvas");

      applyBox();
      return;
    }

    const internal =
      name === "parts" ? "tools" : name;

    const current = state.getMobileTab?.();

    state.setMobileTab?.(
      current === internal ? "canvas" : internal
    );

    syncBar();
  });

  // =========================
  // ドラッグ移動
  // =========================

  let dragPointer = null;

  header.addEventListener("pointerdown", event => {
    if (!mq.matches) return;
    if (event.target.closest("button")) return;

    event.preventDefault();

    dragPointer = event.pointerId;

    header.setPointerCapture(event.pointerId);

    const startX = event.clientX - boxState.x;

    const startY =
      event.clientY - (boxState.y ?? defaultTop());

    const move = e => {
      if (e.pointerId !== dragPointer) return;

      boxState.x = e.clientX - startX;
      boxState.y = e.clientY - startY;

      applyBox();
    };

    const end = e => {
      if (e.pointerId !== dragPointer) return;

      dragPointer = null;

      header.removeEventListener("pointermove", move);
      header.removeEventListener("pointerup", end);
      header.removeEventListener("pointercancel", end);

      persist();
    };

    header.addEventListener("pointermove", move);
    header.addEventListener("pointerup", end);
    header.addEventListener("pointercancel", end);
  });

  // =========================
  // サイズ変更
  // =========================

  resize.addEventListener("pointerdown", event => {
    if (!mq.matches) return;

    event.preventDefault();
    event.stopPropagation();

    resize.setPointerCapture(event.pointerId);

    const startW = box.offsetWidth;
    const startH = box.offsetHeight;

    const startX = event.clientX;
    const startY = event.clientY;

    const move = e => {
      boxState.w = startW + e.clientX - startX;
      boxState.h = startH + e.clientY - startY;

      boxState.collapsed = false;

      applyBox();
    };

    const end = () => {
      resize.removeEventListener("pointermove", move);
      resize.removeEventListener("pointerup", end);
      resize.removeEventListener("pointercancel", end);

      persist();
    };

    resize.addEventListener("pointermove", move);
    resize.addEventListener("pointerup", end);
    resize.addEventListener("pointercancel", end);
  });

  // =========================
  // 折りたたみ
  // =========================

  collapseBtn.addEventListener("click", () => {
    boxState.collapsed = !boxState.collapsed;

    persist();
    applyBox();
  });

  // =========================
  // 位置リセット
  // =========================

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

  // =========================
  // 画面サイズ変更・回転
  // =========================

  function handleViewportChange() {
    clampBox();
    applyBox();
  }

  window.addEventListener(
    "resize",
    handleViewportChange
  );

  window.addEventListener(
    "orientationchange",
    handleViewportChange
  );

  if (window.visualViewport) {
    window.visualViewport.addEventListener(
      "resize",
      handleViewportChange
    );
  }

  mq.addEventListener?.("change", placeToolSection);

  placeToolSection();
}
