
export function initializeWorkspaceControls() {
  const toolbar = document.querySelector(".canvas-controls");
  const leftPanel = document.querySelector(".left-panel");
  const rightPanel = document.querySelector(".right-panel");
  const timeline = document.querySelector(".timeline-panel");

  if (!toolbar || !leftPanel || !rightPanel || !timeline) {
    console.warn("画面切り替え機能を初期化できませんでした");
    return;
  }

  const mobileQuery = window.matchMedia("(max-width: 600px)");

  function setupMobileDock() {
    let dock = document.getElementById("mobileWorkspaceDock");

    if (!dock) {
      dock = document.createElement("nav");
      dock.id = "mobileWorkspaceDock";
      dock.className = "mobile-workspace-dock";

      const buttons = [
        { id: "mobileToolsButton", label: "ツール・パーツ", panel: "tools" },
        { id: "mobilePropertiesButton", label: "設定", panel: "properties" },
        { id: "mobileClosePanelButton", label: "閉じる", panel: "close" }
      ];

      buttons.forEach(item => {
        const button = document.createElement("button");
        button.type = "button";
        button.id = item.id;
        button.textContent = item.label;

        button.addEventListener("click", () => {
          document.body.classList.remove(
            "mobile-panel-tools",
            "mobile-panel-properties"
          );

          if (item.panel === "tools") {
            document.body.classList.add("mobile-panel-tools");
          }

          if (item.panel === "properties") {
            document.body.classList.add("mobile-panel-properties");
          }

          dock.querySelectorAll("button").forEach(btn => {
            btn.classList.toggle("active", btn === button);
          });
        });

        dock.appendChild(button);
      });

      document.body.appendChild(dock);
    }

    return dock;
  }

  function updateLayout() {
    const isMobile = mobileQuery.matches;

    document.body.classList.remove(
      "mobile-panel-tools",
      "mobile-panel-properties"
    );

    const dock = setupMobileDock();
    dock.style.display = isMobile ? "flex" : "none";

    if (isMobile) {
      document.body.classList.add("hide-tools", "hide-properties");
    } else {
      document.body.classList.remove("hide-tools", "hide-properties");
    }

    dock.querySelectorAll("button").forEach(button => {
      button.classList.remove("active");
    });
  }

  const controls = [
    {
      label: "ツールを隠す",
      activeLabel: "ツールを表示",
      className: "hide-tools",
      active: false
    },
    {
      label: "設定を隠す",
      activeLabel: "設定を表示",
      className: "hide-properties",
      active: false
    },
    {
      label: "集中表示",
      activeLabel: "通常表示",
      className: "workspace-focus",
      active: false
    }
  ];

  controls.forEach(control => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "workspace-control-button";
    button.textContent = control.label;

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

  updateLayout();

  if (mobileQuery.addEventListener) {
    mobileQuery.addEventListener("change", updateLayout);
  } else {
    mobileQuery.addListener(updateLayout);
  }
}
