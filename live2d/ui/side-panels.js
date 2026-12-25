// =========================
// サイドパネル（クリスタ風レール＋ドロワー）?v=3800
//
// スマホ縦画面で、左端にカテゴリレールを常時表示し、
// パネルは横からドロワーで開く。キャンバスは残り幅に縮んで
// イラストが隠れない（ResizeObserver＋同サイズガードで追従、
// resizeイベントは投げないので無限ループにならない）。
//
// 開閉状態の持ち主はこのモジュールだけ。既存のタブ状態
// （mobile-usability）とは inochi:mobile-tab 経由で同期する。
// セクションはドロワーへ「移動」するだけで作り直さないので、
// 既存機能・イベント・設定整理の開閉はそのまま生きる。
// 横幅が広い画面では元の場所へ戻す。
//
// main.js に2行足すだけ（初期化の最後に置くこと）:
//   import { initializeSidePanels } from "./ui/side-panels.js?v=3800";
//   safe("サイドパネル", () => initializeSidePanels(state));
// =========================

const MOBILE = "(max-width: 820px)";
const WIDTH_KEY = "inochi-side-drawer-width";

// label=正式名（ドロワー見出し・aria-label・title用）
// short=レール表示用の短い名前（アイコン＋2文字で幅を取らない）
const CATEGORIES = [
  { id: "tools", icon: "🧰", label: "ツール", short: "工具" },
  { id: "parts", icon: "🧩", label: "パーツ", short: "部品" },
  { id: "sliders", icon: "🎚️", label: "スライダー", short: "調整" },
  { id: "features", icon: "✨", label: "便利機能", short: "便利" },
  { id: "settings", icon: "⚙️", label: "設定", short: "設定" },
  { id: "timeline", icon: "🎬", label: "アニメーション", short: "動き" }
];

// カテゴリ → 既存タブ状態への対応（同期用）
const TAB_FOR = {
  tools: "canvas",
  parts: "tools",
  sliders: "canvas",
  features: "canvas",
  settings: "settings",
  timeline: "timeline"
};

// セクションの振り分け。知らないセクションは便利／設定へ入れて、
// 機能が画面から消えることがないようにする。
function categorize(node, fromRight) {
  if (node.id === "toolSection") return "tools";
  if (node.id === "partSlidersPanel") return "sliders";
  if (node.id === "sliderAnimPanel") return "timeline";
  if (node.classList.contains("timeline-panel")) return "timeline";
  if (node.classList.contains("parts-section")) return "parts";
  if (["paintSettings", "maskSettings",
       "paintLayersPanel", "paintLayerEffectsPanel"].includes(node.id)) {
    return "tools";
  }
  if (["partTransformSettings", "colorAdjustmentSettings"].includes(node.id)) {
    return "sliders";
  }
  if (node.id === "featurePack" || node.id === "featuresAllPanel") {
    return "features";
  }
  return fromRight ? "settings" : "features";
}

