
const CATEGORY_RULES = [
  { name: "キャンバス・表示", words: ["キャンバス", "表示", "グリッド", "ズーム", "背景"] },
  { name: "パーツ編集", words: ["パーツ", "変形", "プロパティ", "レイヤー"] },
  { name: "色塗り・マスク", words: ["ペイント", "ブラシ", "色", "カラー", "マスク", "パレット"] },
  { name: "メッシュ・変形", words: ["メッシュ", "デフォーマ", "頂点", "変形"] },
  { name: "アニメーション", words: ["アニメーション", "パラメータ", "物理", "タイムライン", "キーフレーム"] },
  { name: "素材・書き出し", words: ["画像", "素材", "読み込み", "書き出し", "AI"] }
];

function getSectionTitle(section) {
  const heading = section.querySelector(
    ".panel-title, .panel-heading, h2, h3"
  );

  return heading?.textContent?.trim() || "その他の設定";
}

function getCategory(title) {
  const normalized = title.toLowerCase();

  for (const category of CATEGORY_RULES) {
    if (category.words.some(word => normalized.includes(word.toLowerCase()))) {
      return category.name;
    }
  }

  return "その他";
}

function addOrganizerStyles() {
  if (document.getElementById("settingsOrganizerStyles")) return;

  const style = document.createElement("style");
  style.id = "settingsOrganizerStyles";

  style.textContent = `
    .settings-organizer {
      position: sticky;
      top: 0;
      z-index: 20;
      padding: 10px;
      background: #201d32;
      border-bottom: 1px solid #49415f;
    }

    .settings-organizer-title {
      margin-bottom: 8px;
      color: #e8ddff;
      font-size: 13px;
      font-weight: 700;
    }

    .settings-organizer-search {
      box-sizing: border-box;
      width: 100%;
      min-height: 42px;
      padding: 9px 12px;
      border: 1px solid #62577e;
      border-radius: 9px;
      outline: none;
      background: #302b45;
      color: #fff;
      font-size: 14px;
    }

    .settings-organizer-search:focus {
      border-color: #b49aff;
      box-shadow: 0 0 0 2px rgba(180,154,255,.2);
    }

    .settings-organizer-actions {
      display: flex;
      gap: 8px;
      margin-top: 8px;
    }

    .settings-organizer-actions button {
      flex: 1;
      min-height: 36px;
      border: 1px solid #62577e;
      border-radius: 8px;
      background: #302b45;
      color: #eee8ff;
      font-size: 12px;
    }

    .settings-organizer-category {
      margin: 12px 10px 5px;
      padding: 5px 8px;
      border-left: 3px solid #a78bfa;
      color: #cbbaff;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .04em;
    }

    .settings-organizer-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      min-height: 38px;
      margin-top: 5px;
      padding: 7px 10px;
      border: 1px solid #49415f;
      border-radius: 8px;
      background: #29253b;
      color: #f1edff;
      text-align: left;
      font-size: 13px;
      font-weight: 600;
      touch-action: manipulation;
    }

    .settings-organizer-toggle::after {
      content: "⌄";
      color: #c5b5ff;
      font-size: 18px;
    }

    .settings-organizer-toggle[aria-expanded="true"]::after {
      content: "⌃";
    }

    .settings-organizer-content {
      min-width: 0;
    }

    .settings-organizer-content[hidden] {
      display: none !important;
    }

    .settings-organizer-empty {
      padding: 14px 10px;
      color: #aaa3bd;
      font-size: 12px;
      text-align: center;
    }

    .settings-organizer-hidden {
      display: none !important;
    }

    @media (max-width: 600px) {
      .settings-organizer {
        padding: 8px;
      }

      .settings-organizer-search {
        min-height: 46px;
        font-size: 16px;
      }

      .settings-organizer-toggle {
        min-height: 44px;
        font-size: 14px;
      }

      .settings-organizer-actions button {
        min-height: 42px;
      }
    }
  `;

  document.head.appendChild(style);
}

