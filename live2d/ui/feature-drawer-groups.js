// ✨便利機能ドロワーの小見出し整理 (?v=9600)
// ?v=10800: 🌟新機能パネル廃止に合わせ、data-fa ボタンも
// ✨便利機能 (#featurePack) 側へ分類する。
// ?v=9600: 設定整理の見出し行（✨便利トグル＋☆）を
// 分類対象から除外。?v=9500 ではこの2ボタンまで拾って「その他」へ
// 移動してしまい、☆がその他に2個出て、トグルも効かなかった。
//
// 既存ボタンの処理・ID・イベントには一切触らず、
// ボタン要素を目的別の小見出しグループへ移動するだけ。
// - data-feature / data-fa の委譲はどちらも #featurePack に
//   あるため、そのボタンは #featurePack 内に留める
//   （#featuresAllPanel は便利パネルが無い場合の逃げ道のみ）。
// - 直接リスナーを持つ追加ボタン（シート切り出し等）は
//   移動してもそのまま動くので、分類先のグループへ寄せる。
// - 後から追加されるボタン（リトライで入るもの）も
//   MutationObserver で拾って分類する。二重生成はしない。

export const FEATURE_GROUPS = [
  ["finish", "仕上げ"],
  ["cut", "切り抜き・分け方"],
  ["face", "顔・表情"],
  ["selected", "選択中パーツ"],
  ["export", "書き出し"],
  ["other", "その他"]
];

const BY_DATA_FEATURE = {
  auto: "finish",        // ⚙️ 自動セットアップ
  trim: "finish",        // ✂️ 余白を一括トリム
  cutout: "cut",         // ✂️ 背景を切り抜く
  regions: "cut",        // 🧩 パーツ分け補助
  stage2: "face",        // 👁 目・口を画像から生成
  enhance: "selected",   // 🪄 画像を綺麗に
  duplicate: "selected", // ⧉ 複製
  flip: "selected",      // ⇋ 左右反転
  visible: "selected",   // 👁 表示／非表示
  lock: "selected",      // 🔒 固定 切替
  png: "export",         // 🖼 PNG書き出し
  export: "export"       // ✅ チェックして書き出し
};

const BY_DATA_FA = {
  onetap: "finish",      // 🚀 ワンタップ完成
  background: "finish",  // 🖼 背景を作る
  expressions: "face",   // 👁👄 目・口を自動で作る
  autoblink: "face",     // 👁 自動まばたき
  preview: "other"       // ▶️ 動き・声プレビュー
};

const BY_ID = {
  guideAlignFeatureButton: "finish", // 🎯 ガイドを顔に合わせる
  aiCutoutButton: "cut",             // 🤖 AI切り抜き
  inpaintButton: "cut",              // 🖌️ 自動塗り足し
  selectToolsButton: "cut",          // 🪄 自動選択
  eyedropperButton: "cut",           // 💧 スポイト
  sheetSlicerButton: "cut",          // 🧩 パーツシートを切り出す
  sheetPartsImportButton: "cut",     // 📦 パーツZIPを読み込む
  partSlidersButton: "selected",     // 🎚️ パーツスライダー
  partExportButton: "export",        // 🗂️ パーツ別PNGを書き出し
  lightExportButton: "export",       // 🪶 軽量書き出し
  clippingMaskButton: "other",       // ✂️ クリッピング
  autoMeshAllButton: "other",        // 🕸️ 自動メッシュ（全パーツ）
  autoMeshSelectedButton: "other",   // 🕸️ 自動メッシュ（選択パーツ）
  projectBackupButton: "other",      // 🗄️ 履歴・バックアップ
  animationGuideButton: "other"      // 🎬 アニメの作り方
};

// IDの無い追加ボタンは文言で判定する（短い文言化の前後どちらでも）
const BY_TEXT = [
  [/AIでパーツを切り抜く|AI部品抜き/, "cut"],
  [/高精度AIパーツ分け|AI分け/, "cut"],
  [/タップでパーツ分け|タップ分け/, "cut"],
  [/PSDを保存/, "cut"] // See-through の案内文
];

export function classifyFeatureButton(el) {
  if (!el || !el.dataset) return "other";
  if (el.dataset.feature && BY_DATA_FEATURE[el.dataset.feature]) {
    return BY_DATA_FEATURE[el.dataset.feature];
  }
  if (el.dataset.fa && BY_DATA_FA[el.dataset.fa]) {
    return BY_DATA_FA[el.dataset.fa];
  }
  if (el.id && BY_ID[el.id]) return BY_ID[el.id];
  if (el.dataset.partWand) return "cut"; // 🪄 タップでパーツ分け
  const text = `${el.dataset.fullLabel || ""} ${el.textContent || ""}`;
  for (const [pattern, group] of BY_TEXT) {
    if (pattern.test(text)) return group;
  }
  return "other";
}

