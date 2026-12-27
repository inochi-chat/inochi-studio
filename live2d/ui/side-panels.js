
const MOBILE = "(max-width: 820px)";
const WIDTH_KEY = "inochi-side-drawer-width";

const CATEGORIES = [
  { id: "tools", icon: "🧰", label: "ツール", short: "工具" },
  { id: "parts", icon: "🧩", label: "パーツ", short: "部品" },
  { id: "sliders", icon: "🎚️", label: "スライダー", short: "調整" },
  { id: "features", icon: "✨", label: "便利機能", short: "便利" },
  { id: "settings", icon: "⚙️", label: "設定", short: "設定" },
  { id: "timeline", icon: "🎬", label: "アニメーション", short: "動き" }
];

function categorize(node, fromRight) {
  if (node.id === "toolSection") return "tools";
  if (node.id === "partSlidersPanel") return "sliders";
  if (node.id === "sliderAnimPanel") return "timeline";
  if (node.classList.contains("timeline-panel")) return "timeline";
  if (node.classList.contains("parts-section")) return "parts";

  if ([
    "paintSettings",
    "maskSettings",
    "paintLayersPanel",
    "paintLayerEffectsPanel"
  ].includes(node.id)) {
    return "tools";
  }

  if ([
    "partTransformSettings",
    "colorAdjustmentSettings"
  ].includes(node.id)) {
    return "sliders";
  }

  if (
    node.id === "featurePack" ||
    node.id === "featuresAllPanel"
  ) {
    return "features";
  }

  return fromRight ? "settings" : "features";
}