function preparePanel(panel, panelName) {
  if (!panel || panel.dataset.settingsOrganized === "true") return;

  const sections = [...panel.querySelectorAll(":scope > .panel-section, :scope > .editor-section")];

  if (!sections.length) return;

  const searchBox = document.createElement("div");
  searchBox.className = "settings-organizer";
  searchBox.innerHTML = `
    <div class="settings-organizer-title">${panelName}を検索・整理</div>
    <input
      class="settings-organizer-search"
      type="search"
      placeholder="設定項目を検索..."
      aria-label="${panelName}を検索"
    >
    <div class="settings-organizer-actions">
      <button type="button" data-organizer-action="open">すべて開く</button>
      <button type="button" data-organizer-action="close">すべて閉じる</button>
    </div>
  `;

  panel.prepend(searchBox);

  const searchInput = searchBox.querySelector("input");
  const groups = new Map();

  sections.forEach((section, index) => {
    const title = getSectionTitle(section);
    const category = getCategory(title);

    if (!groups.has(category)) {
      const label = document.createElement("div");
      label.className = "settings-organizer-category";
      label.textContent = category;
      panel.insertBefore(label, section);
      groups.set(category, []);
    }

    const content = document.createElement("div");
    content.className = "settings-organizer-content";

    while (section.firstChild) {
      content.appendChild(section.firstChild);
    }

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "settings-organizer-toggle";
    toggle.textContent = title;
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-controls", `settings-content-${panelName}-${index}`);

    content.id = `settings-content-${panelName}-${index}`;

    section.append(toggle, content);
    section.dataset.settingsTitle = title;
    section.dataset.settingsCategory = category;

    toggle.addEventListener("click", () => {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isOpen));
      content.hidden = isOpen;
    });

    groups.get(category).push({ section, toggle, content });
  });

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim().toLowerCase();
    let visibleCount = 0;

    sections.forEach(section => {
      const matches = !query ||
        section.textContent.toLowerCase().includes(query) ||
        section.dataset.settingsCategory.toLowerCase().includes(query);

      section.classList.toggle("settings-organizer-hidden", !matches);

      if (matches) {
        visibleCount++;
        const toggle = section.querySelector(".settings-organizer-toggle");
        const content = section.querySelector(".settings-organizer-content");

        if (query) {
          toggle.setAttribute("aria-expanded", "true");
          content.hidden = false;
        }
      }
    });

    panel.querySelectorAll(".settings-organizer-category").forEach(label => {
      const category = label.textContent;
      const hasVisible = sections.some(section =>
        section.dataset.settingsCategory === category &&
        !section.classList.contains("settings-organizer-hidden")
      );

      label.classList.toggle("settings-organizer-hidden", !hasVisible);
    });

    let empty = panel.querySelector(".settings-organizer-empty");

    if (visibleCount === 0) {
      if (!empty) {
        empty = document.createElement("div");
        empty.className = "settings-organizer-empty";
        empty.textContent = "一致する設定がありません";
        panel.appendChild(empty);
      }
    } else {
      empty?.remove();
    }
  });

  searchBox.querySelectorAll("[data-organizer-action]").forEach(button => {
    button.addEventListener("click", () => {
      const open = button.dataset.organizerAction === "open";

      sections.forEach(section => {
        if (section.classList.contains("settings-organizer-hidden")) return;

        const toggle = section.querySelector(".settings-organizer-toggle");
        const content = section.querySelector(".settings-organizer-content");

        toggle.setAttribute("aria-expanded", String(open));
        content.hidden = !open;
      });
    });
  });

  panel.dataset.settingsOrganized = "true";
}

export function initializeSettingsOrganizer() {
  addOrganizerStyles();

  preparePanel(
    document.querySelector(".left-panel"),
    "ツール・パーツ"
  );

  preparePanel(
    document.querySelector(".right-panel"),
    "プロパティ・設定"
  );

  console.log("Settings Organizer: Ready");
}
