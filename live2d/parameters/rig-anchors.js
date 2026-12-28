// リグのアンカー／ピボット修復 (?v=5600、口表情クランプ ?v=7600、
// 口連動修復の冪等化＋ロック尊重 ?v=10400、口を潰して閉じる修正3)
// 口パクで口が移動する・まばたきが真っ直ぐ・首かしげで体が傾く、の再発防止。
//  - 口: 拡縮の中心 (anchor) を上唇に固定 → 開いても場所が動かない
//  - 目: 拡縮の中心を下まぶた側に固定 → 上まぶたが降りて閉じる
//  - 頭: 回転の中心 (pivot) を首に固定し、頭パーツ全部が同じ軸で傾く。
//        体パーツには顔の傾き (ParamAngleZ/X/Y) の連動を付けない／残さない。

const HEAD_CATS = new Set([
  "顔", "鼻", "口", "眉", "目", "虹彩", "瞳孔", "まつ毛", "白目",
  "前髪", "横髪", "後ろ髪", "髪", "耳", "帽子", "頭飾り", "花飾り"
]);
const BODY_CATS = new Set([
  "体", "上半身の服", "下半身の服", "袖", "腕", "手", "脚", "靴",
  "スカート", "首", "猫", "しっぽ"
]);
const HEAD_NAME =
  /face|head|nose|mouth|brow|eye|iris|irides|lash|hair|ear|headwear|顔|鼻|口|眉|目|瞳|虹彩|まつ毛|白目|髪|耳|帽子|花飾り/i;
const BODY_NAME =
  /body|topwear|legwear|sleeve|arm|hand|leg|foot|skirt|neck|cat|tail|体|服|袖|腕|手|脚|靴|首|猫|しっぽ/i;

export function partText(part) {
  return `${part?.category || ""} ${part?.name || ""}`;
}
export function isEyePart(part) {
  const name = String(part?.name || "");
  if (/眉|brow/i.test(name)) return false;
  return ["目", "虹彩", "瞳孔", "まつ毛", "白目"].includes(part?.category)
    || /eye|iris|irides|lash|目|瞳|虹彩|まつ毛|白目/i.test(name);
}
export function isMouthPart(part) {
  return ["口", "唇"].includes(part?.category)
    || /mouth|lip|口|唇|くち|クチ|リップ/i.test(String(part?.name || ""));
}
// 口の部位分け (第1段階): 上唇/下唇/口内/口角/汎用口。
// 部位ごとに拡縮中心が違うと口パクで上下がバラけるため、
// 口全体で共通の基準点 (上唇ライン) を共有する。
export function mouthRole(part) {
  const text = `${part?.category || ""} ${part?.name || ""}`.toLowerCase();
  if (/upper|上唇|うわくち|うわ唇/.test(text)) return "upper";
  if (/lower|下唇|したくち|下くち/.test(text)) return "lower";
  if (/corner|口角/.test(text)) return "corner";
  if (/inner|口内|開き口|mouth[-_ ]?open|open[-_ ]?mouth/.test(text)) return "inner";
  return "mouth";
}
// 部位ごとの口開閉 scaleY 範囲 (口修正3: 閉じ側は潰す)。
// 素材の口自体が開いている場合、閉じ=1.0 では元の開いた形より
// 閉じられないため、閉じ側を1未満にして縦に潰して閉じ線に近づける。
// 拡縮中心は口全体で共有する上唇ライン (applyRigAnchors) なので、
// 潰しても上唇の位置は動かず、下側が上唇へ寄って閉じる。
//  - mouth : 全体を0.2まで潰す (開いた素材でも閉じ線になる)
//  - upper : 上唇はほぼ不動。わずかに潰して下唇と合わせる
//  - lower : 下唇を0.35まで潰し、上唇ラインへ寄せて隙間を閉じる
//  - corner: 口角は中程度に潰す (横の形は scaleX 側で維持)
//  - inner : 口内はほぼ消す (閉じたら中は見えない)
// 開き側の値は従来どおり維持する。
export const MOUTH_OPEN_SCALE = {
  upper: [0.85, 1.12], lower: [0.35, 1.3], corner: [0.6, 1.1],
  inner: [0.05, 1], mouth: [0.2, 1.9]
};
// 直前の自動既定 (閉じ=1.0)。これと一致する既存連動だけ、
// 開き側を変えずに閉じ側を新しい潰し値へ移行する。
// ただし倍率 mag がほぼ1のものだけ: mag が大きい連動は、
// 過去の指数拡大で育った連動と、元から大きく配置したパーツの
// 連動を区別できないため、自動では書き換えない (拡大済みを
// 自動で戻す処理は安全性検証まで入れない、という条件を維持)。
const PREV_MOUTH_OPEN_SCALE = {
  upper: [1, 1.12], lower: [1, 1.3], corner: [1, 1.1],
  inner: [0.1, 1], mouth: [1, 1.9]
};
// 旧自動既定の範囲。これと一致する連動だけ新しい範囲へ寄せる
// (手で調整した違う範囲はそのまま残す)。
const OLD_MOUTH_OPEN_SCALE = {
  upper: [1, 1.05], lower: [1, 1.08], corner: [1, 1.05],
  inner: [0.12, 1], mouth: [1, 1.3]
};

