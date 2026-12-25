// =========================
// パーツスライダー＋アニメーションガイド
// 全パーツをスライダーで調整できる:
//   開閉（縦のつぶれ。目・口に便利）/ 横 / 縦 / 不透明度 / 回転 / 位置X・Y
// 値は part.scaleX / scaleY / opacity / rotation / x / y に直接入るので、
// 保存・書き出し・チャット再生にそのまま乗る。
// 「開閉」の100%基準は part.openScaleY に覚える（初回は今の縦倍率）。
//
// アニメーションガイド: タイムラインの使い方をステップ表示し、
// 「試しにまばたきを作る」で目のパーツにキーフレームを自動で打つ。
//
// main.js に2行足すだけ:
//   import { initializePartSliders } from "./ui/part-sliders.js?v=3700";
//   safe("パーツスライダー", () => initializePartSliders(state));
// =========================

import { recordHistory } from "../core/history-manager.js";
import { recordPart } from "../animation/animation-recorder.js";

// ---------- 純粋ロジック（テスト用に export） ----------

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// 開閉スライダー（0〜150%）→ scaleY。符号（反転）は保つ
export function openRatioToScaleY(part, percent) {
  const base = Math.abs(Number(part?.openScaleY)) ||
    Math.abs(Number(part?.scaleY)) || 1;
  const sign = (Number(part?.scaleY) || 1) < 0 ? -1 : 1;
  const ratio = clampNumber(percent, 0, 150, 100) / 100;
  return sign * Math.max(0.01, base * ratio);
}

export function scaleYToOpenPercent(part) {
  const base = Math.abs(Number(part?.openScaleY)) ||
    Math.abs(Number(part?.scaleY)) || 1;
  return clampNumber(
    Math.abs(Number(part?.scaleY) || base) / base * 100, 0, 150, 100);
}

const EYE_PATTERN = /eye|目|瞳|虹彩|白目|まつ毛|eyelash|iris/i;
const MOUTH_PATTERN = /mouth|口/i;

export function isEyePart(part) {
  return EYE_PATTERN.test(`${part?.name || ""} ${part?.category || ""}`);
}
export function isMouthPart(part) {
  return MOUTH_PATTERN.test(`${part?.name || ""} ${part?.category || ""}`);
}

// ---------- UI ----------

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  }[char]));
}

function toast(message) {
  let el = document.getElementById("partSlidersToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "partSlidersToast";
    el.style.cssText =
      "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);" +
      "background:rgba(40,20,35,.92);color:#fff;padding:10px 16px;" +
      "border-radius:999px;font-size:14px;z-index:12500;" +
      "opacity:0;transition:opacity .25s;pointer-events:none;" +
      "max-width:90vw;text-align:center";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.opacity = "1";
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.opacity = "0"; }, 3200);
}

const SLIDERS = [
  { key: "open", label: "開閉（目・口）", min: 0, max: 150, unit: "%",
    get: part => Math.round(scaleYToOpenPercent(part)),
    set: (part, v) => { part.scaleY = openRatioToScaleY(part, v); } },
  { key: "scaleX", label: "横の大きさ", min: 5, max: 300, unit: "%",
    get: part => Math.round(Math.abs(part.scaleX ?? 1) * 100),
    set: (part, v) => {
      const sign = (part.scaleX ?? 1) < 0 ? -1 : 1;
      part.scaleX = sign * clampNumber(v, 5, 300, 100) / 100;
    } },
  { key: "scaleY", label: "縦の大きさ", min: 5, max: 300, unit: "%",
    get: part => Math.round(Math.abs(part.scaleY ?? 1) * 100),
    set: (part, v) => {
      const sign = (part.scaleY ?? 1) < 0 ? -1 : 1;
      part.scaleY = sign * clampNumber(v, 5, 300, 100) / 100;
      part.openScaleY = Math.abs(part.scaleY);
    } },
  { key: "opacity", label: "不透明度", min: 0, max: 100, unit: "%",
    get: part => Math.round((part.opacity ?? 1) * 100),
    set: (part, v) => { part.opacity = clampNumber(v, 0, 100, 100) / 100; } },
  { key: "rotation", label: "回転", min: -180, max: 180, unit: "°",
    get: part => Math.round(part.rotation || 0),
    set: (part, v) => { part.rotation = clampNumber(v, -180, 180, 0); } },
  { key: "x", label: "位置 ←→", min: -400, max: 400, unit: "",
    get: part => Math.round(part.x || 0),
    set: (part, v) => { part.x = clampNumber(v, -4000, 4000, 0); } },
  { key: "y", label: "位置 ↑↓", min: -400, max: 400, unit: "",
    get: part => Math.round(part.y || 0),
    set: (part, v) => { part.y = clampNumber(v, -4000, 4000, 0); } }
];