// 委譲先は #featurePack（data-fa も同じ。?v=10800）
function homeSectionId() {
  return "featurePack";
}

function childrenOf(el) {
  return Array.from(el?.children || []);
}

function hasClass(el, name) {
  return String(el?.className || "").split(/\s+/).includes(name);
}

function ensureGroups(doc, section) {
  const grids = {};
  for (const child of childrenOf(section)) {
    if (child.dataset?.featureGroup) {
      grids[child.dataset.featureGroup] =
        childrenOf(child).find(node => hasClass(node, "feature-grid"))
        || child;
    }
  }
  for (const [key, label] of FEATURE_GROUPS) {
    if (grids[key]) continue;
    const group = doc.createElement("div");
    group.className = "feature-group";
    group.dataset.featureGroup = key;
    const title = doc.createElement("div");
    title.className = "feature-group-title";
    title.textContent = label;
    const grid = doc.createElement("div");
    grid.className = "feature-grid";
    group.appendChild(title);
    group.appendChild(grid);
    section.appendChild(group);
    grids[key] = grid;
  }
  // 見出し順を仕様の並びにそろえる（既存の順序はそのまま後ろへ）
  for (const [key] of FEATURE_GROUPS) {
    const group = childrenOf(section)
      .find(child => child.dataset?.featureGroup === key);
    if (group) section.appendChild(group);
  }
  return grids;
}

function collectCandidates(section, out = []) {
  for (const child of childrenOf(section)) {
    if (hasClass(child, "panel-title")) continue;
    if (hasClass(child, "feature-group-title")) continue;
    // 設定整理の見出し行（トグル＋☆お気に入り）は分類しない。
    // セクション先頭に残す（?v=9600）。
    if (hasClass(child, "settings-organizer-item")) continue;
    if (hasClass(child, "settings-organizer-toggle")) continue;
    if (hasClass(child, "settings-organizer-star")) continue;
    const tag = String(child.tagName || "").toUpperCase();
    if (tag === "BUTTON" || tag === "P") out.push(child);
    else collectCandidates(child, out);
  }
  return out;
}

export function organizeFeatureDrawer(doc = document) {
  const sections = {
    featurePack: doc.getElementById("featurePack"),
    featuresAllPanel: doc.getElementById("featuresAllPanel")
  };
  if (!sections.featurePack && !sections.featuresAllPanel) return false;
  const grids = {};
  for (const [id, section] of Object.entries(sections)) {
    if (section) grids[id] = ensureGroups(doc, section);
  }
  let moved = 0;
  for (const section of Object.values(sections)) {
    if (!section) continue;
    for (const el of collectCandidates(section)) {
      const home = sections[homeSectionId(el)] ? homeSectionId(el)
        : (section === sections.featurePack
          ? "featurePack" : "featuresAllPanel");
      const grid = grids[home]?.[classifyFeatureButton(el)];
      if (grid && el.parentNode !== grid) {
        grid.appendChild(el);
        moved++;
      }
    }
  }
  // 空になった旧グリッドと、空の小見出しは隠す
  for (const section of Object.values(sections)) {
    if (!section) continue;
    for (const child of childrenOf(section)) {
      if (hasClass(child, "feature-grid")
        && !childrenOf(child).length) {
        child.remove?.();
      }
      if (child.dataset?.featureGroup) {
        const grid = childrenOf(child)
          .find(node => hasClass(node, "feature-grid"));
        child.hidden = !grid || !childrenOf(grid).length;
      }
    }
  }
  return moved;
}

export function initializeFeatureDrawerGroups() {
  let tries = 0;
  const start = () => {
    const pack = document.getElementById("featurePack");
    const all = document.getElementById("featuresAllPanel");
    if (!pack && !all) {
      if (++tries < 20) setTimeout(start, 300);
      return;
    }
    organizeFeatureDrawer();
    if (typeof MutationObserver === "undefined") return;
    // 後から入るボタンも分類する。自分の移動で再発火しても、
    // 次の整理で移動が0件になれば止まる。
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => {
        queued = false;
        organizeFeatureDrawer();
      }, 0);
    });
    for (const section of [pack, all]) {
      if (section && !section.dataset.featureDrawerGroups) {
        section.dataset.featureDrawerGroups = "1";
        observer.observe(section, { childList: true, subtree: true });
      }
    }
  };
  start();
}