// ---- 口の表情差分の縦伸びクランプ (?v=7600) ----
// expression:surprise-mouth 等は既に開いた形で描かれているのに、
// 通常口の開閉範囲 (mouth 部位 [1, 1.9]) が当たると話すたびに
// 大きなV字へ伸びる。表情口の scaleY 連動は基準倍率の
// 1.35倍までとし、それを超える既存連動は頭打ちに直す。
// 範囲内の手調整はそのまま残す。
export const MOUTH_EXPRESSION_SCALE_Y_MAX = 1.35;
export function isMouthExpressionPart(part) {
  const name = String(part?.name || "");
  return name.startsWith("expression:") && /mouth/.test(name);
}
export function clampMouthExpressionBindings(state) {
  if (!Array.isArray(state?.bindings)) return 0;
  const byId = new Map((state.parts || []).map(p => [p.id, p]));
  let changed = 0;
  for (const binding of state.bindings) {
    if (binding.property !== "scaleY") continue;
    const part = byId.get(binding.targetId);
    if (!part || part.locked || !isMouthExpressionPart(part)) continue;
    const nominal = Math.abs(Number(part.openScaleY)) || 1;
    const cap = nominal * MOUTH_EXPRESSION_SCALE_Y_MAX;
    for (const key of ["outputMin", "outputMax"]) {
      const v = Number(binding[key]);
      if (!Number.isFinite(v) || Math.abs(v) <= cap) continue;
      binding[key] = Math.sign(v) * cap;
      changed++;
    }
  }
  return changed;
}

export function mouthGroupParts(state) {
  return (state?.parts || []).filter(part =>
    isMouthPart(part)
    && !String(part.name || "").startsWith("region:")
    && !String(part.name || "").startsWith("expression:")
    && Number(part.width) > 0 && Number(part.height) > 0);
}
export function mouthGroupAnchor(state) {
  const parts = mouthGroupParts(state);
  if (!parts.length) return null;
  const minX = Math.min(...parts.map(part => part.x));
  const maxX = Math.max(...parts.map(part => part.x + part.width));
  const minY = Math.min(...parts.map(part => part.y));
  const maxY = Math.max(...parts.map(part => part.y + part.height));
  // 上唇ライン = 口グループ上端寄り。全部位で同じ絶対座標を使う
  return { x: (minX + maxX) / 2, y: minY + (maxY - minY) * 0.12,
    width: maxX - minX, height: maxY - minY };
}

export function isHeadPart(part) {
  if (HEAD_CATS.has(part?.category)) return true;
  if (BODY_CATS.has(part?.category)) return false;
  const name = String(part?.name || "");
  if (/^expression:/.test(name)) return true;
  return HEAD_NAME.test(name) && !BODY_NAME.test(name);
}
export function isBodyPart(part) {
  if (BODY_CATS.has(part?.category)) return true;
  if (HEAD_CATS.has(part?.category)) return false;
  const name = String(part?.name || "");
  return BODY_NAME.test(name) && !HEAD_NAME.test(name);
}

