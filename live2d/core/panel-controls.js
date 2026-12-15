
const STORAGE_KEY = "inochiStudioPanelSizes";

function loadPanelSizes() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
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

export function initializePanelResizer() {
  const leftPanel = document.querySelector(".left-panel");
  const rightPanel = document.querySelector(".right-panel");
  const timeline = document.querySelector(".timeline-panel");

  if (!leftPanel || !rightPanel || !timeline) return;

  let sizes = loadPanelSizes();

  function createHandle(className, parent) {
    const handle = document.createElement("div");
    handle.className = className;
    handle.setAttribute("aria-label", "パネルサイズ変更");
    parent.appendChild(handle);
    return handle;
  }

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

  // 保存済みサイズを復元
  if (window.innerWidth <= 600) {
    if (Number.isFinite(sizes.leftWidth)) {
      const width = Math.max(
        170,
        Math.min(sizes.leftWidth, window.innerWidth * 0.8)
      );
      leftPanel.style.width = `${width}px`;
    }

    if (Number.isFinite(sizes.rightWidth)) {
      const width = Math.max(
        190,
        Math.min(sizes.rightWidth, window.innerWidth * 0.85)
      );
      rightPanel.style.width = `${width}px`;
    }

    if (Number.isFinite(sizes.timelineHeight)) {
      const height = Math.max(
        48,
        Math.min(sizes.timelineHeight, window.innerHeight * 0.55)
      );

      timeline.style.flex = `0 0 ${height}px`;
      timeline.style.height = `${height}px`;
    }
  }

  setupResize(leftHandle, event => {
    const width = Math.max(
      170,
      Math.min(event.clientX, window.innerWidth * 0.8)
    );

    leftPanel.style.width = `${width}px`;
    sizes.leftWidth = width;
    savePanelSizes(sizes);
  });

  setupResize(rightHandle, event => {
    const width = Math.max(
      190,
      Math.min(
        window.innerWidth - event.clientX,
        window.innerWidth * 0.85
      )
    );

    rightPanel.style.width = `${width}px`;
    sizes.rightWidth = width;
    savePanelSizes(sizes);
  });

  timelineHandle.addEventListener("pointerdown", event => {
    if (window.innerWidth > 600) return;

    timeline.classList.remove("collapsed");

    const button = document.getElementById("timelineToggleButton");
    if (button) button.textContent = "▲ 閉じる";

    timelineHandle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  timelineHandle.addEventListener("pointermove", event => {
    if (!timelineHandle.hasPointerCapture(event.pointerId)) return;
    if (window.innerWidth > 600) return;

    const height = Math.max(
      48,
      Math.min(
        window.innerHeight - event.clientY,
        window.innerHeight * 0.55
      )
    );

    timeline.style.flex = `0 0 ${height}px`;
    timeline.style.height = `${height}px`;

    sizes.timelineHeight = height;
    sizes.timelineCollapsed = false;
    savePanelSizes(sizes);

    window.dispatchEvent(new Event("resize"));
  });

  function releaseTimeline(event) {
    if (timelineHandle.hasPointerCapture(event.pointerId)) {
      timelineHandle.releasePointerCapture(event.pointerId);
    }
  }

  timelineHandle.addEventListener("pointerup", releaseTimeline);
  timelineHandle.addEventListener("pointercancel", releaseTimeline);

  function setupResize(handle, resizeCallback) {
    handle.addEventListener("pointerdown", event => {
      if (window.innerWidth > 600) return;

      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    handle.addEventListener("pointermove", event => {
      if (!handle.hasPointerCapture(event.pointerId)) return;

      resizeCallback(event);
      window.dispatchEvent(new Event("resize"));
    });

    function release(event) {
      if (handle.hasPointerCapture(event.pointerId)) {
        handle.releasePointerCapture(event.pointerId);
      }
    }

    handle.addEventListener("pointerup", release);
    handle.addEventListener("pointercancel", release);
  }
}

export function initializeTimelineToggle() {
  const timeline = document.querySelector(".timeline-panel");
  const button = document.getElementById("timelineToggleButton");

  if (!timeline || !button) return;

  let sizes = loadPanelSizes();

  function setCollapsed(collapsed) {
    timeline.classList.toggle("collapsed", collapsed);

    if (collapsed) {
      timeline.style.flex = "0 0 48px";
      timeline.style.height = "48px";
      button.textContent = "▼ 開く";
    } else {
      const height = Number.isFinite(sizes.timelineHeight)
        ? sizes.timelineHeight
        : 165;

      timeline.style.flex = `0 0 ${height}px`;
      timeline.style.height = `${height}px`;
      button.textContent = "▲ 閉じる";
    }

    sizes.timelineCollapsed = collapsed;
    savePanelSizes(sizes);

    window.dispatchEvent(new Event("resize"));
  }

  if (window.innerWidth <= 600) {
    setCollapsed(sizes.timelineCollapsed !== false);
  }

  button.addEventListener("click", () => {
    setCollapsed(!timeline.classList.contains("collapsed"));
  });
}

// パネルサイズを初期状態に戻す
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
    const timelineButton = document.getElementById("timelineToggleButton");

    if (leftPanel) leftPanel.style.width = "";
    if (rightPanel) rightPanel.style.width = "";

    if (timeline) {
      timeline.style.flex = "";
      timeline.style.height = "";

      const collapsed = window.innerWidth <= 600;
      timeline.classList.toggle("collapsed", collapsed);

      if (timelineButton) {
        timelineButton.textContent = collapsed ? "▼ 開く" : "▲ 閉じる";
      }
    }

    window.dispatchEvent(new Event("resize"));
  });

  toolbar.appendChild(button);
}

function loadPanelSizes() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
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
