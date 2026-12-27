// =========================
// プロジェクト履歴・バックアップ
// 5分ごとに「変わっていたら」端末内(IndexedDB)へ自動で控えを取り、
// 最新10件まで残す。手動バックアップ・復元・削除もできる。
// 既存の自動保存(mobile-usability.js の inochi-studio-autosave)とは
// 別DBなので、そちらの復元バナーや保存には触らない。
// main.js に2行足すだけ:
//   import { initializeProjectBackup } from "./ui/project-backup.js?v=XXXX";
//   safe("プロジェクト履歴", () => initializeProjectBackup(state));
// 起動時はボタンとタイマーだけ置き、DBも直列化も開かない（固まらせない）。
// =========================

import {
  createProjectData,
  restoreProjectData
} from "../core/project-serializer.js?v=10100";
import { initializeHistory } from "../core/history-manager.js?v=10100";
import { renderParameterUI } from "../parameters/parameter-ui.js?v=10100";

const DB_NAME = "inochi-studio-backups";
const DB_VERSION = 1;
const DATA_STORE = "snapshots"; // { id, data } 本体
const META_STORE = "meta";      // { id, createdAt, partCount, size, hash, label, projectName }
const MAX_SNAPSHOTS = 10;
const AUTO_INTERVAL_MS = 5 * 60 * 1000;

function backupToast(message) {
  let el = document.getElementById("featureToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "featureToast";
    el.className = "feature-toast";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 3400);
}

// 変更検知用ハッシュ（暗号用途ではない）。長さも混ぜて衝突を減らす。
export function projectBackupHash(text) {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = (Math.imul(h2, 33) ^ c) | 0;
  }
  return `${text.length}:${(h1 >>> 0).toString(36)}`
    + `:${(h2 >>> 0).toString(36)}`;
}

function openBackupDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDBを利用できません"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DATA_STORE)) {
        db.createObjectStore(DATA_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(
      new Error("バックアップDBが他のタブに掴まれています"));
  });
}

function txDone(tx, db) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("保存が中断されました"));
    };
  });
}

