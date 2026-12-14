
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

  button.addEventListener("click", () => {
    const collapsed = timeline.classList.toggle("collapsed");

    button.textContent = collapsed
      ? "▼ 開く"
      : "▲ 閉じる";

    window.dispatchEvent(new Event("resize"));
  });
}
