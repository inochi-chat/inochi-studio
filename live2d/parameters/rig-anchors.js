// リグのアンカー／ピボット修復 (?v=5600)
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
  return part?.category === "口"
    || /(^|[\s:_-])mouth($|[\s:_-])|口/i.test(String(part?.name || ""));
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
export function applyRigAnchors(state) {
  const pivot = estimateNeckPivot(state);
  let changed = 0;
  for (const part of state?.parts || []) {
    if (!(Number(part.width) > 0 && Number(part.height) > 0)) continue;
    if (String(part.name || "").startsWith("region:")) continue;
    if (isMouthPart(part)) {
      // 上唇を固定: 開閉で口の場所が上下しない
      if (unsetOrCenter(part.anchorX)) part.anchorX = 0.5;
      if (unsetOrCenter(part.anchorY)) { part.anchorY = 0.12; changed++; }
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
    const pid = binding.parameterId;
    if (["ParamAngleZ", "ParamAngleX", "ParamAngleY"].includes(pid)
        && isBodyPart(part)) return false;
    if (pid === "ParamMouthOpenY" && isMouthPart(part)
        && ["x", "y"].includes(binding.property)) return false;
    if (["ParamEyeLOpen", "ParamEyeROpen"].includes(pid)
        && isEyePart(part)
        && ["x", "y"].includes(binding.property)) return false;
    return true;
  });
  let changed = before - state.bindings.length;
  for (const binding of state.bindings) {
    const part = byId.get(binding.targetId);
    if (!part) continue;
    if (binding.parameterId === "ParamMouthOpenY"
        && binding.property === "scaleY" && isMouthPart(part)) {
      const base = Math.sign(binding.outputMax || 1) || 1;
      const lo = Math.min(Math.abs(binding.outputMin), Math.abs(binding.outputMax));
      const hi = Math.max(Math.abs(binding.outputMin), Math.abs(binding.outputMax));
      // 旧既定のように振れ幅が大きいものだけ寄せる (手調整の小さい値は残す)
      if (lo < 0.45 || hi > 1.35) {
        binding.outputMin = base * 0.55;
        binding.outputMax = base * 1.25;
        changed++;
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
  return changed;
}

export function repairRig(state) {
  return applyRigAnchors(state) + repairRigBindings(state);
}