export function initializeSidePanels(state) {
  if (document.getElementById("sideRail")) return;

  const mq = window.matchMedia(MOBILE);

  // ---------- レールとドロワーの骨組み ----------
  const rail = document.createElement("nav");
  rail.id = "sideRail";
  rail.className = "side-rail";
  rail.setAttribute("aria-label", "機能カテゴリ");
  rail.innerHTML = `
    <button type="button" data-cat="canvas" class="side-rail-btn"
      aria-label="全体表示（パネルを閉じる）" title="全体表示">
      <span class="side-rail-icon">🖼</span>
      <span class="side-rail-label">絵</span>
    </button>
    ${CATEGORIES.map(cat => `
    <button type="button" data-cat="${cat.id}" class="side-rail-btn"
      aria-pressed="false" aria-label="${cat.label}" title="${cat.label}">
      <span class="side-rail-icon">${cat.icon}</span>
      <span class="side-rail-label">${cat.short}</span>
    </button>`).join("")}
    <div class="side-rail-spacer"></div>
    <button type="button" data-cat="undo" class="side-rail-btn side-rail-icon-only"
      aria-label="戻す" title="戻す">
      <span class="side-rail-icon">↶</span>
    </button>
    <button type="button" data-cat="redo" class="side-rail-btn side-rail-icon-only"
      aria-label="やり直し" title="やり直し">
      <span class="side-rail-icon">↷</span>
    </button>`;

  const drawer = document.createElement("aside");
  drawer.id = "sideDrawer";
  drawer.className = "side-drawer";
  drawer.setAttribute("aria-label", "機能パネル");
  drawer.innerHTML = `
    <div class="side-drawer-header">
      <span class="side-drawer-title"></span>
      <button type="button" class="side-drawer-close"
        aria-label="パネルを閉じる">✕</button>
    </div>
    <div class="side-drawer-body">
      ${CATEGORIES.map(cat =>
        `<div class="side-pane" data-pane="${cat.id}"></div>`).join("")}
    </div>
    <div class="side-drawer-resize" title="ドラッグで幅変更"></div>`;

  document.body.append(rail, drawer);

  const titleEl = drawer.querySelector(".side-drawer-title");
  const panes = {};
  drawer.querySelectorAll("[data-pane]").forEach(pane => {
    panes[pane.dataset.pane] = pane;
  });

  // 保存されたドロワー幅（画面外に出ないようCSS側でも上限を掛ける）
  try {
    const savedWidth = Number(localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(savedWidth) && savedWidth >= 156) {
      document.body.style.setProperty("--side-w", `${savedWidth}px`);
    }
  } catch { /* 保存が読めなくても既定幅で動く */ }

  let mounted = false;
  let current = null; // 開いているカテゴリid。null=閉じている
  let syncingTab = false;
  const moved = []; // { node, placeholder, pane }

  // ---------- セクションの移動と復元 ----------
  function moveNode(node, pane) {
    if (!node || node.parentElement === pane) return;
    const placeholder = document.createComment("side-panels-home");
    node.before(placeholder);
    pane.appendChild(node);
    moved.push({ node, placeholder, pane });
  }

  // ✨便利機能／🌟新機能は、どこに埋まっていても便利ペインへ救出する。
  // （feature-pack の挿入バグでパーツ一覧の中に入っていた経緯があるため、
  //   直接の子だけを見る collect では拾えない場合への保険 ?v=4600）
  function rescueFeatureSections() {
    moveNode(document.getElementById("featurePack"), panes.features);
    moveNode(document.getElementById("featuresAllPanel"), panes.features);
  }

  function collectAndMove() {
    // 先に便利機能を救出してから他を振り分ける
    // （パーツ一覧の中に埋まっていると一緒に部品ペインへ行ってしまう）
    rescueFeatureSections();

    // ツール欄（モバイルではツール箱の中にある）
    moveNode(document.getElementById("toolSection"), panes.tools);

    // 左パネルのセクション（パーツ／便利／ペイント等）
    document.querySelectorAll(
      ".left-panel > .panel-section, .left-panel > .editor-section"
    ).forEach(section => {
      moveNode(section, panes[categorize(section, false)]);
    });

    // 右パネル: 検索・整理ボックスは設定ペインの先頭へ、
    // セクションは全部「設定」へ
    const rightSearch = document.querySelector(
      ".right-panel > .settings-organizer");
    if (rightSearch) moveNode(rightSearch, panes.settings);
    document.querySelectorAll(
      ".right-panel > .panel-section, .right-panel > .editor-section"
    ).forEach(section => {
      moveNode(section, panes[categorize(section, true)]);
    });

    // 左の検索ボックスは、振り分けた先をまたいで隠してしまうため
    // ドロワー表示中はCSSで隠す（カテゴリ分けが代わりになる）
    document.querySelector(".left-panel > .settings-organizer")
      ?.classList.add("side-hide-search");

    // スライダーパネルとタイムライン
    moveNode(document.getElementById("partSlidersPanel"), panes.sliders);
    moveNode(document.getElementById("sliderAnimPanel"), panes.timeline);
    moveNode(document.querySelector(".timeline-panel"), panes.timeline);
  }

  function restoreAll() {
    // 後から移動したものから戻す。別のモジュールが既に
    // 移動済みのノード（ツール欄など）は触らない。
    for (let i = moved.length - 1; i >= 0; i--) {
      const { node, placeholder, pane } = moved[i];
      if (node.parentElement === pane && placeholder.parentElement) {
        placeholder.before(node);
      }
      placeholder.remove();
    }
    moved.length = 0;
    document.querySelector(".left-panel > .settings-organizer")
      ?.classList.remove("side-hide-search");
  }

  // 後から追加されたセクションもドロワーへ拾う
  let observer = null;
  function watchLateSections() {
    if (!("MutationObserver" in window)) return;
    observer = new MutationObserver(records => {
      if (!mounted) return;
      for (const record of records) {
        const fromRight =
          record.target.classList?.contains("right-panel");
        record.addedNodes.forEach(node => {
          if (!(node instanceof Element)) return;
          if (!node.classList.contains("panel-section") &&
              !node.classList.contains("editor-section")) return;
          moveNode(node, panes[categorize(node, fromRight)]);
        });
      }
    });
    [".left-panel", ".right-panel"].forEach(selector => {
      const panel = document.querySelector(selector);
      if (panel) observer.observe(panel, { childList: true });
    });
  }

  // ---------- 開閉 ----------
  function renderSoon() {
    state.requestRender?.();
    state.requestTimelineRender?.();
    // ドロワーのアニメーション後にもう一度（キャンバス追従の確定）
    setTimeout(() => {
      state.requestRender?.();
      state.requestTimelineRender?.();
    }, 260);
  }

  function syncRail() {
    rail.querySelectorAll("[data-cat]").forEach(button => {
      const active = button.dataset.cat === current ||
        (button.dataset.cat === "canvas" && current === null);
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function setTab(tab) {
    syncingTab = true;
    try {
      state.setMobileTab?.(tab);
    } finally {
      syncingTab = false;
    }
  }

  function openCategory(id) {
    if (!mounted) return false;
    if (!panes[id]) return false;
    if (current === id) {
      closeDrawer();
      return true;
    }
    // 後から作られた／埋まった便利機能セクションも開くたびに救出する
    if (id === "features") rescueFeatureSections();
    current = id;
    document.body.dataset.drawer = id;
    document.body.classList.add("side-drawer-open");
    Object.entries(panes).forEach(([name, pane]) => {
      pane.classList.toggle("active", name === id);
    });
    // 設定整理の検索・お気に入り・折りたたみで隠れたセクションを
    // ドロワーでは必ず表示する（便利機能が見えなくなる対策）。
    // あわせて ✨便利機能 を 🌟新機能 より前に並べ直す。
    const activePane = panes[id];
    activePane.querySelectorAll(".panel-section, .editor-section")
      .forEach(section => {
        section.classList.remove("settings-organizer-hidden");
        section.hidden = false;
        section.querySelectorAll(".settings-organizer-content")
          .forEach(content => { content.hidden = false; });
        section.querySelectorAll(".settings-organizer-toggle")
          .forEach(toggle =>
            toggle.setAttribute("aria-expanded", "true"));
      });
    const featurePack = activePane.querySelector("#featurePack");
    const featuresAll = activePane.querySelector("#featuresAllPanel");
    if (featurePack && featuresAll &&
        featurePack.compareDocumentPosition(featuresAll) &
          Node.DOCUMENT_POSITION_PRECEDING) {
      activePane.insertBefore(featurePack, featuresAll);
    }
    const drawerBody = drawer.querySelector(".side-drawer-body");
    if (drawerBody) drawerBody.scrollTop = 0;
    const cat = CATEGORIES.find(item => item.id === id);
    titleEl.textContent = cat ? `${cat.icon} ${cat.label}` : "";
    syncRail();
    setTab(TAB_FOR[id] || "canvas");

    if (id === "sliders") {
      // 最新のパーツ状態で描き直す
      state.openPartSliders?.();
    }
    if (id === "timeline") {
      document.querySelector(".timeline-panel")
        ?.classList.remove("collapsed");
      document.dispatchEvent(new CustomEvent("inochi:timeline-expanded"));
    }
    renderSoon();
    return true;
  }

  function closeDrawer() {
    if (!mounted || current === null) return false;
    current = null;
    delete document.body.dataset.drawer;
    document.body.classList.remove("side-drawer-open");
    Object.values(panes).forEach(pane =>
      pane.classList.remove("active"));
    syncRail();
    setTab("canvas");
    renderSoon();
    return true;
  }

  state.openSidePanel = openCategory;
  state.closeSidePanel = closeDrawer;
  state.getSidePanel = () => current;

  // 既存コードからのタブ切り替えに追従する
  // （パーツを選んだら設定へ、タイムライン開閉ボタン等）
  document.addEventListener("inochi:mobile-tab", event => {
    if (!mounted || syncingTab) return;
    const tab = event.detail;
    if (tab === "settings" && current !== null &&
        current !== "settings") {
      openCategory("settings");
    } else if (tab === "timeline" && current !== "timeline") {
      openCategory("timeline");
    } else if (tab === "tools" && current !== "parts") {
      openCategory("parts");
    } else if (tab === "canvas" && current !== null) {
      closeDrawer();
    }
  });

  // ---------- レール操作 ----------
  rail.addEventListener("click", event => {
    const button = event.target.closest("[data-cat]");
    if (!button) return;
    const name = button.dataset.cat;
    if (name === "undo") {
      document.getElementById("undoButton")?.click();
      return;
    }
    if (name === "redo") {
      document.getElementById("redoButton")?.click();
      return;
    }
    if (name === "canvas") {
      closeDrawer();
      return;
    }
    openCategory(name); // 同じカテゴリ再タップで閉じる
  });

  drawer.querySelector(".side-drawer-close")
    .addEventListener("click", closeDrawer);

  // ヘッダーを左へスワイプで閉じる
  let swipeStartX = null;
  const header = drawer.querySelector(".side-drawer-header");
  header.addEventListener("touchstart", event => {
    swipeStartX = event.touches[0]?.clientX ?? null;
  }, { passive: true });
  header.addEventListener("touchend", event => {
    const endX = event.changedTouches[0]?.clientX;
    if (swipeStartX !== null && endX !== undefined &&
        endX - swipeStartX < -50) {
      closeDrawer();
    }
    swipeStartX = null;
  }, { passive: true });

  // キャンバス側の短いタップで閉じる（閲覧系カテゴリのみ。
  // スライダー／設定／アニメは調整中に閉じない）
  let tapStart = null;
  document.addEventListener("pointerdown", event => {
    tapStart = { x: event.clientX, y: event.clientY, t: Date.now() };
  }, true);
  document.addEventListener("pointerup", event => {
    if (!mounted || current === null || !tapStart) return;
    const quick = Date.now() - tapStart.t < 350;
    const still = Math.hypot(
      event.clientX - tapStart.x, event.clientY - tapStart.y) < 8;
    tapStart = null;
    if (!quick || !still) return;
    if (!["tools", "parts", "features"].includes(current)) return;
    if (event.target.closest(
      "#sideDrawer, #sideRail, .editor-header, .editor-menu, button")) {
      return;
    }
    if (event.target.closest(".canvas-area")) closeDrawer();
  }, true);

  // ---------- ドロワー幅のドラッグ変更 ----------
  const resizeHandle = drawer.querySelector(".side-drawer-resize");
  let dragPointerId = null;

  resizeHandle.addEventListener("pointerdown", event => {
    if (!mounted) return;
    event.preventDefault();
    dragPointerId = event.pointerId;
    document.body.classList.add("side-resizing");
    try {
      resizeHandle.setPointerCapture(event.pointerId);
    } catch {
      dragPointerId = null;
      document.body.classList.remove("side-resizing");
    }
  });

  resizeHandle.addEventListener("pointermove", event => {
    if (dragPointerId !== event.pointerId) return;
    const railWidth = rail.getBoundingClientRect().width || 40;
    const maxWidth = Math.min(window.innerWidth * 0.78, 420);
    const width = Math.max(156,
      Math.min(event.clientX - railWidth, maxWidth));
    document.body.style.setProperty("--side-w", `${Math.round(width)}px`);
    state.requestRender?.();
  });

  function endDrag(event) {
    if (dragPointerId !== event.pointerId) return;
    dragPointerId = null;
    document.body.classList.remove("side-resizing");
    const width = parseFloat(
      document.body.style.getPropertyValue("--side-w"));
    if (Number.isFinite(width)) {
      try {
        localStorage.setItem(WIDTH_KEY, String(Math.round(width)));
      } catch { /* 保存できなくても今回の幅は効く */ }
    }
    renderSoon();
  }
  resizeHandle.addEventListener("pointerup", endDrag);
  resizeHandle.addEventListener("pointercancel", endDrag);

  // ---------- 着脱（スマホ⇔広い画面） ----------
  function mount() {
    if (mounted) return;
    mounted = true;
    collectAndMove();
    document.body.classList.add("side-panels-on");
    watchLateSections();
    syncRail();
    renderSoon();
  }

  function unmount() {
    if (!mounted) return;
    closeDrawer();
    mounted = false;
    observer?.disconnect();
    observer = null;
    restoreAll();
    document.body.classList.remove("side-panels-on");
    // スライダーパネルは元の下部シート表示に戻し、閉じた状態にする
    state.closePartSliders?.();
    renderSoon();
  }

  function applyViewport() {
    if (mq.matches) mount();
    else unmount();
  }

  if (mq.addEventListener) {
    mq.addEventListener("change", applyViewport);
  } else {
    mq.addListener(applyViewport);
  }

  applyViewport();
}
