
export function initializeWorkspaceControls() {
  const layout = document.querySelector(".editor-layout");
  const toolbar = document.querySelector(".canvas-controls");
  const leftPanel = document.querySelector(".left-panel");
  const rightPanel = document.querySelector(".right-panel");
  const timeline = document.querySelector(".timeline-panel");

  if (!layout || !toolbar || !leftPanel || !rightPanel || !timeline) {
    console.warn("画面切り替え機能を初期化できませんでした");
    return;
  }

  const controls = [
    {
      label: "ツールを隠す",
      className: "hide-tools",
      active: false,
      activeLabel: "ツールを表示"
    },
    {
      label: "設定を隠す",
      className: "hide-properties",
      active: false,
      activeLabel: "設定を表示"
    },
    {
      label: "集中表示",
      className: "workspace-focus",
      active: false,
      activeLabel: "通常表示"
    }
  ];

  controls.forEach(control => {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = control.label;
    button.className = "workspace-control-button";

    button.addEventListener("click", () => {
      control.active = !control.active;

      document.body.classList.toggle(
        control.className,
        control.active
      );

      button.textContent = control.active
        ? control.activeLabel
        : control.label;

      window.dispatchEvent(new Event("resize"));
    });

    toolbar.appendChild(button);
  });
}
