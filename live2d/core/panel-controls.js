
const STORAGE_KEY = "inochiStudioPanelSizes";
const MOBILE_BREAKPOINT = 820;
const DESKTOP_DIVIDER_WIDTH = 6;
const MIN_CENTER_WIDTH = 260;

function loadPanelSizes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function savePanelSizes(sizes) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sizes));
  } catch (error) {
    console.warn("パネルサイズを保存できませんでした", error);
  }
}

function isMobileLayout() {
  return window.innerWidth <= MOBILE_BREAKPOINT;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(value, Math.max(min, max)));
}

function setTimelineHeight(timeline, height) {
  timeline.style.flex = `0 0 ${height}px`;
  timeline.style.height = `${height}px`;
}

function updateTimelineButton(collapsed) {
  const button = document.getElementById("timelineToggleButton");
  if (button) {
    button.textContent = collapsed ? "▼ 開く" : "▲ 閉じる";
  }
}

function createHandle(className, parent) {
  let handle = parent.querySelector(
    `.${className.split(" ").join(".")}`
  );

  if (handle) return handle;

  handle = document.createElement("div");
  handle.className = className;
  handle.setAttribute("aria-label", "パネルサイズ変更");
  handle.setAttribute("role", "separator");
  handle.setAttribute("tabindex", "0");
  handle.style.touchAction = "none";

  parent.appendChild(handle);
  return handle;
}

export function initializePanelResizer() {
  const leftPanel = document.querySelector(".left-panel");
  const rightPanel = document.querySelector(".right-panel");
  const timeline = document.querySelector(".timeline-panel");
  const layout = document.querySelector(".editor-layout");

  if (!leftPanel || !rightPanel || !timeline || !layout) return;

  const sizes = loadPanelSizes();

  const leftHandle = createHandle(
    "panel-width-handle left-width-handle",
    leftPanel
  );

  const rightHandle = createHandle(
    "panel-width-handle right-width-handle",
    rightPanel
  );

  const timelineHandle = createHandle(
    "timeline-height-handle",
    timeline
  );

  function setDesktopColumns(left, right) {
    const rect = layout.getBoundingClientRect();

    const available =
      rect.width -
      DESKTOP_DIVIDER_WIDTH -
      MIN_CENTER_WIDTH;

    const safeLeft = clamp(
      left,
      190,
      available - 220
    );

    const safeRight = clamp(
      right,
      220,
      available - safeLeft
    );

    layout.style.gridTemplateColumns =
      `${safeLeft}px minmax(${MIN_CENTER_WIDTH}px, 1fr) ` +
      `${DESKTOP_DIVIDER_WIDTH}px ${safeRight}px`;

    sizes.leftWidth = safeLeft;
    sizes.rightWidth = safeRight;
  }

  function restoreSizes() {
    if (isMobileLayout()) {
      layout.style.gridTemplateColumns = "";

      if (Number.isFinite(sizes.leftWidth)) {
        leftPanel.style.width = `${clamp(
          sizes.leftWidth,
          170,
          window.innerWidth * 0.8
        )}px`;
      }

      if (Number.isFinite(sizes.rightWidth)) {
        rightPanel.style.width = `${clamp(
          sizes.rightWidth,
          190,
          window.innerWidth * 0.85
        )}px`;
      }

      if (Number.isFinite(sizes.timelineHeight)) {
        const height = clamp(
          sizes.timelineHeight,
          48,
          window.innerHeight * 0.55
        );
        setTimelineHeight(timeline, height);
      }

      if (sizes.timelineCollapsed === true) {
        setTimelineHeight(timeline, 48);
        timeline.classList.add("collapsed");
        updateTimelineButton(true);
      } else if (sizes.timelineCollapsed === false) {
        timeline.classList.remove("collapsed");
        updateTimelineButton(false);
      }
    } else {
      leftPanel.style.width = "";
      rightPanel.style.width = "";

      const columns = getComputedStyle(layout)
        .gridTemplateColumns
        .split(" ")
        .map(value => parseFloat(value))
        .filter(Number.isFinite);

      const left = Number.isFinite(sizes.leftWidth)
        ? sizes.leftWidth
        : columns[0] || 240;

      const right = Number.isFinite(sizes.rightWidth)
        ? sizes.rightWidth
        : columns[3] || 280;

      setDesktopColumns(left, right);

      if (Number.isFinite(sizes.timelineHeight)) {
        const height = clamp(
          sizes.timelineHeight,
          90,
          window.innerHeight * 0.6
        );
        setTimelineHeight(timeline, height);
      }
    }
  }

  restoreSizes();

  function setupResize(handle, callback) {
    let activePointerId = null;

    handle.addEventListener("pointerdown", event => {
      if (event.button !== undefined && event.button !== 0) return;

      activePointerId = event.pointerId;

      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        activePointerId = null;
        return;
      }

      event.preventDefault();
    });

    handle.addEventListener("pointermove", event => {
      if (activePointerId !== event.pointerId) return;
      if (!handle.hasPointerCapture(event.pointerId)) return;

      event.preventDefault();
      callback(event);
    });

    function release(event) {
      if (activePointerId !== event.pointerId) return;

      try {
        if (handle.hasPointerCapture(event.pointerId)) {
          handle.releasePointerCapture(event.pointerId);
        }
      } catch {
        // 既に解放されている場合
      }

      activePointerId = null;
    }

    handle.addEventListener("pointerup", release);
    handle.addEventListener("pointercancel", release);

    handle.addEventListener("lostpointercapture", () => {
      activePointerId = null;
    });
  }

  setupResize(leftHandle, event => {
    if (isMobileLayout()) {
      const width = clamp(
        event.clientX,
        170,
        window.innerWidth * 0.8
      );

      leftPanel.style.width = `${width}px`;
      sizes.leftWidth = width;
    } else {
      const rect = layout.getBoundingClientRect();

      const right = Number.isFinite(sizes.rightWidth)
        ? sizes.rightWidth
        : 280;

      const width = event.clientX - rect.left;

      setDesktopColumns(width, right);
    }

    savePanelSizes(sizes);
    window.dispatchEvent(new Event("resize"));
  });

  setupResize(rightHandle, event => {
    if (isMobileLayout()) {
      const width = clamp(
        window.innerWidth - event.clientX,
        190,
        window.innerWidth * 0.85
      );

      rightPanel.style.width = `${width}px`;
      sizes.rightWidth = width;
    } else {
      const rect = layout.getBoundingClientRect();

      const left = Number.isFinite(sizes.leftWidth)
        ? sizes.leftWidth
        : 240;

      const width = rect.right - event.clientX;

      setDesktopColumns(left, width);
    }

    savePanelSizes(sizes);
    window.dispatchEvent(new Event("resize"));
  });

  setupResize(timelineHandle, event => {
    const height = isMobileLayout()
      ? clamp(
          window.innerHeight - event.clientY,
          48,
          window.innerHeight * 0.55
        )
      : clamp(
          timeline.getBoundingClientRect().bottom - event.clientY,
          90,
          window.innerHeight * 0.6
        );

    timeline.classList.remove("collapsed");
    setTimelineHeight(timeline, height);

    sizes.timelineHeight = height;
    sizes.timelineCollapsed = false;

    updateTimelineButton(false);
    savePanelSizes(sizes);

    window.dispatchEvent(new Event("resize"));
  });

  window.addEventListener("resize", restoreSizes);
  window.addEventListener("orientationchange", restoreSizes);
}

