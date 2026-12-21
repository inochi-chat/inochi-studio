
const STORAGE_KEY = "inochiStudioPanelSizes";
const MOBILE_BREAKPOINT = 820;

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
  let handle = parent.querySelector(`.${className.split(" ").join(".")}`);

  if (handle) return handle;

  handle = document.createElement("div");
  handle.className = className;
  handle.setAttribute("aria-label", "パネルサイズ変更");
  handle.setAttribute("role", "separator");
  handle.style.touchAction = "none";

  parent.appendChild(handle);
  return handle;
}

export function initializePanelResizer() {
  const leftPanel = document.querySelector(".left-panel");
  const rightPanel = document.querySelector(".right-panel");
  const timeline = document.querySelector(".timeline-panel");

  if (!leftPanel || !rightPanel || !timeline) return;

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

  function restoreSizes() {
    if (!isMobileLayout()) return;

    if (Number.isFinite(sizes.leftWidth)) {
      const width = clamp(
        sizes.leftWidth,
        170,
        window.innerWidth * 0.8
      );
      leftPanel.style.width = `${width}px`;
    }

    if (Number.isFinite(sizes.rightWidth)) {
      const width = clamp(
        sizes.rightWidth,
        190,
        window.innerWidth * 0.85
      );
      rightPanel.style.width = `${width}px`;
    }

    if (sizes.timelineCollapsed === true) {
      setTimelineHeight(timeline, 48);
      timeline.classList.add("collapsed");
      updateTimelineButton(true);
    } else if (Number.isFinite(sizes.timelineHeight)) {
      const height = clamp(
        sizes.timelineHeight,
        48,
        window.innerHeight * 0.55
      );
      setTimelineHeight(timeline, height);
      timeline.classList.remove("collapsed");
      updateTimelineButton(false);
    }
  }

  restoreSizes();

  function setupResize(handle, callback) {
    let activePointerId = null;

    handle.addEventListener("pointerdown", event => {
      if (!isMobileLayout()) return;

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
        // ポインターが既に解放されている場合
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
    const width = clamp(
      event.clientX,
      170,
      window.innerWidth * 0.8
    );

    leftPanel.style.width = `${width}px`;

    sizes.leftWidth = width;
    savePanelSizes(sizes);

    window.dispatchEvent(new Event("resize"));
  });

  setupResize(rightHandle, event => {
    const width = clamp(
      window.innerWidth - event.clientX,
      190,
      window.innerWidth * 0.85
    );

    rightPanel.style.width = `${width}px`;

    sizes.rightWidth = width;
    savePanelSizes(sizes);

    window.dispatchEvent(new Event("resize"));
  });

  let timelinePointerId = null;

  timelineHandle.addEventListener("pointerdown", event => {
    if (!isMobileLayout()) return;

    timelinePointerId = event.pointerId;

    timeline.classList.remove("collapsed");
    sizes.timelineCollapsed = false;
    updateTimelineButton(false);

    try {
      timelineHandle.setPointerCapture(event.pointerId);
    } catch {
      timelinePointerId = null;
      return;
    }

    event.preventDefault();
  });

  timelineHandle.addEventListener("pointermove", event => {
    if (timelinePointerId !== event.pointerId) return;
    if (!timelineHandle.hasPointerCapture(event.pointerId)) return;
    if (!isMobileLayout()) return;

    event.preventDefault();

    const height = clamp(
      window.innerHeight - event.clientY,
      48,
      window.innerHeight * 0.55
    );

    setTimelineHeight(timeline, height);

    sizes.timelineHeight = height;
    sizes.timelineCollapsed = false;
    savePanelSizes(sizes);

    window.dispatchEvent(new Event("resize"));
  });

  function releaseTimeline(event) {
    if (timelinePointerId !== event.pointerId) return;

    try {
      if (timelineHandle.hasPointerCapture(event.pointerId)) {
        timelineHandle.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ポインターが既に解放されている場合
    }

    timelinePointerId = null;
  }

  timelineHandle.addEventListener("pointerup", releaseTimeline);
  timelineHandle.addEventListener("pointercancel", releaseTimeline);
  timelineHandle.addEventListener("lostpointercapture", () => {
    timelinePointerId = null;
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
      const height = Number.isFinite(sizes.timelineHeight)
        ? clamp(sizes.timelineHeight, 48, window.innerHeight * 0.55)
        : 165;

      setTimelineHeight(timeline, height);
    }

    sizes.timelineCollapsed = collapsed;
    savePanelSizes(sizes);
    updateTimelineButton(collapsed);

    window.dispatchEvent(new Event("resize"));
  }

  if (isMobileLayout()) {
    setCollapsed(sizes.timelineCollapsed !== false);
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

    if (leftPanel) leftPanel.style.width = "";
    if (rightPanel) rightPanel.style.width = "";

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
