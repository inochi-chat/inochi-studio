// =========================
// 上バー統一＋移動・サイズ変更できるツール箱（スマホ）
// ・下タブバーは廃止し、キャンバス／ツール／パーツ／設定／
//   タイムライン／戻す／やり直しを上のバーに統一
// ・ツール箱は浮かぶ箱。ヘッダーをドラッグで移動、
//   右下のつまみでサイズ変更、位置と大きさは保存される
// ・ツールは折り返しグリッドなので、横に並んで見えなくならない
// PC表示（821px以上）では今まで通りのレイアウト。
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
    ".left-panel .panel-section .tool-grid")?.closest(".panel-section");
  const leftPanel = document.querySelector(".left-panel");
  if (!toolSection || !leftPanel) return;
  toolSection.id = "toolSection";

  // ---------- 上バー ----------
  const bar = document.createElement("nav");
  bar.id = "mobileTopBar";
  bar.className = "mobile-top-bar";
  bar.innerHTML = `
    <button type="button" data-top="canvas" class="active">キャンバス</button>
    <button type="button" data-top="tools">ツール</button>
    <button type="button" data-top="parts">パーツ</button>
    <button type="button" data-top="settings">設定</button>
    <button type="button" data-top="timeline">タイムライン</button>
    <button type="button" data-top="undo" aria-label="戻す">↶</button>
    <button type="button" data-top="redo" aria-label="やり直し">↷</button>
  `;
  const guide = document.getElementById("guideBar");
  const menu = document.querySelector(".editor-menu");
  if (guide) guide.after(bar);
  else if (menu) menu.after(bar);
  else document.body.prepend(bar);

  // ---------- ツール箱 ----------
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
    <div class="tool-box-resize" title="ドラッグでサイズ変更"></div>
  `;
  document.body.appendChild(box);
  const boxBody = box.querySelector(".tool-box-body");
  const collapseBtn = box.querySelector(".tool-box-collapse");

  const saved = loadSaved();
  let boxState = {
    x: saved.x ?? 8,
    y: saved.y ?? null, // null = 上バーのすぐ下
    w: saved.w ?? 248,
    h: saved.h ?? null, // null = 中身に合わせる
    collapsed: !!saved.collapsed,
    hidden: !!saved.hidden
  };

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(boxState));
    } catch { /* 保存できなくても動く */ }
  }

  function clampBox() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    boxState.w = Math.min(Math.max(boxState.w, 168), vw - 8);
    if (boxState.h != null) {
      boxState.h = Math.min(Math.max(boxState.h, 120), vh - 8);
    }
    boxState.x = Math.min(
      Math.max(boxState.x, 0), Math.max(0, vw - 64));
    if (boxState.y != null) {
      boxState.y = Math.min(
        Math.max(boxState.y, 0), Math.max(0, vh - 56));
    }
  }

  function applyBox() {
    clampBox();
    box.style.left = boxState.x + "px";
    box.style.top = (boxState.y ?? defaultTop()) + "px";
    box.style.width = boxState.w + "px";
    box.style.height = boxState.h ? boxState.h + "px" : "";
    box.classList.toggle("collapsed", boxState.collapsed);
    box.classList.toggle("hidden", boxState.hidden || !mq.matches);
    collapseBtn.textContent = boxState.collapsed ? "＋" : "－";
    syncBar();
  }

  function defaultTop() {
    const rect = bar.getBoundingClientRect();
    return Math.round(rect.bottom + 6);
  }

  // スマホではツール欄を箱へ、PCでは元の左パネルへ戻す
  function placeToolSection() {
    if (mq.matches) {
      if (toolSection.parentElement !== boxBody) {
        boxBody.appendChild(toolSection);
      }
    } else if (toolSection.parentElement !== leftPanel) {
      leftPanel.prepend(toolSection);
    }
    applyBox();
  }

  // ---------- 上バーの状態表示 ----------
  function syncBar() {
    const tab = state.getMobileTab?.() || "canvas";
    bar.querySelectorAll("button[data-top]").forEach(button => {
      const name = button.dataset.top;
      let active = false;
      if (name === "tools") active = !boxState.hidden;
      else if (name === "parts") active = tab === "tools";
      else if (name === "canvas") {
        active = tab === "canvas" && boxState.hidden;
      } else active = tab === name;
      button.classList.toggle("active", active);
    });
  }
  document.addEventListener("inochi:mobile-tab", syncBar);

  bar.addEventListener("click", event => {
    const name = event.target.closest("button")?.dataset.top;
    if (!name) return;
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
      if (!boxState.hidden) boxState.collapsed = false;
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
    // パーツ／設定／タイムライン：同じものをもう一度で閉じる
    const internal = name === "parts" ? "tools" : name;
    const current = state.getMobileTab?.();
    state.setMobileTab?.(
      current === internal ? "canvas" : internal);
    syncBar();
  });

  // ---------- ドラッグ移動 ----------
  const header = box.querySelector(".tool-box-header");
  header.addEventListener("pointerdown", event => {
    if (event.target.closest("button")) return;
    event.preventDefault();
    header.setPointerCapture(event.pointerId);
    const startX = event.clientX - boxState.x;
    const startY = event.clientY - (boxState.y ?? defaultTop());
    const move = e => {
      boxState.x = e.clientX - startX;
      boxState.y = e.clientY - startY;
      applyBox();
    };
    const up = () => {
      header.removeEventListener("pointermove", move);
      header.removeEventListener("pointerup", up);
      header.removeEventListener("pointercancel", up);
      persist();
    };
    header.addEventListener("pointermove", move);
    header.addEventListener("pointerup", up);
    header.addEventListener("pointercancel", up);
  });

  // ---------- サイズ変更（右下つまみ） ----------
  const resize = box.querySelector(".tool-box-resize");
  resize.addEventListener("pointerdown", event => {
    event.preventDefault();
    event.stopPropagation();
    resize.setPointerCapture(event.pointerId);
    const startW = boxState.w;
    const startH = boxState.h ?? box.offsetHeight;
    const startX = event.clientX;
    const startY = event.clientY;
    const move = e => {
      boxState.w = startW + (e.clientX - startX);
      boxState.h = startH + (e.clientY - startY);
      boxState.collapsed = false;
      applyBox();
    };
    const up = () => {
      resize.removeEventListener("pointermove", move);
      resize.removeEventListener("pointerup", up);
      resize.removeEventListener("pointercancel", up);
      persist();
    };
    resize.addEventListener("pointermove", move);
    resize.addEventListener("pointerup", up);
    resize.addEventListener("pointercancel", up);
  });

  collapseBtn.addEventListener("click", () => {
    boxState.collapsed = !boxState.collapsed;
    persist();
    applyBox();
  });

  box.querySelector(".tool-box-reset")
    .addEventListener("click", () => {
      boxState = {
        x: 8, y: null, w: 248, h: null,
        collapsed: false, hidden: false
      };
      persist();
      applyBox();
    });

  window.addEventListener("resize", applyBox);
  mq.addEventListener?.("change", placeToolSection);
  placeToolSection();
}