// 首の回転軸の推定: 首パーツ中心 → 顔の下端中央 → 全体範囲の上寄り
export function estimateNeckPivot(state) {
  const parts = (state?.parts || []).filter(p =>
    Number(p.width) > 0 && Number(p.height) > 0);
  const neck = parts.find(p => p.category === "首"
    || /(^|[\s:_-])neck($|[\s:_-])/i.test(String(p.name || "")));
  if (neck) {
    return { x: neck.x + neck.width / 2, y: neck.y + neck.height * 0.98 };
  }
  const face = parts.find(p => p.category === "顔"
    || /(^|[\s:_-])face($|[\s:_-])/i.test(String(p.name || "")));
  if (face) {
    return { x: face.x + face.width / 2, y: face.y + face.height * 0.98 };
  }
  if (!parts.length) return null;
  const minX = Math.min(...parts.map(p => p.x));
  const maxX = Math.max(...parts.map(p => p.x + p.width));
  const minY = Math.min(...parts.map(p => p.y));
  const maxY = Math.max(...parts.map(p => p.y + p.height));
  return { x: (minX + maxX) / 2, y: minY + (maxY - minY) * 0.34 };
}

function unsetOrCenter(v) {
  return !Number.isFinite(v) || Math.abs(v - 0.5) < 0.001;
}

// アンカー／ピボットを設定する。手で付けた値 (中心以外) は上書きしない。
// ?v=11000: 手動アンカー (part.anchorManual) は中心・0.12 等の
// 自動値と一致していても絶対に上書きしない。
export function applyRigAnchors(state) {
  const pivot = estimateNeckPivot(state);
  const mouthAnchor = mouthGroupAnchor(state);
  let changed = 0;
  for (const part of state?.parts || []) {
    // ロック中パーツの anchor/pivot は書き換えない (?v=10400)
    if (part.locked) continue;
    if (!(Number(part.width) > 0 && Number(part.height) > 0)) continue;
    if (String(part.name || "").startsWith("region:")) continue;
    if (part.anchorManual === true) {
      // 手動アンカーは自動修復で触らない (ピボットだけ従来どおり)
    } else if (isMouthPart(part)
        && !String(part.name || "").startsWith("expression:")) {
      // 口全体で共通の上唇ラインを拡縮中心にする (部位ごとに
      // 中心が違うと口パクで上下がバラける)。旧自動値 0.12 と
      // 自分で付けた共有アンカーは更新し、手付けの値は残す。
      const autoY = unsetOrCenter(part.anchorY)
        || Math.abs(part.anchorY - 0.12) < 0.001
        || part.mouthGroupAnchor === true;
      if (mouthAnchor && autoY) {
        const nextX = (mouthAnchor.x - part.x) / part.width;
        const nextY = (mouthAnchor.y - part.y) / part.height;
        if (part.anchorX !== nextX || part.anchorY !== nextY) changed++;
        part.anchorX = nextX;
        part.anchorY = nextY;
        part.mouthGroupAnchor = true;
      } else if (unsetOrCenter(part.anchorX)) {
        part.anchorX = 0.5;
      }
    } else if (isEyePart(part)) {
      // 下まぶた側を固定: 上まぶたが降りて閉じる (真っ直ぐ潰れない)
      if (unsetOrCenter(part.anchorX)) part.anchorX = 0.5;
      if (unsetOrCenter(part.anchorY)) { part.anchorY = 0.88; changed++; }
    }
    if (pivot && isHeadPart(part)) {
      // 頭パーツ全部、首を軸に同じだけ傾く
      const px = (pivot.x - part.x) / part.width;
      const py = (pivot.y - part.y) / part.height;
      if (unsetOrCenter(part.pivotX) && unsetOrCenter(part.pivotY)) {
        part.pivotX = px;
        part.pivotY = py;
        changed++;
      }
    }
  }
  return changed;
}

