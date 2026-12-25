// 操作性ポリッシュ ?v=4100
// - キーボード表示時にドロワー／モーダルの下部が隠れないよう高さを追従
// - 入力欄フォーカス時に見える位置へスクロール
// - スライダーをダブルタップで初期値に戻す
export function initializeUsabilityPolish() {
  const root = document.documentElement;

  // キーボード高さを CSS 変数へ（visualViewport が無い環境では何もしない）
  const vv = window.visualViewport;
  if (vv) {
    let lastKb = -1;
    const syncKb = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      if (kb === lastKb) return;
      lastKb = kb;
      root.style.setProperty("--kb-h", kb + "px");
      document.body.classList.toggle("kb-open", kb > 80);
    };
    vv.addEventListener("resize", syncKb);
    vv.addEventListener("scroll", syncKb);
    syncKb();
  }

  // 入力欄がキーボードに隠れないよう、フォーカス後に見える位置へ
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!t || !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if (t.type === "range" || t.type === "checkbox" || t.type === "file") return;
    setTimeout(() => {
      try { t.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) {}
    }, 280);
  });

  // スライダーのダブルタップで初期値へ（初期値が無ければ中央）
  document.addEventListener("dblclick", (e) => {
    const t = e.target;
    if (!t || t.tagName !== "INPUT" || t.type !== "range") return;
    const def = t.getAttribute("value");
    const min = parseFloat(t.min || "0");
    const max = parseFloat(t.max || "100");
    const next = def !== null && def !== "" ? def : String((min + max) / 2);
    if (t.value === next) return;
    t.value = next;
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