export function initializeSidePanels(state) {
  if (document.getElementById("sideRail")) return;

  const mq = window.matchMedia(MOBILE);

  // =====================================
  // ツール欄を特定
  // 旧topbar.jsが付けていたIDに依存しない
  // =====================================

  const toolSection = document.querySelector(
    ".left-panel > .panel-section:has(.tool-grid), " +
    ".left-panel > .editor-section:has(.tool-grid)"
  );

  if (toolSection) {
    toolSection.id = "toolSection";
  }

  // =====================================
  // レール
  // =====================================

  const rail = document.createElement("nav");

  rail.id = "sideRail";
  rail.className = "side-rail";
  rail.setAttribute("aria-label", "機能カテゴリ");

  rail.innerHTML = `
    <button type="button"
      data-cat="canvas"
      class="side-rail-btn"
      aria-label="キャンバス"
      title="キャンバス">
      <span class="side-rail-icon">🖼</span>
      <span class="side-rail-label">絵</span>
    </button>

    ${CATEGORIES.map(cat => `
      <button type="button"
        data-cat="${cat.id}"
        class="side-rail-btn"
        aria-pressed="false"
        aria-label="${cat.label}"
        title="${cat.label}">
        <span class="side-rail-icon">${cat.icon}</span>
        <span class="side-rail-label">${cat.short}</span>
      </button>
    `).join("")}

    <div class="side-rail-spacer"></div>

    <button type="button"
      data-cat="undo"
      class="side-rail-btn side-rail-icon-only"
      aria-label="戻す"
      title="戻す">
      <span class="side-rail-icon">↶</span>
    </button>

    <button type="button"
      data-cat="redo"
      class="side-rail-btn side-rail-icon-only"
      aria-label="やり直し"
      title="やり直し">
      <span class="side-rail-icon">↷</span>
    </button>
  `;

  // =====================================
  // ドロワー
  // =====================================

  const drawer = document.createElement("aside");

  drawer.id = "sideDrawer";
  drawer.className = "side-drawer";
  drawer.setAttribute("aria-label", "機能パネル");

  drawer.innerHTML = `
    <div class="side-drawer-header">
      <span class="side-drawer-title"></span>
      <button type="button"
        class="side-drawer-close"
        aria-label="パネルを閉じる">✕</button>
    </div>

    <div class="side-drawer-body">
      ${CATEGORIES.map(cat => `
        <div class="side-pane" data-pane="${cat.id}"></div>
      `).join("")}
    </div>

    <div class="side-drawer-resize"
      title="ドラッグで幅変更"></div>
  `;

  
  // カテゴリアイコンを上部メニューバーへ統合
  const menuBar = document.querySelector(".editor-menu");

  if (menuBar) {
    menuBar.appendChild(rail);
  } else {
    document.body.appendChild(rail);
  }

  // ドロワーは画面上に重ねて表示
  document.body.appendChild(drawer);


  const titleEl = drawer.querySelector(".side-drawer-title");
  const panes = {};

  drawer.querySelectorAll("[data-pane]").forEach(pane => {
    panes[pane.dataset.pane] = pane;
  });

  // =====================================
  // 保存済みのドロワー幅
  // =====================================

  try {
    const savedWidth = Number(
      localStorage.getItem(WIDTH_KEY)
    );

    if (
      Number.isFinite(savedWidth) &&
      savedWidth >= 156
    ) {
      document.body.style.setProperty(
        "--side-w",
        `${savedWidth}px`
      );
    }
  } catch {
    // 保存値が読めなくても初期幅で動かす
  }

  let mounted = false;
  let current = null;
  let syncingTab = false;

  const moved = [];

  // =====================================
  // セクション移動
  // =====================================

  function moveNode(node, pane) {
    if (!node || !pane) return;
    if (node.parentElement === pane) return;

    const placeholder = document.createComment(
      "side-panels-home"
    );

    node.before(placeholder);
    pane.appendChild(node);

    moved.push({
      node,
      placeholder,
      pane
    });

    // 古いCSSのタイムライン非表示を解除する。
    // ドロワー内ではタイムラインを表示する。
    if (node.classList.contains("timeline-panel")) {
      node.style.setProperty(
        "display",
        "flex",
        "important"
      );
    }
  }

  function rescueFeatureSections() {
    moveNode(
      document.getElementById("featurePack"),
      panes.features
    );

    moveNode(
      document.getElementById("featuresAllPanel"),
      panes.features
    );
  }

  function collectAndMove() {
    // 便利機能を先に救出
    rescueFeatureSections();

    // ツール欄
    moveNode(
      document.getElementById("toolSection"),
      panes.tools
    );

    // 左パネル
    document.querySelectorAll(
      ".left-panel > .panel-section, " +
      ".left-panel > .editor-section"
    ).forEach(section => {
      moveNode(
        section,
        panes[categorize(section, false)]
      );
    });

    // 右パネルの検索・整理欄
    const rightSearch = document.querySelector(
      ".right-panel > .settings-organizer"
    );

    if (rightSearch) {
      moveNode(rightSearch, panes.settings);
    }

    // 右パネルの各セクション
    document.querySelectorAll(
      ".right-panel > .panel-section, " +
      ".right-panel > .editor-section"
    ).forEach(section => {
      moveNode(
        section,
        panes[categorize(section, true)]
      );
    });

    // 左の検索欄
    document.querySelector(
      ".left-panel > .settings-organizer"
    )?.classList.add("side-hide-search");

    // スライダー
    moveNode(
      document.getElementById("partSlidersPanel"),
      panes.sliders
    );

    // スライダー式アニメーション補助
    moveNode(
      document.getElementById("sliderAnimPanel"),
      panes.timeline
    );

    // 重要：タイムライン本体も移動する
    const timeline = document.querySelector(
      ".timeline-panel"
    );

    moveNode(timeline, panes.timeline);

    if (timeline) {
      timeline.style.setProperty(
        "display",
        "flex",
        "important"
      );
    }
  }

  // =====================================
  // 元の場所へ戻す
  // =====================================

  function restoreAll() {
    for (let i = moved.length - 1; i >= 0; i--) {
      const {
        node,
        placeholder,
        pane
      } = moved[i];

      if (
        node.parentElement === pane &&
        placeholder.parentElement
      ) {
        placeholder.before(node);
      }

      placeholder.remove();

      if (node.classList.contains("timeline-panel")) {
        node.style.removeProperty("display");
      }
    }

    moved.length = 0;

    document.querySelector(
      ".left-panel > .settings-organizer"
    )?.classList.remove("side-hide-search");
  }

  // =====================================
  // 後から追加されるセクション
  // =====================================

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

          if (
            !node.classList.contains("panel-section") &&
            !node.classList.contains("editor-section")
          ) {
            return;
          }

          moveNode(
            node,
            panes[categorize(node, fromRight)]
          );
        });
      }
    });

    [".left-panel", ".right-panel"].forEach(selector => {
      const panel = document.querySelector(selector);

      if (panel) {
        observer.observe(panel, {
          childList: true
        });
      }
    });
  }

  // =====================================
  // 描画更新
  // =====================================

  function renderSoon() {
    state.requestRender?.();
    state.requestTimelineRender?.();

    requestAnimationFrame(() => {
      state.requestRender?.();
      state.requestTimelineRender?.();
    });
  }

  // =====================================
  // レール表示
  // =====================================

  function syncRail() {
    rail.querySelectorAll("[data-cat]").forEach(button => {
      const active =
        button.dataset.cat === current ||
        (
          button.dataset.cat === "canvas" &&
          current === null
        );

      button.classList.toggle("active", active);

      button.setAttribute(
        "aria-pressed",
        String(active)
      );
    });
  }

  // =====================================
  // 旧タブAPIとの互換性
  // panel-controls.jsなどから利用される
  // =====================================

  function setMobileTab(tab) {
    if (!mounted) return;

    if (tab === "canvas") {
      closeDrawer();
      return;
    }

    if (tab === "tools") {
      openCategory("tools");
      return;
    }

    if (tab === "parts") {
      openCategory("parts");
      return;
    }

    if (tab === "settings") {
      openCategory("settings");
      return;
    }

    if (tab === "timeline") {
      openCategory("timeline");
    }
  }

  function getMobileTab() {
    return current || "canvas";
  }

  state.setMobileTab = setMobileTab;
  state.getMobileTab = getMobileTab;

  // =====================================
  // 外部からのタブ変更イベント
  // =====================================

  document.addEventListener(
    "inochi:mobile-tab",
    event => {
      if (!mounted || syncingTab) return;

      const tab = event.detail;

      if (tab === "canvas") {
        closeDrawer();
      } else if (
        ["tools", "parts", "settings", "timeline"].includes(tab)
      ) {
        openCategory(tab);
      }
    }
  );

  // =====================================
  // カテゴリを開く
  // =====================================

  function openCategory(id) {
    if (!mounted || !panes[id]) return false;

    if (current === id) {
      closeDrawer();
      return true;
    }

    if (id === "features") {
      rescueFeatureSections();
    }

    current = id;

    document.body.dataset.drawer = id;
    document.body.classList.add("side-drawer-open");

    Object.entries(panes).forEach(([name, pane]) => {
      pane.classList.toggle("active", name === id);
    });

    // 設定整理などで隠れた項目をドロワー内で表示
    const activePane = panes[id];

    activePane.querySelectorAll(
      ".panel-section, .editor-section"
    ).forEach(section => {
      section.classList.remove(
        "settings-organizer-hidden"
      );

      section.hidden = false;

      section.querySelectorAll(
        ".settings-organizer-content"
      ).forEach(content => {
        content.hidden = false;
      });

      section.querySelectorAll(
        ".settings-organizer-toggle"
      ).forEach(toggle => {
        toggle.setAttribute(
          "aria-expanded",
          "true"
        );
      });
    });

    // 便利機能の順序
    const featurePack =
      activePane.querySelector("#featurePack");

    const featuresAll =
      activePane.querySelector("#featuresAllPanel");

    if (
      featurePack &&
      featuresAll &&
      (
        featurePack.compareDocumentPosition(featuresAll) &
        Node.DOCUMENT_POSITION_PRECEDING
      )
    ) {
      activePane.insertBefore(
        featurePack,
        featuresAll
      );
    }

    const drawerBody = drawer.querySelector(
      ".side-drawer-body"
    );

    if (drawerBody) {
      drawerBody.scrollTop = 0;
    }

    const category = CATEGORIES.find(
      item => item.id === id
    );

    titleEl.textContent = category
      ? `${category.icon} ${category.label}`
      : "";

    syncRail();

    // タイムラインを開いたときは折りたたみを解除
    if (id === "timeline") {
      document.dispatchEvent(
        new CustomEvent("inochi:timeline-expanded")
      );

      state.refreshSliderAnim?.();
    }

    if (id === "sliders") {
      state.openPartSliders?.();
    }

    renderSoon();

    return true;
  }

  // =====================================
  // ドロワーを閉じる
  // =====================================

  function closeDrawer() {
    if (!mounted || current === null) return false;

    current = null;

    delete document.body.dataset.drawer;

    document.body.classList.remove(
      "side-drawer-open"
    );

    Object.values(panes).forEach(pane => {
      pane.classList.remove("active");
    });

    syncRail();
    renderSoon();

    return true;
  }

  state.openSidePanel = openCategory;
  state.closeSidePanel = closeDrawer;
  state.getSidePanel = () => current;

  // =====================================
  // レール操作
  // =====================================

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

    openCategory(name);
  });

  drawer.querySelector(
    ".side-drawer-close"
  ).addEventListener("click", closeDrawer);

  // =====================================
  // ヘッダーを左へスワイプして閉じる
  // =====================================

  let swipeStartX = null;

  const header = drawer.querySelector(
    ".side-drawer-header"
  );

  header.addEventListener("touchstart", event => {
    swipeStartX =
      event.touches[0]?.clientX ?? null;
  }, { passive: true });

  header.addEventListener("touchend", event => {
    const endX = event.changedTouches[0]?.clientX;

    if (
      swipeStartX !== null &&
      endX !== undefined &&
      endX - swipeStartX < -50
    ) {
      closeDrawer();
    }

    swipeStartX = null;
  }, { passive: true });

  // =====================================
  // キャンバスをタップして閉じる
  // =====================================

  let tapStart = null;

  document.addEventListener("pointerdown", event => {
    tapStart = {
      x: event.clientX,
      y: event.clientY,
      t: Date.now()
    };
  }, true);

  document.addEventListener("pointerup", event => {
    if (!mounted || current === null || !tapStart) {
      return;
    }

    const quick = Date.now() - tapStart.t < 350;

    const still = Math.hypot(
      event.clientX - tapStart.x,
      event.clientY - tapStart.y
    ) < 8;

    tapStart = null;

    if (!quick || !still) return;

    if (
      ["mesh", "deform"].includes(state.activeTool)
    ) {
      return;
    }

    if (
      !["tools", "parts", "features"].includes(current)
    ) {
      return;
    }

    if (
      event.target.closest(
        "#sideDrawer, #sideRail, " +
        ".editor-header, .editor-menu, button"
      )
    ) {
      return;
    }

    if (event.target.closest(".canvas-area")) {
      closeDrawer();
    }
  }, true);

  // =====================================
  // ドロワー幅の変更
  // =====================================

  const resizeHandle = drawer.querySelector(
    ".side-drawer-resize"
  );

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

      document.body.classList.remove(
        "side-resizing"
      );
    }
  });

  resizeHandle.addEventListener("pointermove", event => {
    if (dragPointerId !== event.pointerId) return;

    const railWidth =
      rail.getBoundingClientRect().width || 40;

    const maxWidth = Math.min(
      window.innerWidth * 0.78,
      420
    );

    const width = Math.max(
      156,
      Math.min(event.clientX - railWidth, maxWidth)
    );

    document.body.style.setProperty(
      "--side-w",
      `${Math.round(width)}px`
    );

    state.requestRender?.();
  });

  function endDrag(event) {
    if (dragPointerId !== event.pointerId) return;

    dragPointerId = null;

    document.body.classList.remove(
      "side-resizing"
    );

    const width = parseFloat(
      document.body.style.getPropertyValue("--side-w")
    );

    if (Number.isFinite(width)) {
      try {
        localStorage.setItem(
          WIDTH_KEY,
          String(Math.round(width))
        );
      } catch {
        // 保存できなくても現在の幅は使用する
      }
    }

    renderSoon();
  }

  resizeHandle.addEventListener("pointerup", endDrag);
  resizeHandle.addEventListener("pointercancel", endDrag);

  // =====================================
  // スマホ・PCの切り替え
  // =====================================

  function mount() {
    if (mounted) return;

    mounted = true;

    collectAndMove();

    document.body.classList.add(
      "side-panels-on"
    );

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

    document.body.classList.remove(
      "side-panels-on",
      "side-drawer-open",
      "side-resizing"
    );

    delete document.body.dataset.drawer;

    state.closePartSliders?.();

    renderSoon();
  }

  function applyViewport() {
    if (mq.matches) {
      mount();
    } else {
      unmount();
    }
  }

  if (mq.addEventListener) {
    mq.addEventListener("change", applyViewport);
  } else {
    mq.addListener(applyViewport);
  }

  applyViewport();
}


