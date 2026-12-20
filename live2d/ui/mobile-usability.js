// =========================
// スマホ使いやすさパック
// ・下タブ（キャンバス／ツール／設定／流れ）
// ・ガイド付き作成フロー（画像読込→プリセット→書き出し）
// ・自動保存と復元（IndexedDB）
// ・トースト通知
// PC表示ではタブバーとガイドバーは出ません（CSS側で制御）。
// =========================

import {
  createProjectData,
  restoreProjectData
} from "../core/project-serializer.js";

const DB_NAME = "inochi-studio-autosave";
const STORE = "project";
const KEY = "latest";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbSet(value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGet() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function dbClear() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function showToast(message) {
  let toast = document.getElementById("studioToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "studioToast";
    toast.className = "studio-toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(
    () => toast.classList.remove("show"), 3400);
}

function clickByText(text) {
  const button = [...document.querySelectorAll("button")]
    .find(el => el.textContent.trim() === text);
  button?.click();
  return !!button;
}

export function initializeMobileUsability(state) {
  if (document.getElementById("mobileTabBar")) return;

  // ---------- ガイドバー（作成の流れ） ----------
  const guide = document.createElement("div");
  guide.id = "guideBar";
  guide.className = "guide-bar";
  guide.innerHTML = `
    <button type="button" data-guide="import">① 画像読込</button>
    <button type="button" data-guide="preset-es">② エス</button>
    <button type="button" data-guide="preset-maru">② 花火</button>
    <button type="button" data-guide="export">③ 書き出し</button>
    <span class="guide-status" id="guideStatus"></span>
  `;
  const menu = document.querySelector(".editor-menu");
  if (menu) menu.after(guide);
  else document.body.appendChild(guide);

  const status = guide.querySelector("#guideStatus");
  function updateGuide() {
    const parts = (state.parts || []).filter(
      part => !String(part.name || "").startsWith("region:"));
    const guides = (state.parts || []).filter(
      part => String(part.name || "").startsWith("region:"));
    status.textContent = parts.length === 0
      ? "まず画像かPSDを読み込んでね"
      : guides.length === 0
        ? "エスか花火のプリセットを押してね（PSDの人は③へ）"
        : "ガイドを合わせたら③書き出しへ";
  }
  updateGuide();
  setInterval(updateGuide, 2000);

  guide.addEventListener("click", event => {
    const action = event.target.dataset?.guide;
    if (!action) return;
    if (action === "import") {
      document.getElementById("importImageButton")?.click();
      showToast("大きなイラストか、パーツ分けPSDを選んでね");
    }
    if (action === "preset-es") clickByText("エス用プリセット");
    if (action === "preset-maru") clickByText("花火用プリセット");
    if (action === "export") {
      document.getElementById("chatExportButton")?.click();
    }
    setTimeout(updateGuide, 600);
  });

  // ---------- 下タブバー ----------
  const tabBar = document.createElement("nav");
  tabBar.id = "mobileTabBar";
  tabBar.className = "mobile-tab-bar";
  tabBar.innerHTML = `
    <button type="button" data-tab="canvas" class="active">キャンバス</button>
    <button type="button" data-tab="tools">ツール・パーツ</button>
    <button type="button" data-tab="settings">設定</button>
    <button type="button" data-tab="timeline">タイムライン</button>
    <button type="button" data-tab="undo">↶</button>
    <button type="button" data-tab="redo">↷</button>
  `;
  document.body.appendChild(tabBar);

  let currentTab = "canvas";

  function setTab(name) {
    currentTab = name;
    document.body.classList.toggle(
      "mobile-panel-left", name === "tools");
    document.body.classList.toggle(
      "mobile-panel-right", name === "settings");
    document.body.classList.toggle(
      "mobile-panel-timeline", name === "timeline");
    tabBar.querySelectorAll("button[data-tab]").forEach(button => {
      button.classList.toggle(
        "active", button.dataset.tab === name);
    });
    // パネル表示切替でキャンバスサイズが変わるため再描画
    setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
      state.requestRender?.();
    }, 60);
  }

  tabBar.addEventListener("click", event => {
    const name = event.target.dataset?.tab;
    if (!name) return;
    if (name === "undo") {
      document.getElementById("undoButton")?.click();
      return;
    }
    if (name === "redo") {
      document.getElementById("redoButton")?.click();
      return;
    }
    // 同じタブをもう一度押すと閉じてキャンバスに戻る
    if (name === currentTab && name !== "canvas") {
      setTab("canvas");
      return;
    }
    setTab(name);
  });

  // ---------- 機能連動 ----------
  // パーツを選んだら設定タブへ、ツール・便利機能は
  // ツール・パーツタブを開いたまま使う
  document.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("#partsList .part-item, #partsList li")) {
      setTab("settings");
      return;
    }
    if (target.closest(
      ".tool-button, #importImageButton, .feature-pack button"
    )) {
      if (currentTab !== "tools") setTab("tools");
    }
  });

  // ガイドバーの操作に合わせてタブも連動
  guide.addEventListener("click", event => {
    const action = event.target.dataset?.guide;
    if (action === "import" || action === "preset-es"
      || action === "preset-maru") {
      setTab("tools");
    }
  });

  // ---------- 自動保存 ----------
  let saving = false;
  async function autosave() {
    if (saving || !(state.parts || []).length) return;
    saving = true;
    try {
      const data = createProjectData(state);
      data.chatRigPreset = state.chatRigPreset || null;
      await dbSet({ savedAt: Date.now(), data });
    } catch (error) {
      console.warn("自動保存に失敗しました:", error);
    } finally {
      saving = false;
    }
  }
  setInterval(autosave, 15000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) autosave();
  });
  window.addEventListener("pagehide", autosave);

  // ---------- 復元プロンプト ----------
  dbGet().then(saved => {
    if (!saved?.data || (state.parts || []).length) return;
    const banner = document.createElement("div");
    banner.className = "restore-banner";
    const when = new Date(saved.savedAt).toLocaleString("ja-JP");
    banner.innerHTML = `
      <span>前回の作業が残っています（${when}）</span>
      <button type="button" data-restore="yes">続きから作る</button>
      <button type="button" data-restore="no">新しく始める</button>
    `;
    document.body.appendChild(banner);
    banner.addEventListener("click", async event => {
      const choice = event.target.dataset?.restore;
      if (!choice) return;
      banner.remove();
      if (choice === "no") {
        await dbClear().catch(() => {});
        showToast("新しく始めます");
        return;
      }
      try {
        await restoreProjectData(state, saved.data);
        state.chatRigPreset = saved.data.chatRigPreset || null;
        state.refreshPartList?.();
        state.refreshDeformerList?.();
        state.refreshPaintUI?.();
        state.refreshAnimationSelect?.();
        state.refreshTrackUI?.();
        state.requestRender?.();
        state.requestTimelineRender?.();
        updateGuide();
        showToast("前回の作業を復元しました");
      } catch (error) {
        console.error(error);
        showToast("復元に失敗しました: " + error.message);
      }
    });
  }).catch(error => console.warn("自動保存の確認に失敗:", error));
}