export function initializeTimelineToggle() {
  const timeline = document.querySelector(".timeline-panel");
  const button = document.getElementById("timelineToggleButton");

  if (!timeline || !button) return;

  const sizes = loadPanelSizes();

  function setCollapsed(collapsed) {
    timeline.classList.toggle("collapsed", collapsed);

    if (collapsed) {
      setTimelineHeight(timeline, 48);
    } else {
      const maxHeight = isMobileLayout()
        ? window.innerHeight * 0.55
        : window.innerHeight * 0.6;

      const height = Number.isFinite(sizes.timelineHeight)
        ? clamp(sizes.timelineHeight, 90, maxHeight)
        : 260;

      setTimelineHeight(timeline, height);
      sizes.timelineHeight = height;
    }

    sizes.timelineCollapsed = collapsed;
    savePanelSizes(sizes);
    updateTimelineButton(collapsed);

    window.dispatchEvent(new Event("resize"));
  }

  if (isMobileLayout() && sizes.timelineCollapsed !== false) {
    setCollapsed(true);
  } else {
    updateTimelineButton(timeline.classList.contains("collapsed"));
  }

  if (button.dataset.panelToggleInitialized === "true") return;

  button.dataset.panelToggleInitialized = "true";

  button.addEventListener("click", () => {
    setCollapsed(!timeline.classList.contains("collapsed"));
  });
}

export function initializePanelReset() {
  const toolbar = document.querySelector(".canvas-controls");

  if (!toolbar || document.getElementById("panelResetButton")) return;

  const button = document.createElement("button");
  button.id = "panelResetButton";
  button.type = "button";
  button.className = "workspace-control-button";
  button.textContent = "サイズ初期化";

  button.addEventListener("click", () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.warn("保存データを初期化できませんでした", error);
    }

    const leftPanel = document.querySelector(".left-panel");
    const rightPanel = document.querySelector(".right-panel");
    const timeline = document.querySelector(".timeline-panel");
    const layout = document.querySelector(".editor-layout");

    if (leftPanel) leftPanel.style.width = "";
    if (rightPanel) rightPanel.style.width = "";

    if (layout) {
      layout.style.gridTemplateColumns = "";
    }

    if (timeline) {
      timeline.style.flex = "";
      timeline.style.height = "";

      const collapsed = isMobileLayout();
      timeline.classList.toggle("collapsed", collapsed);
      updateTimelineButton(collapsed);
    }

    window.dispatchEvent(new Event("resize"));
  });

  toolbar.appendChild(button);
}
