// =========================
// アプリ内ダイアログ（alert の置き換え）
// window.alert 67か所を、スマホで押しやすい自前ダイアログに差し替える。
// alert は戻り値を使わないので、非同期表示でも呼び出し側は壊れない。
// confirm / prompt は戻り値を同期で使うため、ここでは触らない（標準のまま）。
// メッセージは textContent で入れるので、ファイル名やパーツ名が
// HTMLとして解釈されることはない。
// =========================

const queue = [];
let showing = false;
let installed = false;

function showNext() {
  if (showing) return;
  const message = queue.shift();
  if (message === undefined) return;
  if (!document.body) {
    // body がまだ無い起動直後は少し待ってから出す
    queue.unshift(message);
    setTimeout(showNext, 100);
    return;
  }
  showing = true;

  const previouslyFocused = document.activeElement;

  const overlay = document.createElement("div");
  overlay.className = "app-dialog-overlay";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:20000;display:flex;"
    + "align-items:center;justify-content:center;padding:20px;"
    + "background:rgba(10,10,24,.55)";

  const card = document.createElement("div");
  card.setAttribute("role", "alertdialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "お知らせ");
  card.style.cssText =
    "max-width:min(420px,100%);max-height:80dvh;overflow:auto;"
    + "background:#23243a;color:#f5f3fb;border:1px solid #55516d;"
    + "border-radius:16px;padding:18px;box-shadow:0 12px 40px #000a;"
    + "font-size:15px;line-height:1.6";

  const text = document.createElement("p");
  text.style.cssText =
    "margin:0 0 16px;white-space:pre-wrap;overflow-wrap:anywhere";
  text.textContent = message;

  const okButton = document.createElement("button");
  okButton.type = "button";
  okButton.textContent = "OK";
  okButton.style.cssText =
    "display:block;width:100%;min-height:48px;border:0;"
    + "border-radius:12px;background:#ff5fa2;color:#fff;"
    + "font-size:16px;font-weight:700;touch-action:manipulation";

  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    showing = false;
    if (previouslyFocused
        && typeof previouslyFocused.focus === "function"
        && document.contains(previouslyFocused)) {
      previouslyFocused.focus({ preventScroll: true });
    }
    showNext();
  };

  const onKey = event => {
    if (event.key === "Escape" || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  okButton.addEventListener("click", close);
  overlay.addEventListener("pointerdown", event => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKey, true);

  card.append(text, okButton);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  okButton.focus({ preventScroll: true });
}

export function showAppMessage(message) {
  const text = String(message ?? "");
  // 同じ文言の連打で何枚も積まない
  if (queue[queue.length - 1] === text) return;
  queue.push(text);
  showNext();
}

export function installAppDialog() {
  if (installed) return;
  installed = true;
  const nativeAlert = window.alert.bind(window);
  window.alert = message => {
    try {
      showAppMessage(message);
    } catch {
      nativeAlert(message);
    }
  };
}
