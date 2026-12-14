
export function initializePanelResizer() {
  const layout = document.querySelector(".editor-layout");
  const handle = document.getElementById("panelResizeHandle");
  const canvasArea = document.querySelector(".canvas-area");

  if (!layout || !handle || !canvasArea) return;

  let startY = 0;
  let startHeight = 0;

  handle.addEventListener("pointerdown", event => {
    if (window.innerWidth > 600) return;

    startY = event.clientY;
    startHeight = canvasArea.getBoundingClientRect().height;

    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  handle.addEventListener("pointermove", event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;

    const delta = event.clientY - startY;
    const availableHeight = layout.clientHeight - handle.offsetHeight;

    const newHeight = Math.max(
      160,
      Math.min(startHeight + delta, availableHeight - 120)
    );

    layout.style.gridTemplateRows =
      `${newHeight}px ${handle.offsetHeight}px minmax(120px, 1fr)`;
  });

  function release(event) {
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
  }

  handle.addEventListener("pointerup", release);
  handle.addEventListener("pointercancel", release);
}

export function initializeTimelineToggle() {
  const timeline = document.querySelector(".timeline-panel");
  const layout = document.querySelector(".editor-layout");
  const button = document.getElementById("timelineToggleButton");

  if (!timeline || !layout || !button) return;

  if (window.innerWidth <= 600) {
    timeline.classList.add("collapsed");
    button.textContent = "▼ 開く";
  }

  button.addEventListener("click", () => {
    const isCollapsed = timeline.classList.toggle("collapsed");

    if (isCollapsed) {
      const headerHeight = window.innerWidth <= 600 ? 52 : 58;

      layout.style.height =
        `calc(100dvh - ${headerHeight}px - 36px - 42px)`;

      button.textContent = "▼ 開く";
    } else {
      layout.style.height = "";
      button.textContent = "▲ 閉じる";
    }

    window.dispatchEvent(new Event("resize"));
  });
}
