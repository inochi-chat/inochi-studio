
const CATEGORY_RULES = [
  { name: "ツール・基本操作", words: ["ツール", "選択", "移動", "回転", "拡大縮小"] },
  { name: "キャンバス・表示", words: ["キャンバス", "表示", "グリッド", "ズーム", "背景"] },
  { name: "パーツ編集", words: ["パーツ", "プロパティ", "レイヤー"] },
  { name: "色塗り・マスク", words: ["ペイント", "ブラシ", "色", "カラー", "マスク", "パレット"] },
  { name: "メッシュ・変形", words: ["メッシュ", "デフォーマ", "頂点", "変形"] },
  { name: "アニメーション", words: ["アニメーション", "パラメータ", "物理", "タイムライン", "キーフレーム"] },
  { name: "素材・書き出し", words: ["画像", "素材", "読み込み", "書き出し", "AI"] }
];

function getHeading(section) {
  return section.querySelector(
    ".panel-title, .panel-heading, h2, h3"
  );
}

function getSectionTitle(section) {
  const heading = getHeading(section);
  if (!heading) return "その他の設定";

  const label = heading.querySelector("span");
  return (label?.textContent || heading.textContent || "").trim()
    .replace(/[＋+]/g, "")
    .trim() || "その他の設定";
}

function getCategory(title) {
  const normalized = title.toLowerCase();

  for (const category of CATEGORY_RULES) {
    if (category.words.some(word =>
      normalized.includes(word.toLowerCase())
    )) {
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
      min-height: 44px;
      padding: 9px 12px;
      border: 1px solid #62577e;
      border-radius: 9px;
      outline: none;
      background: #302b45;
      color: #fff;
      font-size: 16px;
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
      min-height: 42px;
      border: 1px solid #62577e;
      border-radius: 8px;
      background: #302b45;
      color: #eee8ff;
      font-size: 13px;
      touch-action: manipulation;
    }

    .settings-organizer-category {
      margin: 12px 10px 5px;
      padding: 6px 8px;
      border-left: 3px solid #a78bfa;
      color: #cbbaff;
      font-size: 12px;
      font-weight: 700;
    }

    .settings-organizer-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      min-height: 42px;
      margin-top: 5px;
      padding: 8px 10px;
      border: 1px solid #49415f;
      border-radius: 8px;
      background: #29253b;
      color: #f1edff;
      text-align: left;
      font-size: 14px;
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

    .settings-organizer-hidden {
      display: none !important;
    }

    .settings-organizer-empty {
      padding: 16px 10px;
      color: #aaa3bd;
      font-size: 13px;
      text-align: center;
    }

    @media (max-width: 600px) {
      .settings-organizer {
        padding: 8px;
      }

      .settings-organizer-toggle {
        min-height: 46px;
        font-size: 15px;
      }

      .settings-organizer-actions button {
        min-height: 44px;
      }
    }
  `;

  document.head.appendChild(style);
}

function preparePanel(panel, panelName) {
  if (!panel || panel.dataset.settingsOrganized === "true") return;

  const sections = [
    ...panel.querySelectorAll(
      ":scope > .panel-section, :scope > .editor-section"
    )
  ];

  if (!sections.length) return;

  const searchBox = document.createElement("div");
  searchBox.className = "settings-organizer";

  const title = document.createElement("div");
  title.className = "settings-organizer-title";
  title.textContent = `${panelName}を検索・整理`;

  const searchInput = document.createElement("input");
  searchInput.className = "settings-organizer-search";
  searchInput.type = "search";
  searchInput.placeholder = "設定項目を検索...";
  searchInput.setAttribute("aria-label", `${panelName}を検索`);

  const actions = document.createElement("div");
  actions.className = "settings-organizer-actions";

  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.textContent = "すべて開く";
  openButton.dataset.organizerAction = "open";

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.textContent = "すべて閉じる";
  closeButton.dataset.organizerAction = "close";

  actions.append(openButton, closeButton);
  searchBox.append(title, searchInput, actions);
  panel.prepend(searchBox);

  const records = [];
  let currentCategory = null;
  let currentCategorySections = [];
  const categoryGroups = [];

  function finishCategoryGroup() {
    if (!currentCategory || !currentCategorySections.length) return;

    categoryGroups.push({
      name: currentCategory,
      sections: [...currentCategorySections],
      label: null
    });
  }

  sections.forEach((section, index) => {
    const sectionTitle = getSectionTitle(section);
    const category = getCategory(sectionTitle);

    if (category !== currentCategory) {
      finishCategoryGroup();

      currentCategory = category;
      currentCategorySections = [];

      const categoryLabel = document.createElement("div");
      categoryLabel.className = "settings-organizer-category";
      categoryLabel.textContent = category;

      panel.insertBefore(categoryLabel, section);

      categoryGroups.push({
        name: category,
        sections: currentCategorySections,
        label: categoryLabel
      });
    }

    const heading = getHeading(section);
    const content = document.createElement("div");
    content.className = "settings-organizer-content";
    content.id = `settings-organizer-content-${index}`;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "settings-organizer-toggle";
    toggle.textContent = sectionTitle;
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-controls", content.id);

    while (section.firstChild) {
      const child = section.firstChild;

      if (child === heading) {
        if (heading.classList.contains("panel-heading")) {
          const headingLabel = heading.querySelector("span");
          headingLabel?.remove();

          if (heading.children.length || heading.textContent.trim()) {
            content.appendChild(heading);
          }
        }
      } else {
        content.appendChild(child);
      }
    }

    section.append(toggle, content);

    section.dataset.settingsTitle = sectionTitle;
    section.dataset.settingsCategory = category;

    const record = { section, toggle, content, category };
    records.push(record);
    currentCategorySections.push(record);

    toggle.addEventListener("click", () => {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isOpen));
      content.hidden = isOpen;
    });
  });

  finishCategoryGroup();

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim().toLowerCase();
    let visibleCount = 0;

    records.forEach(record => {
      const matches = !query ||
        record.section.textContent.toLowerCase().includes(query) ||
        record.category.toLowerCase().includes(query) ||
        record.section.dataset.settingsTitle.toLowerCase().includes(query);

      record.section.classList.toggle(
        "settings-organizer-hidden",
        !matches
      );

      if (matches) {
        visibleCount++;

        if (query) {
          record.toggle.setAttribute("aria-expanded", "true");
          record.content.hidden = false;
        }
      }
    });

    categoryGroups.forEach(group => {
      const hasVisible = group.sections.some(record =>
        !record.section.classList.contains("settings-organizer-hidden")
      );

      group.label?.classList.toggle(
        "settings-organizer-hidden",
        !hasVisible
      );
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

  actions.addEventListener("click", event => {
    const button = event.target.closest("[data-organizer-action]");
    if (!button) return;

    const shouldOpen = button.dataset.organizerAction === "open";

    records.forEach(record => {
      if (record.section.classList.contains("settings-organizer-hidden")) {
        return;
      }

      record.toggle.setAttribute(
        "aria-expanded",
        String(shouldOpen)
      );

      record.content.hidden = !shouldOpen;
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