// 一覧は meta だけ読む（本体の画像データを読まないので軽い）
async function listBackupMeta() {
  const db = await openBackupDb();
  try {
    const rows = await new Promise((resolve, reject) => {
      const request = db.transaction(META_STORE, "readonly")
        .objectStore(META_STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  } finally {
    db.close();
  }
}

async function getBackupData(id) {
  const db = await openBackupDb();
  try {
    const row = await new Promise((resolve, reject) => {
      const request = db.transaction(DATA_STORE, "readonly")
        .objectStore(DATA_STORE).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
    return row?.data || null;
  } finally {
    db.close();
  }
}

async function deleteBackups(ids) {
  if (!ids.length) return;
  const db = await openBackupDb();
  const tx = db.transaction([DATA_STORE, META_STORE], "readwrite");
  for (const id of ids) {
    tx.objectStore(DATA_STORE).delete(id);
    tx.objectStore(META_STORE).delete(id);
  }
  await txDone(tx, db);
}

async function putBackup(meta, data) {
  const db = await openBackupDb();
  const tx = db.transaction([DATA_STORE, META_STORE], "readwrite");
  tx.objectStore(DATA_STORE).put({ id: meta.id, data });
  tx.objectStore(META_STORE).put(meta);
  await txDone(tx, db);
}

// 最新 MAX_SNAPSHOTS 件だけ残して古いものを消す
async function pruneBackups(keep = MAX_SNAPSHOTS) {
  const rows = await listBackupMeta();
  const excess = rows.slice(keep).map(row => row.id);
  await deleteBackups(excess);
  return rows.length - excess.length;
}

function formatBackupSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

let backupInitialized = false;

export function initializeProjectBackup(state) {
  if (backupInitialized) return;
  backupInitialized = true;

  let saving = false;
  let restoring = false;
  let lastHash = null; // 直近に控えた/確認した内容。null=未確認

  // label: "自動" | "手動" | "復元前"。force=false の自動は変更なしなら控えない。
  async function takeSnapshot(label, force) {
    if (saving || restoring) return null;
    if (!(state.parts || []).length) {
      if (force) backupToast("パーツがまだないので控えは作れません");
      return null;
    }
    saving = true;
    try {
      // ここが重い所（全パーツ画像をPNG化）。起動時には呼ばない。
      const data = createProjectData(state);
      data.chatRigPreset = state.chatRigPreset || null;
      const text = JSON.stringify(data);
      const hash = projectBackupHash(text);

      if (!force) {
        if (lastHash === null) {
          // 再読み込み直後は、保存済みの最新と比べて重複を避ける
          const rows = await listBackupMeta().catch(() => []);
          lastHash = rows[0]?.hash || "";
        }
        if (hash === lastHash) return null;
      }

      const now = Date.now();
      const meta = {
        id: `bk_${now}_${Math.random().toString(36).slice(2, 8)}`,
        createdAt: now,
        partCount: (state.parts || []).length,
        size: new Blob([text]).size,
        hash,
        label,
        projectName: state.project?.name || ""
      };
      try {
        await putBackup(meta, data);
      } catch (error) {
        if (error?.name !== "QuotaExceededError") throw error;
        // 容量不足なら古い控えを半分まで減らして1回だけ再試行
        await pruneBackups(Math.ceil(MAX_SNAPSHOTS / 2));
        await putBackup(meta, data);
      }
      await pruneBackups();
      lastHash = hash;
      return meta;
    } finally {
      saving = false;
    }
  }

  // ---- 自動バックアップ（5分ごと・変わった時だけ） ----
  const scheduleAuto = () => {
    const run = () => {
      takeSnapshot("自動", false).catch(error => {
        console.warn("自動バックアップに失敗しました:", error);
      });
    };
    // 編集中の操作を邪魔しにくいよう、アイドル時に寄せる
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 30000 });
    } else {
      setTimeout(run, 0);
    }
  };
  setInterval(scheduleAuto, AUTO_INTERVAL_MS);

  // ---- 一覧パネル ----
  function openBackupPanel() {
    document.querySelector(".project-backup-modal")?.remove();
    const modal = document.createElement("div");
    modal.className = "feature-modal project-backup-modal";
    modal.innerHTML = `
      <div class="feature-modal-card">
        <h2>🗄️ プロジェクト履歴・バックアップ</h2>
        <p class="feature-note">5分ごとに、変わっていたら自動で控えを取ります
        （最新${MAX_SNAPSHOTS}件まで・この端末の中だけ）。
        復元すると今の作業はその控えの内容に置き換わります。
        復元の直前にも今の状態を自動で控えるので、戻し直せます。</p>
        <div class="feature-row">
          <button type="button" class="pb-now"
            style="min-height:44px;flex:1">今すぐバックアップ</button>
        </div>
        <div class="pb-list"><p class="feature-note">読み込み中…</p></div>
        <button type="button" class="feature-close pb-close"
          style="min-height:44px;width:100%">閉じる</button>
      </div>`;
    document.body.appendChild(modal);
    const listEl = modal.querySelector(".pb-list");

    const renderList = async () => {
      let rows;
      try {
        rows = await listBackupMeta();
      } catch (error) {
        listEl.innerHTML = "";
        const p = document.createElement("p");
        p.className = "feature-note";
        p.textContent = `控えを読み込めませんでした: ${error.message}`;
        listEl.appendChild(p);
        return;
      }
      listEl.innerHTML = "";
      if (!rows.length) {
        const p = document.createElement("p");
        p.className = "feature-note";
        p.textContent = "まだ控えがありません。"
          + "「今すぐバックアップ」で最初の1件を作れます。";
        listEl.appendChild(p);
        return;
      }
      for (const row of rows) {
        const item = document.createElement("div");
        item.style.cssText = "display:flex;align-items:center;gap:8px;"
          + "padding:8px 0;border-bottom:1px solid var(--workspace-border)";
        const info = document.createElement("div");
        info.style.cssText = "flex:1;min-width:0";
        const when = new Date(row.createdAt).toLocaleString("ja-JP");
        const title = document.createElement("div");
        title.textContent = `${when}（${row.label || "自動"}）`;
        const sub = document.createElement("div");
        sub.className = "feature-note";
        sub.textContent = `パーツ ${row.partCount ?? "?"}個`
          + (row.size ? ` ・ ${formatBackupSize(row.size)}` : "")
          + (row.projectName ? ` ・ ${row.projectName}` : "");
        info.append(title, sub);

        const restoreBtn = document.createElement("button");
        restoreBtn.type = "button";
        restoreBtn.textContent = "復元";
        restoreBtn.style.minHeight = "44px";
        restoreBtn.addEventListener("click", async () => {
          if (restoring || saving) return;
          const ok = window.confirm(
            `${when} の控えに戻しますか？\n`
            + "今の作業は置き換わります"
            + "（直前の状態も自動で控えます）。");
          if (!ok) return;
          restoring = true;
          restoreBtn.disabled = true;
          try {
            // 先に本体を手元へ。復元前の控えで古い件が
            // 押し出されて消えても、復元対象は失われない。
            const data = await getBackupData(row.id);
            if (!data) throw new Error("控えの本体が見つかりません");
            restoring = false; // takeSnapshot のガードを通すため
            await takeSnapshot("復元前", true).catch(error => {
              console.warn("復元前の控えに失敗:", error);
            });
            restoring = true;
            await restoreProjectData(state, data);
            initializeHistory(state);
            state.chatRigPreset = data.chatRigPreset || null;
            state.refreshPartList?.();
            state.refreshDeformerList?.();
            state.refreshPaintUI?.();

            // パラメータ画面を最新のプロジェクト内容に更新
            renderParameterUI(state);

            state.refreshAnimationSelect?.();
            state.refreshTrackUI?.();
            state.requestRender?.();
            state.requestTimelineRender?.();
            lastHash = row.hash || null;
            modal.remove();
            backupToast(`${when} の控えに戻しました`);
          } catch (error) {
            console.error(error);
            backupToast(`復元に失敗しました: ${error.message}`);
            restoreBtn.disabled = false;
          } finally {
            restoring = false;
          }
        });

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "削除";
        deleteBtn.style.minHeight = "44px";
        deleteBtn.addEventListener("click", async () => {
          if (!window.confirm(`${when} の控えを消しますか？`)) return;
          try {
            await deleteBackups([row.id]);
            backupToast("控えを消しました");
            renderList();
          } catch (error) {
            backupToast(`削除に失敗しました: ${error.message}`);
          }
        });

        item.append(info, restoreBtn, deleteBtn);
        listEl.appendChild(item);
      }
    };

    modal.querySelector(".pb-now").addEventListener("click", async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const meta = await takeSnapshot("手動", true);
        if (meta) {
          backupToast(`控えを作りました（パーツ${meta.partCount}個・`
            + `${formatBackupSize(meta.size)}）`);
        }
        renderList();
      } catch (error) {
        console.error(error);
        backupToast(`バックアップに失敗しました: ${error.message}`);
      } finally {
        button.disabled = false;
      }
    });
    modal.querySelector(".pb-close")
      .addEventListener("click", () => modal.remove());
    renderList();
  }

  // ---- ボタン追加（✨便利機能グリッドへ。他機能と同じ置き方） ----
  let tries = 0;
  const addButton = () => {
    if (document.getElementById("projectBackupButton")) return;
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButton, 300);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.id = "projectBackupButton";
    button.textContent = "🗄️ 履歴・バックアップ";
    button.style.minHeight = "44px";
    button.addEventListener("click", openBackupPanel);
    grid.appendChild(button);
  };
  addButton();
}
