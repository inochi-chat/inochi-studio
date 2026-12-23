
const CATEGORY_RULES = [
  { name: "ツール・基本操作", words: ["ツール", "選択", "移動", "回転", "拡大縮小"] },
  { name: "キャンバス・表示", words: ["キャンバス", "表示", "グリッド", "ズーム", "背景"] },
  { name: "パーツ編集", words: ["パーツ", "プロパティ", "レイヤー"] },
  { name: "色塗り・マスク", words: ["ペイント", "ブラシ", "色", "カラー", "マスク", "パレット"] },
  { name: "メッシュ・変形", words: ["メッシュ", "デフォーマ", "頂点", "変形"] },
  { name: "アニメーション", words: ["アニメーション", "パラメータ", "物理", "タイムライン", "キーフレーム"] },
  { name: "素材・書き出し", words: ["画像", "素材", "読み込み", "書き出し", "AI"] }
];

const FAVORITES_KEY = "inochi-settings-favorites-v1";

function loadFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function saveFavorites(favorites) {
  try {
    localStorage.setItem(
      FAVORITES_KEY,
      JSON.stringify([...favorites])
    );
  } catch (error) {
    console.warn("お気に入りを保存できませんでした", error);
  }
}

function getHeading(section) {
  return section.querySelector(".panel-title, .panel-heading, h2, h3");
}

