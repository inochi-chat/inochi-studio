// ドロワー（アイコンを押した後）の中のボタン・見出し文言を
// アイコン＋短い名前へ置き換える。正式名は title / aria-label /
// dataset.fullLabel に残すので、文言でボタンを探す処理は
// dataset.fullLabel を見れば今まで通り動く。
const MAP = new Map(Object.entries({
  // ✨便利 / 🌟新機能
  "✂️ 背景を切り抜く": "✂️ 背景抜き",
  "🤖 AI切り抜き（花・風景背景OK）": "🤖 AI抜き",
  "🤖 AIで切り抜く": "🤖 AI抜き",
  "✂️ AIでパーツを切り抜く": "✂️ AI部品抜き",
  "✨ 高精度AIパーツ分け（See-through）": "✨ AI分け",
  "🧩 パーツ分け補助": "🧩 分け補助",
  "🪄 タップでパーツ分け": "🪄 タップ分け",
  "✂️ 余白を一括トリム": "✂️ 余白トリム",
  "🧩 パーツシートを切り出す": "🧩 シート切出",
  "📦 パーツZIPを読み込む": "📦 部品ZIP読込",
  "⚙️ 自動セットアップ": "⚙️ 自動設定",
  "✅ チェックして書き出し": "✅ 確認して出力",
  "🪄 画像を綺麗に": "🪄 画像補正",
  "🖼 PNG書き出し": "🖼 PNG出力",
  "🪶 軽量書き出し": "🪶 軽量出力",
  "🗂️ パーツ別PNGを書き出し": "🗂️ 部品PNG出力",
  "🗂️ ZIPで書き出し": "🗂️ ZIP出力",
  "PNG ZIPで書き出し": "PNG ZIP出力",
  "1枚ずつ書き出し": "1枚ずつ出力",
  "📤 共有シートで送る": "📤 共有で送る",
  "チャット用に書き出し": "💬 チャット出力",
  "チャットで開く": "💬 チャットで開く",
  "エス用プリセット": "エス用",
  "花火用プリセット": "花火用",
  "😊 表情差分を作る": "😊 表情差分",
  "▶️ 動き・声プレビュー": "▶️ 動き確認",
  "🚀 ワンタップ完成": "🚀 一発完成",
  "🖼 背景を作る": "🖼 背景作成",
  "💾 画像を保存": "💾 画像保存",
  "🗣 話す動き": "🗣 口パク",
  "🔊 声で再生": "🔊 声再生",
  "✂️ クリッピング": "✂️ クリップ",
  "🕸️ 自動メッシュ（全パーツ）": "🕸️ 全メッシュ",
  "🕸️ 自動メッシュ（選択パーツ）": "🕸️ 選択メッシュ",
  "🗄️ 履歴・バックアップ": "🗄️ 控え",
  "今すぐバックアップ": "今すぐ控える",
  "🎚️ パーツスライダー": "🎚️ 調整",
  "🎬 アニメの作り方": "🎬 作り方",
  "✨ 試しにまばたきを作る": "✨ 瞬きを試作",
  "タイムラインを開く": "🎬 時間軸を開く",
  "今の縦を「開き100%」にする": "開き100%に設定",
  "このパーツを元に戻す": "↺ 元に戻す",
  // 選択・塗り足し
  "🪄 自動選択": "🪄 自動選択",
  "💧拾った色を透明化（背景消し）": "💧 色を透明化",
  "🖌️ この選択を自動塗り足しへ": "🖌️ 塗り足しへ",
  "🪄 この囲みを自動選択へ": "🪄 自動選択へ",
  "選択範囲を今の色で塗る": "🎨 範囲を塗る",
  "不透明部分を選択": "不透明を選択",
  "透明部分を選択": "透明を選択",
  "新しいパーツにする": "🧩 新部品化",
  "このパーツに適用": "この部品に適用",
  "選んだものを一覧から消す": "一覧から消す",
  "選んだパーツを追加": "選んだ部品を追加",
  // 工具・変形
  "↺ ペイント設定を初期値に戻す": "↺ 塗り設定初期化",
  "↺ 色調補正をリセット": "↺ 色補正リセット",
  "↺ 変形をリセット": "↺ 変形リセット",
  "中心位置をリセット": "中心リセット",
  "位置リセット": "位置リセット",
  "サイズ初期化": "大きさ初期化",
  "表示リセット": "表示リセット",
  "👁 表示／非表示": "👁 表示切替",
  "🔒 ロック切替": "🔒 ロック",
  "⇋ 左右反転": "⇋ 反転",
  "⧉ 複製": "⧉ 複製",
  "🗑 選択パーツのマスクを全消去": "🗑 マスク全消去",
  "🗑 選択パーツの塗りを全消去": "🗑 塗り全消去",
  "＋ 現在の表情を登録": "＋ 表情登録",
  "＋ 現在の設定を保存": "＋ 設定保存",
  "＋ 現在の色を登録": "＋ 色登録",
  "＋ レイヤーを追加": "＋ レイヤー追加",
  "＋ 画像を読み込む": "＋ 画像読込",
  "画像を読み込む": "画像読込",
  "パーツ一覧を更新": "部品一覧更新",
  "かんたんまばたき設定": "👀 瞬き設定",
  "左右の目を連動させる": "👀 目を連動",
  "トラック管理を開く": "トラック管理",
  "＋ キーフレーム": "＋ キー",
  // 見出し
  "✨ 便利機能": "✨ 便利",
  "✨便利機能": "✨ 便利",
  "パラメータ連動設定": "連動",
  "物理演算・自動揺れ": "物理・揺れ",
  "表情プリセット": "表情",
  "登録済みの連動": "登録済み連動",
}));

function normalize(text) {
  return text.replace(/\s+/g, " ").trim();
}

function shorten(full) {
  if (MAP.has(full)) return MAP.get(full);
  // 括弧の補足を落とす（例: AI切り抜き（…）→ AI切り抜き）
  const noParen = full.replace(/[（(][^）)]*[）)]\s*$/, "").trim();
  if (noParen.length >= 3 && noParen.length < full.length) return noParen;
  return null;
}

function applyTo(el) {
  if (!el || el.dataset.shortLabelFor === el.textContent) return;
  // 状態表示（数字・コロン・省略記号入り）は触らない
  const full = normalize(el.textContent);
  if (!full || full.length <= 5) return;
  if (/[0-9０-９:]|…|\.\.\./.test(full)) return;
  // 複雑な中身（入力欄や画像入り）は触らない
  if (el.querySelector("input, select, textarea, img, canvas")) return;
  const short = shorten(full);
  if (!short || short === full) return;
  if (!el.dataset.fullLabel) el.dataset.fullLabel = full;
  if (!el.title) el.title = full;
  if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", full);
  el.textContent = short;
  el.dataset.shortLabelFor = short;
}

function scan(root) {
  root.querySelectorAll(
    "button, h2, h3, .panel-heading, .panel-title"
  ).forEach(applyTo);
}

export function initializeShortLabels() {
  const drawer = document.getElementById("sideDrawer");
  if (!drawer || drawer.dataset.shortLabels) return;
  drawer.dataset.shortLabels = "1";
  scan(drawer);
  // 後から追加・文言変更されたボタンにも追従（自分の変更では回さない）
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan(drawer);
    });
  });
  observer.observe(drawer, {
    childList: true, subtree: true, characterData: true,
  });
}