// 既存の悪い連動を直す:
//  - 体パーツに付いた顔の傾き連動を外す (首かしげで体が傾く原因)
//  - 口の開閉に付いた位置移動 (x/y) を外す (口パクで場所が動く原因)
//  - 目の開閉に付いた位置移動を外す
//  - 口・目の拡縮範囲を穏やかな値へ寄せる (旧既定 0.25〜1.3 等)
export function repairRigBindings(state) {
  if (!Array.isArray(state?.bindings)) return 0;
  const byId = new Map((state.parts || []).map(p => [p.id, p]));
  const before = state.bindings.length;
  state.bindings = state.bindings.filter(binding => {
    const part = byId.get(binding.targetId);
    if (!part || binding.targetType !== "part") return true;
    // ロック中パーツの連動は削除も書き換えもしない (?v=10400)
    if (part.locked) return true;
    const pid = binding.parameterId;
    if (["ParamAngleZ", "ParamAngleX", "ParamAngleY"].includes(pid)
        && isBodyPart(part)) return false;
    if (pid === "ParamMouthOpenY" && isMouthPart(part)
        && ["x", "y"].includes(binding.property)
        // 下唇・口角の下げ移動は口パクの正しい動きなので残す
        && !(binding.property === "y"
          && ["lower", "corner"].includes(mouthRole(part)))) return false;
    if (["ParamEyeLOpen", "ParamEyeROpen"].includes(pid)
        && isEyePart(part)
        && ["x", "y"].includes(binding.property)) return false;
    return true;
  });
  let changed = before - state.bindings.length;
  for (const binding of state.bindings) {
    const part = byId.get(binding.targetId);
    if (!part || part.locked) continue;
    if (binding.parameterId === "ParamMouthOpenY"
        && binding.property === "scaleY" && isMouthPart(part)
        && !isMouthExpressionPart(part)) {
      const base = Math.sign(binding.outputMax || 1) || 1;
      const lo = Math.min(Math.abs(binding.outputMin), Math.abs(binding.outputMax));
      const hi = Math.max(Math.abs(binding.outputMin), Math.abs(binding.outputMax));
      // 旧既定と一致する連動だけ部位ごとの範囲へ寄せる (?v=10400)。
      // 以前は lo/hi<0.75 でも修復していたが、正常な通常口 [1,1.9]
      // (比0.526) を誤判定し、実行のたび約1.52倍ずつ拡大し続けた。
      // 正常範囲・手調整・拡大済みの連動は一切書き換えない
      // (拡大済みを自動で戻す処理は安全性検証まで入れない)。
      const role0 = mouthRole(part);
      const [oldLo, oldHi] = OLD_MOUTH_OPEN_SCALE[role0];
      const mag0 = hi / oldHi;
      const isOldAuto = Math.abs(lo - oldLo * mag0) < 0.03 * mag0
        && Math.abs(hi - oldHi * mag0) < 0.03 * mag0;
      if (isOldAuto) {
        const [roleLo, roleHi] = MOUTH_OPEN_SCALE[mouthRole(part)];
        const mag = mag0;
        const nextMin = base * roleLo * mag;
        const nextMax = base * roleHi * mag;
        if (binding.outputMin !== nextMin
            || binding.outputMax !== nextMax) {
          binding.outputMin = nextMin;
          binding.outputMax = nextMax;
          changed++;
        }
      } else {
        // 口修正3: 直前の自動既定 (閉じ=1.0) の既存連動は、
        // 開き側 (outputMax) を変えず閉じ側 (outputMin) だけ
        // 潰し値へ移行する。条件は全部そろった場合のみ:
        //  - 閉じ側が outputMin 側にある通常の向き
        //  - 直前既定と一致 (手調整した違う範囲は残す)
        //  - 倍率 mag がほぼ1 (拡大済み連動は区別できないため
        //    書き換えない。元から大きく配置したパーツも対象外)
        // 移行後は直前既定と一致しなくなるので、何度実行しても
        // 同じ結果になる (冪等)。
        const [prevLo, prevHi] = PREV_MOUTH_OPEN_SCALE[role0];
        const magP = hi / prevHi;
        const isPrevAuto = Math.abs(binding.outputMin) <= Math.abs(binding.outputMax)
          && Math.abs(lo - prevLo * magP) < 0.03 * magP
          && Math.abs(hi - prevHi * magP) < 0.03 * magP
          && magP >= 0.85 && magP <= 1.15;
        if (isPrevAuto) {
          const [roleLo] = MOUTH_OPEN_SCALE[role0];
          const nextMin = base * roleLo * magP;
          if (binding.outputMin !== nextMin) {
            binding.outputMin = nextMin;
            changed++;
          }
        }
      }
    }
    if (["ParamEyeLOpen", "ParamEyeROpen"].includes(binding.parameterId)
        && binding.property === "scaleY" && isEyePart(part)) {
      const base = Math.sign(binding.outputMax || 1) || 1;
      if (Math.abs(binding.outputMin) > 0.2) {
        binding.outputMin = base * 0.05;
        changed++;
      }
    }
  }
  changed += clampMouthExpressionBindings(state);
  return changed;
}

export function repairRig(state) {
  return applyRigAnchors(state) + repairRigBindings(state);
}