function getSectionTitle(section) {
  const heading = getHeading(section);
  if (!heading) return "その他の設定";

  const label = heading.querySelector("span");

  return (label?.textContent || heading.textContent || "")
    .trim()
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

function addStyles() {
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
      background: #302b45;
      color: #fff;
      font-size: 16px;
    }

    .settings-organizer-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      margin-top: 8px;
    }

    .settings-organizer-actions button {
      flex: 1 1 42%;
      min-width: 0;
      min-height: 42px;
      padding: 7px;
      border: 1px solid #62577e;
      border-radius: 8px;
      background: #302b45;
      color: #eee8ff;
      font-size: 12px;
      touch-action: manipulation;
    }

    .settings-organizer-actions button.active {
      border-color: #b49aff;
      background: #51416f;
      color: #fff;
    }

    .settings-organizer-category {
      margin: 12px 10px 5px;
      padding: 6px 8px;
      border-left: 3px solid #a78bfa;
      color: #cbbaff;
      font-size: 12px;
      font-weight: 700;
    }

    .settings-organizer-item {
      display: flex;
      align-items: stretch;
      gap: 5px;
      margin: 5px 8px;
    }

    .settings-organizer-toggle {
      flex: 1;
      min-width: 0;
      min-height: 44px;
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
      content: "　⌄";
      color: #c5b5ff;
    }

    .settings-organizer-toggle[aria-expanded="true"]::after {
      content: "　⌃";
    }

    .settings-organizer-star {
      flex: 0 0 44px;
      min-height: 44px;
      border: 1px solid #49415f;
      border-radius: 8px;
      background: #29253b;
      color: #aaa3bd;
      font-size: 20px;
      touch-action: manipulation;
    }

    .settings-organizer-star.active {
      color: #ffd66b;
      border-color: #9b8042;
      background: #403626;
    }

    .settings-organizer-content {
      min-width: 0;
    }

    .settings-organizer-content[hidden],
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

      .settings-organizer-toggle,
      .settings-organizer-star {
        min-height: 46px;
      }

      .settings-organizer-toggle {
        font-size: 15px;
      }

      .settings-organizer-actions button {
        min-height: 44px;
      }
    }
  `;

  document.head.appendChild(style);
}

function preparePanel(panel, panelName, favorites) {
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

  function createAction(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.dataset.action = action;
    return button;
  }

  const openButton = createAction("すべて開く", "open");
  const closeButton = createAction("すべて閉じる", "close");
  const favoriteButton = createAction("★ お気に入りのみ", "favorites");
  const resetButton = createAction("初期状態に戻す", "reset");

  actions.append(
    openButton,
    closeButton,
    favoriteButton,
    resetButton
  );

  searchBox.append(title, searchInput, actions);
  panel.prepend(searchBox);

  const records = [];
  let favoritesOnly = false;
  let emptyMessage = null;

  sections.forEach((section, index) => {
    const sectionTitle = getSectionTitle(section);
    const category = getCategory(sectionTitle);
    const favoriteId = `${panelName}:${index}:${sectionTitle}`;

    const heading = getHeading(section);

    const item = document.createElement("div");
    item.className = "settings-organizer-item";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "settings-organizer-toggle";
    toggle.textContent = sectionTitle;
    toggle.setAttribute("aria-expanded", "true");

    const star = document.createElement("button");
    star.type = "button";
    star.className = "settings-organizer-star";
    star.textContent = favorites.has(favoriteId) ? "★" : "☆";
    star.setAttribute("aria-label", "お気に入り登録");
    star.setAttribute(
      "aria-pressed",
      String(favorites.has(favoriteId))
    );

    if (favorites.has(favoriteId)) {
      star.classList.add("active");
    }

    const content = document.createElement("div");
    content.className = "settings-organizer-content";
    content.id = `settings-organizer-content-${panelName}-${index}`;

    toggle.setAttribute("aria-controls", content.id);

    // 見出しは種類によらず必ず取り除く。
    // 以前は panel-heading 以外の見出し（h2/h3等）が残り続け、
    // while ループが無限に回って画面が固まっていた。
    let guard = 0;
    while (section.firstChild && guard++ < 10000) {
      const child = section.firstChild;

      if (child === heading) {
        heading.remove();
        if (heading.classList.contains("panel-heading")) {
          heading.querySelector("span")?.remove();

          if (heading.children.length || heading.textContent.trim()) {
            content.appendChild(heading);
          }
        }
      } else {
        content.appendChild(child);
      }
    }

    item.append(toggle, star);
    section.append(item, content);

    section.dataset.settingsTitle = sectionTitle;
    section.dataset.settingsCategory = category;

    const record = {
      section,
      item,
      toggle,
      star,
      content,
      category,
      favoriteId
    };

    records.push(record);

    toggle.addEventListener("click", () => {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isOpen));
      content.hidden = isOpen;
    });

    star.addEventListener("click", () => {
      if (favorites.has(favoriteId)) {
        favorites.delete(favoriteId);
      } else {
        favorites.add(favoriteId);
      }

      saveFavorites(favorites);
      updateStar(record);
      applyFilters();
    });
  });

  function updateStar(record) {
    const active = favorites.has(record.favoriteId);

    record.star.textContent = active ? "★" : "☆";
    record.star.classList.toggle("active", active);
    record.star.setAttribute("aria-pressed", String(active));
  }

  function applyFilters() {
    const query = searchInput.value.trim().toLowerCase();
    let visibleCount = 0;

    records.forEach(record => {
      const matchesSearch =
        !query ||
        record.section.textContent.toLowerCase().includes(query) ||
        record.category.toLowerCase().includes(query) ||
        record.section.dataset.settingsTitle.toLowerCase().includes(query);

      const matchesFavorite =
        !favoritesOnly || favorites.has(record.favoriteId);

      const visible = matchesSearch && matchesFavorite;

      record.section.classList.toggle(
        "settings-organizer-hidden",
        !visible
      );

      if (visible) {
        visibleCount++;

        if (query) {
          record.toggle.setAttribute("aria-expanded", "true");
          record.content.hidden = false;
        }
      }
    });

    if (emptyMessage) {
      emptyMessage.remove();
      emptyMessage = null;
    }

    if (visibleCount === 0) {
      emptyMessage = document.createElement("div");
      emptyMessage.className = "settings-organizer-empty";
      emptyMessage.textContent = favoritesOnly
        ? "お気に入りに登録された項目がありません"
        : "一致する設定がありません";

      panel.appendChild(emptyMessage);
    }
  }

  searchInput.addEventListener("input", applyFilters);

  actions.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;

    if (action === "favorites") {
      favoritesOnly = !favoritesOnly;
      favoriteButton.classList.toggle("active", favoritesOnly);
      applyFilters();
      return;
    }

    if (action === "reset") {
      searchInput.value = "";
      favoritesOnly = false;
      favorites.clear();
      saveFavorites(favorites);

      favoriteButton.classList.remove("active");

      records.forEach(record => {
        record.toggle.setAttribute("aria-expanded", "true");
        record.content.hidden = false;
        record.section.classList.remove("settings-organizer-hidden");
        updateStar(record);
      });

      applyFilters();
      return;
    }

    const shouldOpen = action === "open";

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
  addStyles();

  const favorites = loadFavorites();

  preparePanel(
    document.querySelector(".left-panel"),
    "ツール・パーツ",
    favorites
  );

  preparePanel(
    document.querySelector(".right-panel"),
    "プロパティ・設定",
    favorites
  );

  console.log("Settings Organizer: Ready");
}
