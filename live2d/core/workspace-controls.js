
export function initializeWorkspaceControls() {
  const toolbar = document.querySelector(".canvas-controls");
  const leftPanel = document.querySelector(".left-panel");
  const rightPanel = document.querySelector(".right-panel");
  const timeline = document.querySelector(".timeline-panel");

  if (!toolbar || !leftPanel || !rightPanel || !timeline) {
    console.warn("画面切り替え機能を初期化できませんでした");
    return;
  }

  const isMobile = window.matchMedia("(max-width: 600px)").matches;

  const controls = [
    {
      label: "ツールを隠す",
      activeLabel: "ツールを表示",
      className: "hide-tools",
      active: isMobile
    },
    {
      label: "設定を隠す",
      activeLabel: "設定を表示",
      className: "hide-properties",
      active: isMobile
    },
    {
      label: "集中表示",
      activeLabel: "通常表示",
      className: "workspace-focus",
      active: false
    }
  ];

  controls.forEach(control => {
    document.body.classList.toggle(
      control.className,
      control.active
    );

    const button = document.createElement("button");

    button.type = "button";
    button.className = "workspace-control-button";
    button.textContent = control.active
      ? control.activeLabel
      : control.label;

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