/* =====================================
   上部メニューを2段構成に統一
   ===================================== */

@media (max-width: 820px) {

  /* 上部メニュー全体 */
  .editor-menu {
    display: flex !important;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    justify-content: flex-start !important;
    gap: 5px !important;

    height: 48px !important;
    min-height: 48px !important;
    padding: 4px 8px !important;

    overflow-x: auto !important;
    overflow-y: hidden !important;
    white-space: nowrap !important;

    background: #171717 !important;
    border-top: 1px solid #303030 !important;
    border-bottom: 1px solid #303030 !important;
    box-sizing: border-box !important;
  }

  /* カテゴリアイコン列 */
  .editor-menu .side-rail {
    position: static !important;
    display: flex !important;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    gap: 4px !important;

    flex: 0 0 auto !important;
    width: auto !important;
    height: 100% !important;
    padding: 0 6px !important;
    margin: 0 !important;

    overflow: visible !important;
    background: transparent !important;
    border: 0 !important;
  }

  /* カテゴリボタン */
  .editor-menu .side-rail-btn {
    display: inline-flex !important;
    flex-direction: row !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 4px !important;

    flex: 0 0 auto !important;
    width: auto !important;
    min-width: 42px !important;
    height: 36px !important;
    min-height: 36px !important;

    padding: 0 8px !important;
    margin: 0 !important;

    color: #eeeeee !important;
    background: #292929 !important;
    border: 1px solid #414141 !important;
    border-radius: 8px !important;

    font-size: 12px !important;
    white-space: nowrap !important;
  }

  /* アイコン */
  .editor-menu .side-rail-icon {
    font-size: 16px !important;
    line-height: 1 !important;
  }

  /* 選択中 */
  .editor-menu .side-rail-btn.active {
    color: #ffffff !important;
    background: #713d65 !important;
    border-color: #d58ac4 !important;
  }

  /* 余白用の部品を非表示 */
  .editor-menu .side-rail-spacer {
    display: none !important;
  }
}
