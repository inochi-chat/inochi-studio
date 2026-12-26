
import {
  createProjectData,
  restoreProjectData
} from "../core/project-serializer.js";

import {
  initializeHistory
} from "../core/history-manager.js";

const DB_NAME = "inochi-studio-autosave";
const STORE = "project";
const KEY = "latest";

// =====================================
// IndexedDB
// =====================================

function openDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDBを利用できません"));
      return;
    }

    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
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

    tx.oncomplete = () => {
      db.close();
      resolve();
    };

    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };

    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("保存が中断されました"));
    };
  });
}

async function dbGet() {
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(KEY);

    request.onsuccess = () => {
      resolve(request.result || null);
    };

    request.onerror = () => {
      reject(request.error);
    };

    tx.oncomplete = () => {
      db.close();
    };

    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function dbClear() {
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");

    tx.objectStore(STORE).delete(KEY);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };

    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };

    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("削除が中断されました"));
    };
  });
}

// =====================================
// 通知
// =====================================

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

  showToast.timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 3400);
}

function clickByText(text) {
  const button = [...document.querySelectorAll("button")]
    .find(el => el.textContent.trim() === text || el.dataset.fullLabel === text);

  button?.click();

  return !!button;
}

// =====================================
// モバイル操作
// =====================================

export function initializeMobileUsability(state) {
  if (document.getElementById("guideBar")) return;

  // =====================================
  // ガイドバー
  // =====================================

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

  if (menu) {
    menu.after(guide);
  } else {
    document.body.appendChild(guide);
  }

  const status = guide.querySelector("#guideStatus");

  function updateGuide() {
    const parts = (state.parts || []).filter(
      part => !String(part.name || "").startsWith("region:")
    );

    const guides = (state.parts || []).filter(
      part => String(part.name || "").startsWith("region:")
    );

    status.textContent = parts.length === 0
      ? "まず画像かPSDを読み込んでね"
      : guides.length === 0
        ? "エスか花火のプリセットを押してね（PSDの人は③へ）"
        : "ガイドを合わせたら③書き出しへ";
  }

  updateGuide();

  setInterval(updateGuide, 2000);

  // =====================================
  // モバイルパネル切り替え
  // =====================================

  let currentTab = "canvas";

  const panelClasses = [
    "mobile-panel-left",
    "mobile-panel-right",
    "mobile-panel-timeline"
  ];

  function applyTab(name) {
    document.body.classList.remove(...panelClasses);

    if (name === "tools") {
      document.body.classList.add("mobile-panel-left");
    }

    if (name === "settings") {
      document.body.classList.add("mobile-panel-right");
    }

    if (name === "timeline") {
      document.body.classList.add("mobile-panel-timeline");
      // 折りたたみ状態のまま出てこないよう、開くときは必ず展開する
      document.querySelector(".timeline-panel")
        ?.classList.remove("collapsed");
      document.dispatchEvent(new CustomEvent("inochi:timeline-expanded"));
    }

    currentTab = name;

    document.dispatchEvent(
      new CustomEvent("inochi:mobile-tab", {
        detail: name
      })
    );
  }

  // =====================================
  // キャンバス再描画
  // =====================================

  let renderFrame = null;

  function refreshCanvas() {
    if (renderFrame !== null) {
      cancelAnimationFrame(renderFrame);
    }

    renderFrame = requestAnimationFrame(() => {
      renderFrame = null;

      // resizeイベントを投げると自分のresizeリスナーが再び呼ばれて
      // 無限ループになるため投げない。再描画だけ行う。
      state.requestRender?.();
      state.requestTimelineRender?.();
    });
  }

  // =====================================
  // タブ操作API
  // =====================================

  function setTab(name) {
    const allowedTabs = [
      "canvas",
      "tools",
      "settings",
      "timeline"
    ];

    if (!allowedTabs.includes(name)) return;

    applyTab(name);
    refreshCanvas();
  }

  state.setMobileTab = setTab;
  state.getMobileTab = () => currentTab;

  applyTab("canvas");

  // =====================================
  // 画面サイズ変更
  // =====================================

  let resizeFrame = null;
  let lastViewportSize = `${window.innerWidth}x${window.innerHeight}`;

  function handleViewportChange() {
    const size = `${window.innerWidth}x${window.innerHeight}`;
    if (size === lastViewportSize) return;
    lastViewportSize = size;
    if (resizeFrame !== null) {
      cancelAnimationFrame(resizeFrame);
    }

    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;

      applyTab(currentTab);
      refreshCanvas();
    });
  }

  window.addEventListener(
    "orientationchange",
    handleViewportChange
  );

  window.addEventListener(
    "resize",
    handleViewportChange
  );

  // =====================================
  // ガイドボタン
  // =====================================

  guide.addEventListener("click", event => {
    const button = event.target.closest("[data-guide]");

    if (!button) return;

    const action = button.dataset.guide;

    if (action === "import") {
    if (window.matchMedia("(max-width: 820px)").matches) {
      document.querySelector('#mobileTopBar [data-top="tools"]')?.click();
    } else {
      setTab("tools");
    }
      document.getElementById("importImageButton")?.click();

      showToast("大きなイラストか、パーツ分けPSDを選んでね");
    }

    if (action === "preset-es") {
      if (window.matchMedia("(max-width: 820px)").matches) {
        document.querySelector('#mobileTopBar [data-top="tools"]')?.click();
    } else {
      setTab("tools");
    }
      clickByText("エス用プリセット");
    }

    if (action === "preset-maru") {
      if (window.matchMedia("(max-width: 820px)").matches) {
        document.querySelector('#mobileTopBar [data-top="tools"]')?.click();
      } else {
        setTab("tools");
      }
      clickByText("花火用プリセット");
    }

    if (action === "export") {
      setTab("canvas");

      document.getElementById("chatExportButton")?.click();
    }

    setTimeout(updateGuide, 600);
  });

  // =====================================
  // パーツ一覧との連動
  // =====================================

  document.addEventListener("click", event => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    // ツール箱内の操作はパネル切り替えに影響させない
    if (target.closest("#toolBox")) return;

    // パーツを選択したら設定を表示
    if (
      target.closest(
        "#partsList .part-item, #partsList li"
      )
    ) {
      setTab("settings");
    }
  });

  // =====================================
  // 自動保存
  // =====================================

  let saving = false;
  let quotaWarned = false;

  async function autosave() {
    if (saving || !(state.parts || []).length) return;

    saving = true;

    try {
      const data = createProjectData(state);

      data.chatRigPreset = state.chatRigPreset || null;

      await dbSet({
        savedAt: Date.now(),
        data
      });
      quotaWarned = false;
    } catch (error) {
      console.warn("自動保存に失敗しました:", error);
      if (error?.name === "QuotaExceededError" && !quotaWarned) {
        quotaWarned = true;
        showToast("端末の空き容量が足りず自動保存できません。"
          + "「保存」でファイルに書き出してね");
      }
    } finally {
      saving = false;
    }
  }

  // 編集中の操作を邪魔しないようアイドル時に寄せる。
  // 非表示中は visibilitychange / pagehide 側で保存するので回さない。
  setInterval(() => {
    if (document.hidden) return;
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => autosave(),
        { timeout: 10000 });
    } else {
      autosave();
    }
  }, 15000);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      autosave();
    }
  });

  window.addEventListener("pagehide", autosave);

  // =====================================
  // 前回の作業を復元
  // =====================================

  dbGet().then(saved => {
    if (!saved?.data || (state.parts || []).length) return;
    // バナーは1つだけ (再初期化・縦横回転でも重ねない) (?v=7600)
    if (document.querySelector(".restore-banner")) return;

    const banner = document.createElement("div");

    banner.className = "restore-banner";
    banner.id = "restoreBanner";

    const when = new Date(saved.savedAt).toLocaleString("ja-JP");
    // 復元できる中身が分かるようパーツ数も出す (1パーツでも表示)
    const savedPartCount = Array.isArray(saved.data.parts)
      ? saved.data.parts.length : 0;

    banner.innerHTML = `
      <span>前回の作業が残っています（${when}／パーツ${savedPartCount}個）</span>
      <button type="button" data-restore="yes">続きから作る</button>
      <button type="button" data-restore="no">新しく始める</button>
      <button type="button" data-restore="close" aria-label="閉じる（自動保存は残ります）" title="閉じる（自動保存は残ります）">✕</button>
    `;

    document.body.appendChild(banner);

    const onBannerKey = event => {
      if (event.key === "Escape") {
        banner.remove();
        document.removeEventListener("keydown", onBannerKey);
      }
    };
    document.addEventListener("keydown", onBannerKey);

    banner.addEventListener("click", async event => {
      const button = event.target.closest("[data-restore]");

      if (!button) return;

      const choice = button.dataset.restore;

      banner.remove();
      document.removeEventListener("keydown", onBannerKey);

      if (choice === "close") return; // 自動保存は残したまま閉じるだけ

      if (choice === "no") {
        await dbClear().catch(() => {});
        showToast("新しく始めます");
        return;
      }

      try {
        await restoreProjectData(state, saved.data);
        initializeHistory(state);

        state.chatRigPreset = saved.data.chatRigPreset || null;

        state.refreshPartList?.();
        state.refreshDeformerList?.();
        state.refreshPaintUI?.();
        state.refreshAnimationSelect?.();
        state.refreshTrackUI?.();

        state.requestRender?.();
        state.requestTimelineRender?.();
        state.syncCanvasEmpty?.();

        updateGuide();

        showToast("前回の作業を復元しました（パーツ"
          + `${(state.parts || []).length}個）`);
      } catch (error) {
        console.error(error);

        showToast(
          "復元に失敗しました: " + error.message
        );
      }
    });
  }).catch(error => {
    console.warn("自動保存の確認に失敗:", error);
  });
}