export function initializePartSliders(state) {
  if (document.getElementById("partSlidersPanel")) return;

  const panel = document.createElement("div");
  panel.id = "partSlidersPanel";
  panel.hidden = true;
  panel.style.cssText =
    "position:fixed;left:8px;right:8px;" +
    "bottom:calc(76px + env(safe-area-inset-bottom));z-index:11800;" +
    "max-height:min(68dvh,620px);overflow:auto;border-radius:18px;" +
    "border:1px solid #55516d;background:#1b1c2af5;color:#eee;" +
    "box-shadow:0 12px 40px #000a;padding:14px";
  document.body.appendChild(panel);

  let historyRecorded = false;

  function selectedPart() {
    return (state.parts || []).find(
      part => part.id === state.selectedPartId) || null;
  }

  function render() {
    const parts = (state.parts || []).filter(part => part.image);
    const part = selectedPart() || parts[0] || null;
    if (part && !Number.isFinite(part.openScaleY)) {
      part.openScaleY = Math.abs(part.scaleY ?? 1) || 1;
    }

    const options = parts.map(item =>
      `<option value="${escapeHtml(item.id)}"${
        part && item.id === part.id ? " selected" : ""
      }>${escapeHtml(item.name || "パーツ")}</option>`).join("");

    const rows = part ? SLIDERS.map(slider => `
      <label style="display:grid;grid-template-columns:96px 1fr 52px;
        align-items:center;gap:8px;min-height:44px;font-size:13px">
        <span>${slider.label}</span>
        <input type="range" data-slider="${slider.key}"
          min="${slider.min}" max="${slider.max}" step="1"
          value="${slider.get(part)}"
          style="width:100%;height:32px">
        <output data-out="${slider.key}">${slider.get(part)}${slider.unit}</output>
      </label>`).join("") : "<p>パーツがまだありません</p>";

    const quickRows = parts.map(item => `
      <div style="display:grid;grid-template-columns:1fr 1fr 44px;
        align-items:center;gap:8px;min-height:40px;font-size:13px">
        <span style="overflow:hidden;text-overflow:ellipsis;
          white-space:nowrap">${escapeHtml(item.name || "パーツ")}</span>
        <input type="range" data-quick="${escapeHtml(item.id)}"
          min="0" max="150" step="1"
          value="${Math.round(scaleYToOpenPercent(item))}"
          aria-label="${escapeHtml(item.name || "パーツ")}の開閉"
          style="width:100%;height:32px">
        <output>${Math.round(scaleYToOpenPercent(item))}%</output>
      </div>`).join("");

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;
        align-items:center;gap:8px">
        <strong>🎚️ パーツスライダー</strong>
        <button type="button" data-close
          style="min-width:44px;min-height:44px">✕</button>
      </div>
      <p style="font-size:12px;opacity:.8;margin:6px 0">
        目や口だけでなく、どのパーツもスライドで調整できます。
        値は保存・書き出し・チャットにもそのまま入ります。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
        <button type="button" data-preset="eyes-close"
          style="min-height:44px;padding:0 12px">👀 両目を閉じる</button>
        <button type="button" data-preset="eyes-open"
          style="min-height:44px;padding:0 12px">👁 両目を開く</button>
        <button type="button" data-preset="mouth-close"
          style="min-height:44px;padding:0 12px">👄 口を閉じる</button>
        <button type="button" data-preset="mouth-open"
          style="min-height:44px;padding:0 12px">😮 口を開く</button>
        <button type="button" data-guide
          style="min-height:44px;padding:0 12px">🎬 アニメの作り方</button>
      </div>
      <label style="display:block;font-size:13px;margin:8px 0">パーツ
        <select data-part-select
          style="width:100%;min-height:44px;margin-top:4px">${options}</select>
      </label>
      ${rows}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
        <button type="button" data-reset
          style="min-height:44px;padding:0 12px">このパーツを元に戻す</button>
        <button type="button" data-base
          style="min-height:44px;padding:0 12px">今の縦を「開き100%」にする</button>
      </div>
      <strong style="display:block;margin-top:12px">全パーツの開閉</strong>
      ${quickRows || "<p>パーツがまだありません</p>"}`;

    panel.querySelector("[data-close]").addEventListener("click", () => {
      if (document.body.classList.contains("side-panels-on")) {
        state.closeSidePanel?.();
      } else {
        panel.hidden = true;
      }
    });
    panel.querySelector("[data-guide]").addEventListener("click", () => {
      openAnimationGuide(state);
    });

    const select = panel.querySelector("[data-part-select]");
    select?.addEventListener("change", () => {
      state.selectedPartId = select.value;
      state.requestRender?.();
      render();
    });

    const beginEdit = () => {
      if (!historyRecorded) {
        recordHistory(state);
        historyRecorded = true;
      }
    };
    const endEdit = () => { historyRecorded = false; };

    panel.querySelectorAll("[data-slider]").forEach(input => {
      const slider = SLIDERS.find(item => item.key === input.dataset.slider);
      input.addEventListener("input", () => {
        if (!part || part.locked) return;
        beginEdit();
        slider.set(part, Number(input.value));
        const out = panel.querySelector(`[data-out="${slider.key}"]`);
        if (out) out.textContent = `${input.value}${slider.unit}`;
        state.requestRender?.();
      });
      input.addEventListener("change", endEdit);
    });

    panel.querySelectorAll("[data-quick]").forEach(input => {
      const target = parts.find(item => item.id === input.dataset.quick);
      input.addEventListener("input", () => {
        if (!target || target.locked) return;
        if (!Number.isFinite(target.openScaleY)) {
          target.openScaleY = Math.abs(target.scaleY ?? 1) || 1;
        }
        beginEdit();
        target.scaleY = openRatioToScaleY(target, Number(input.value));
        input.nextElementSibling.textContent = `${input.value}%`;
        state.requestRender?.();
      });
      input.addEventListener("change", () => { endEdit(); render(); });
    });

    panel.querySelectorAll("[data-preset]").forEach(button => {
      button.addEventListener("click", () => {
        const preset = button.dataset.preset;
        const targets = parts.filter(item =>
          preset.startsWith("eyes") ? isEyePart(item) : isMouthPart(item));
        if (targets.length === 0) {
          toast(preset.startsWith("eyes")
            ? "目のパーツが見つかりません（名前に「目」や eye があると拾えます）"
            : "口のパーツが見つかりません（名前に「口」や mouth があると拾えます）");
          return;
        }
        recordHistory(state);
        const percent = preset.endsWith("close") ? 5 : 100;
        for (const target of targets) {
          if (!Number.isFinite(target.openScaleY)) {
            target.openScaleY = Math.abs(target.scaleY ?? 1) || 1;
          }
          target.scaleY = openRatioToScaleY(target, percent);
        }
        state.requestRender?.();
        render();
      });
    });

    panel.querySelector("[data-reset]")?.addEventListener("click", () => {
      if (!part) return;
      recordHistory(state);
      part.scaleX = (part.scaleX ?? 1) < 0 ? -1 : 1;
      part.scaleY = (part.scaleY ?? 1) < 0 ? -1 : 1;
      part.openScaleY = 1;
      part.opacity = 1;
      part.rotation = 0;
      state.requestRender?.();
      render();
    });

    panel.querySelector("[data-base]")?.addEventListener("click", () => {
      if (!part) return;
      part.openScaleY = Math.abs(part.scaleY ?? 1) || 1;
      toast("今の縦の大きさを「開き100%」にしました");
      render();
    });
  }

  // サイドパネル等から開くための入口
  state.openPartSliders = () => {
    panel.hidden = false;
    render();
  };
  state.closePartSliders = () => {
    panel.hidden = true;
  };

  // 便利機能グリッドにボタンを足す（無ければ数秒リトライ）
  let tries = 0;
  const addButtons = () => {
    const grid = document.querySelector("#featurePack .feature-grid");
    if (!grid) {
      if (++tries < 20) setTimeout(addButtons, 300);
      return;
    }
    if (!document.getElementById("partSlidersButton")) {
      const button = document.createElement("button");
      button.type = "button";
      button.id = "partSlidersButton";
      button.textContent = "🎚️ パーツスライダー";
      button.addEventListener("click", () => {
        if (document.body.classList.contains("side-panels-on")) {
          state.openSidePanel?.("sliders");
          return;
        }
        panel.hidden = !panel.hidden;
        if (!panel.hidden) render();
      });
      grid.appendChild(button);
    }
    if (!document.getElementById("animationGuideButton")) {
      const button = document.createElement("button");
      button.type = "button";
      button.id = "animationGuideButton";
      button.textContent = "🎬 アニメの作り方";
      button.addEventListener("click", () => openAnimationGuide(state));
      grid.appendChild(button);
    }
  };
  addButtons();
}

// ---------- アニメーションガイド ----------

export function openAnimationGuide(state) {
  document.getElementById("animationGuideModal")?.remove();

  const modal = document.createElement("div");
  modal.id = "animationGuideModal";
  modal.style.cssText =
    "position:fixed;inset:0;z-index:12600;background:rgba(10,8,18,.72);" +
    "display:flex;align-items:flex-end;justify-content:center";
  modal.innerHTML = `
    <div style="background:#1b1c2a;color:#eee;width:100%;max-width:560px;
      max-height:88dvh;overflow:auto;border-radius:20px 20px 0 0;
      padding:18px 18px calc(18px + env(safe-area-inset-bottom))">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong style="font-size:17px">🎬 アニメーションの作り方</strong>
        <button type="button" data-close
          style="min-width:44px;min-height:44px">✕</button>
      </div>
      <ol style="line-height:1.9;font-size:14px;padding-left:22px;margin:10px 0">
        <li>下のタブで <b>「タイムライン」</b> を開く</li>
        <li>動かしたい <b>パーツを選ぶ</b>（キャンバスでタップ、または「パーツ」タブの一覧から）</li>
        <li><b>「＋ キーフレーム」</b> を押す → 今の姿が記録される</li>
        <li>タイムラインの再生ヘッド（縦線）を少し右へ動かす</li>
        <li><b>🎚️ パーツスライダー</b> で目を閉じたり、位置や回転を変える</li>
        <li>もう一度 <b>「＋ キーフレーム」</b> を押す → 変わった姿が記録される</li>
        <li><b>▶ 再生</b> で動くか確認。間は自動でなめらかにつながる</li>
        <li>できたら <b>「チャット用に書き出し」</b> → チャットでもその動きが再生される</li>
      </ol>
      <p style="font-size:13px;opacity:.85;line-height:1.7">
        コツ：最初と最後を同じ姿にすると、ループしても跳ねません。
        まばたきなら「開く → 閉じる → 開く」の3つで十分です。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button type="button" data-demo
          style="min-height:48px;padding:0 16px;flex:1">
          ✨ 試しにまばたきを作る</button>
        <button type="button" data-open-timeline
          style="min-height:48px;padding:0 16px;flex:1">
          タイムラインを開く</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  modal.addEventListener("click", event => {
    if (event.target === modal) modal.remove();
  });
  modal.querySelector("[data-close]").addEventListener("click", () =>
    modal.remove());
  modal.querySelector("[data-open-timeline]").addEventListener("click", () => {
    modal.remove();
    if (!state.openSidePanel?.("timeline")) {
      document.body.classList.add("mobile-panel-timeline");
    }
    state.requestTimelineRender?.();
  });
  modal.querySelector("[data-demo]").addEventListener("click", () => {
    const result = makeBlinkDemo(state);
    if (result.ok) {
      modal.remove();
      if (!state.openSidePanel?.("timeline")) {
        document.body.classList.add("mobile-panel-timeline");
      }
      toast("まばたきを作りました。▶ 再生を押してみてね");
    } else {
      toast(result.reason);
    }
  });
}

// 目のパーツに「開く→閉じる→開く」のキーフレームを打つ
export function makeBlinkDemo(state) {
  const eyes = (state.parts || []).filter(
    part => part.image && isEyePart(part) && !part.locked);
  if (eyes.length === 0) {
    return { ok: false,
      reason: "目のパーツが見つかりません（名前に「目」や eye があると拾えます）" };
  }
  if (!state.animationManager) {
    return { ok: false, reason: "アニメーションの準備がまだできていません" };
  }

  recordHistory(state);
  const saved = eyes.map(part => ({
    part,
    scaleY: part.scaleY ?? 1,
    openScaleY: part.openScaleY
  }));

  const steps = [
    { time: 0, percent: 100 },
    { time: 0.6, percent: 5 },
    { time: 1.2, percent: 100 }
  ];
  for (const step of steps) {
    state.animationManager.currentTime = step.time;
    for (const { part } of saved) {
      if (!Number.isFinite(part.openScaleY)) {
        part.openScaleY = Math.abs(part.scaleY ?? 1) || 1;
      }
      part.scaleY = openRatioToScaleY(part, step.percent);
      recordPart(state, part.id);
    }
  }

  // 見た目は開いた状態に戻す
  for (const { part, scaleY } of saved) part.scaleY = scaleY;
  state.animationManager.currentTime = 0;
  state.requestRender?.();
  state.requestTimelineRender?.();
  state.refreshTrackUI?.();
  return { ok: true, count: eyes.length };
}
