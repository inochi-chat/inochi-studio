
export function initializeSettingsPanelLayout() {
  if (document.getElementById("settingsPanelLayoutStyles")) return;

  const style = document.createElement("style");
  style.id = "settingsPanelLayoutStyles";

  style.textContent = `
    @media (max-width: 820px) {
      .left-panel,
      .right-panel {
        max-height: 55dvh !important;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
      }

      .settings-organizer {
        position: sticky;
        top: 0;
        z-index: 30;
      }

      .settings-organizer-search {
        width: 100%;
        min-height: 46px;
        font-size: 16px;
      }

      .settings-organizer-toggle {
        min-height: 46px;
        padding: 10px 12px;
      }

      .settings-organizer-actions button {
        min-height: 44px;
      }

      .left-panel .panel-section,
      .right-panel .panel-section {
        min-width: 0;
        box-sizing: border-box;
      }

      .left-panel *,
      .right-panel * {
        max-width: 100%;
        box-sizing: border-box;
      }

      .left-panel input,
      .right-panel input,
      .left-panel select,
      .right-panel select,
      .left-panel textarea,
      .right-panel textarea {
        max-width: 100%;
      }
    }

    @media (max-width: 380px) {
      .left-panel,
      .right-panel {
        max-height: 52dvh !important;
      }

      .settings-organizer {
        padding: 7px;
      }

      .settings-organizer-title {
        font-size: 12px;
      }
    }
  `;

  document.head.appendChild(style);

  console.log("Settings Panel Layout: Ready");
}
