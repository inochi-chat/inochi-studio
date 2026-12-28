// 口パーツを上唇・下唇・口内に分ける (口分割ボタン)。
// 選択中パーツの画像そのものを、自動選択ハイブリッドで3分割する。
// 色分類は種点決めと穴埋め、境界決定は自動選択 (wandSelect) が主役。
// 描き直しはしない。境界に解像度比例（最低2px）の重なりを持たせ、動いても隙間を開けない。
// プレビュー＋キャンセル完全無変更。元の口パーツは削除せず非表示で残す。
// 分けた後は mouth-upper/lower/inner として部位別連動を明示的に付ける。
import { createPart } from "../parts/part-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";
import { fillHoles } from "./stage2-extract.js?v=10200";
import { wandSelect, growShrink } from "./select-tools-core.js?v=10100";
import { combineSelection, edgeSnapSelection }
  from "./part-wand.js?v=10100";
import { MOUTH_OPEN_SCALE } from "../parameters/rig-anchors.js?v=11000";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const MOUTH_SPLIT_DEFS = [
  { role: "inner", name: "mouth-inner", label: "口の中" },
  { role: "lower", name: "mouth-lower", label: "下唇" },
  { role: "upper", name: "mouth-upper", label: "上唇" }
];

// ---------- 純粋関数: 分割 (自動選択ハイブリッド) ----------
// 色分類は種点決めと穴埋め、境界決定は自動選択 (wandSelect) が主役。
// wandSelect は透明画素 (alpha<16) を一致扱いしないため、周囲が透明な
// 口だけパーツでは選択が透明部分を越えて肌へ広がらない。加えて全マスクを
// 不透明画素のみに制限する。口パーツ内に肌色画素が残っている場合だけ、
// 許容差スイープ＋崖検出＋口領域限定で漏れを止める。
export function overlapPxFor(h) {
  return clamp(Math.round(h * 0.03), 2, 6);
}
function maskStats(mask, w, h) {
  let count = 0, edge = 0, minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    count++;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge++;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return { count, edge, minX, minY, maxX, maxY };
}
function restrictOpaque(mask, opaque) {
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] && opaque[i]) out[i] = 255;
  }
  return out;
}
// 許容差スイープ: 8→40 を段階的に試し、面積急膨張 (崖) か画像縁接触か
// 不透明面積の大半を占めたら1つ手前を採用する。肌色への漏れを止める。
export function sweepWand(data, w, h, x, y, opaque, opaqueCount,
  maxTolerance = 40) {
  const tolerances = [8, 12, 16, 20, 24, 28, 32, 36, 40]
    .filter(t => t <= maxTolerance);
  let prev = null;
  for (const tolerance of tolerances) {
    const mask = restrictOpaque(
      wandSelect(data, w, h, x, y, tolerance, true), opaque);
    const st = maskStats(mask, w, h);
    const cliff = prev && st.count > prev.count * 2.2
      && st.count - prev.count > Math.max(30, prev.count * 0.5);
    const edgeLeak = prev && st.edge > Math.max(6, st.count * 0.03)
      && st.edge > prev.edge + 4;
    const huge = prev && opaqueCount
      && st.count > opaqueCount * 0.7;
    if (cliff || edgeLeak || huge) return prev;
    prev = { mask, tolerance, count: st.count, edge: st.edge };
  }
  return prev;
}
// プレビューのタップ修正用: タップ位置を自動選択する
export function mouthTapSelection(data, w, h, x, y) {
  const opaque = new Uint8Array(w * h);
  let opaqueCount = 0;
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] > 10) { opaque[i] = 1; opaqueCount++; }
  }
  const ix = clamp(Math.round(x), 0, w - 1);
  const iy = clamp(Math.round(y), 0, h - 1);
  if (!opaque[iy * w + ix]) return new Uint8Array(w * h);
  return sweepWand(data, w, h, ix, iy, opaque, opaqueCount).mask;
}
// タップ修正を分割結果へ反映する純粋関数。足す場合は他パーツから引く。
export function applyTapEdit(split, role, mode, selection, opaque, w, h) {
  const target = split.parts.find(p => p.role === role);
  if (!target || !target.raw) return { ok: false, reason: "対象がありません" };
  const before = split.parts.map(p => new Uint8Array(p.raw));
  if (mode === "subtract") {
    target.raw = combineSelection(target.raw, selection, "subtract");
  } else {
    target.raw = combineSelection(target.raw, selection, "add");
    for (const p of split.parts) {
      if (p !== target) {
        p.raw = combineSelection(p.raw, selection, "subtract");
      }
    }
  }
  for (const p of split.parts) {
    p.raw = restrictOpaque(p.raw, opaque);
    refreshPart(p, opaque, w, h);
  }
  if (target.count < 12) {
    split.parts.forEach((p, i) => {
      p.raw = before[i]; refreshPart(p, opaque, w, h);
    });
    return { ok: false, reason: "そのパーツが小さくなりすぎるため戻しました" };
  }
  return { ok: true };
}
// プレビュー表示座標 → 画像座標。表示を拡大しても rect 基準で正しく変換する。
export function tapPointToImage(clientX, clientY, rect, w, h) {
  if (!rect || !rect.width || !rect.height) return null;
  return {
    x: (clientX - rect.left) / rect.width * w,
    y: (clientY - rect.top) / rect.height * h
  };
}
// タップ結果をモーダル内ステータス行へ出す文言。全タップ経路で必ず何か返す。
export function describeTapEdit({ ok, reason, mode, label,
  beforeCount, afterCount, selectionCount }) {
  if (!selectionCount) return "そこは透明で選択できません";
  if (!ok) return reason || "そのタップでは変更できませんでした";
  const delta = afterCount - beforeCount;
  if (mode === "subtract") {
    if (delta < 0) return `${-delta}pxを${label}から引きました`;
    return `${label}には入っていない場所です。別のパーツボタンを選んでね`;
  }
  if (delta > 0) return `${delta}pxを${label}に足しました`;
  return `既に${label}に入っています。別のパーツボタンを選んでね`;
}
function refreshPart(part, opaque, w, h) {
  part.mask = featherMask(part.raw, opaque, w, h);
  const st = maskStats(part.raw, w, h);
  part.count = st.count;
  part.bbox = st.count
    ? { x: st.minX, y: st.minY, w: st.maxX - st.minX + 1,
        h: st.maxY - st.minY + 1 }
    : { x: 0, y: 0, w: 1, h: 1 };
}

export function splitMouthPixels(data, w, h, opts = {}) {
  const shift = Math.round(opts.shift || 0);
  const fail = reason => ({ ok: false, mode: null, parts: [], reason });
  if (!data || w < 8 || h < 8) return fail("口画像が小さすぎます。");
  const opaque = new Uint8Array(w * h);
  let opaqueCount = 0;
  let oMinX = w, oMinY = h, oMaxX = -1, oMaxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (data[i * 4 + 3] > 10) {
      opaque[i] = 1; opaqueCount++;
      if (x < oMinX) oMinX = x; if (x > oMaxX) oMaxX = x;
      if (y < oMinY) oMinY = y; if (y > oMaxY) oMaxY = y;
    }
  }
  if (opaqueCount < 60) return fail("口画像の不透明な部分が少なすぎます。");
  const overlap = overlapPxFor(h);
  const px = i => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const lumOf = i => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
  const satOf = i => {
    const [r, g, b] = px(i);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mx ? (mx - mn) / mx : 0;
  };
  // 肌色サンプル: 四隅の不透明画素の中央値 (取れなければ null)
  const cw = Math.max(2, Math.round(w * 0.12));
  const ch = Math.max(2, Math.round(h * 0.12));
  const cornerPx = [];
  for (const [ox, oy] of [[0, 0], [w - cw, 0], [0, h - ch], [w - cw, h - ch]]) {
    for (let y = oy; y < oy + ch; y++) for (let x = ox; x < ox + cw; x++) {
      const i = y * w + x;
      if (opaque[i]) cornerPx.push(px(i));
    }
  }
  const skin = cornerPx.length >= 20
    ? [0, 1, 2].map(c => cornerPx.map(p => p[c])
        .sort((a, b) => a - b)[cornerPx.length >> 1])
    : null;
  const isSkin = i => {
    if (!skin) return false;
    const [r, g, b] = px(i);
    return Math.hypot(r - skin[0], g - skin[1], b - skin[2]) < 38
      && lumOf(i) > 150;
  };
  const mouthLike = i => opaque[i] && !isSkin(i)
    && (lumOf(i) < 180 || satOf(i) > 0.14
      || data[i * 4] > data[i * 4 + 1] + 12);

  // 口内の種候補: まず厳密 (暗い/濃い赤)、無ければ薄ピンクまで緩める。
  // 緩めた場合は唇と合体しないよう、不透明境界に触れない塊だけ採用する。
  const findInnerComp = (seedFn, requireEnclosed) => {
    const seed = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (opaque[i] && !isSkin(i) && seedFn(i)) seed[i] = 1;
    }
    return connectedComponents(seed, w, h)
      .filter(c => {
        if (c.px.length < Math.max(20, opaqueCount * 0.008)
          || c.px.length > opaqueCount * 0.6
          || c.edge > Math.max(4, c.px.length * 0.05)
          || c.bh < Math.max(5, h * 0.05)
          || c.bw / Math.max(1, c.bh) >= 8
          || Math.abs(c.mx - w / 2) >= w * 0.35
          || c.my <= h * 0.1 || c.my >= h * 0.9) return false;
        if (!requireEnclosed) return true;
        let boundary = 0;
        for (const i of c.px) {
          const x = i % w, y = (i / w) | 0;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1
            || !opaque[i - 1] || !opaque[i + 1]
            || !opaque[i - w] || !opaque[i + w]) boundary++;
        }
        return boundary <= Math.max(2, c.px.length * 0.02);
      })
      .map(c => ({ c, score: c.px.length
        * (1 - Math.abs(c.mx - w / 2) / w) }))
      .sort((a, b) => b.score - a.score)[0]?.c || null;
  };
  const innerComp = findInnerComp(i => {
      const [r, g, b] = px(i);
      return lumOf(i) < 110
        || (r > g + 30 && r > b + 20 && lumOf(i) < 150 && satOf(i) > 0.35);
    }, false)
    || findInnerComp(i => {
      const [r, g, b] = px(i);
      return r > g + 20 && r > b + 10 && lumOf(i) < 180 && satOf(i) > 0.25;
    }, true);

  const raw = { upper: new Uint8Array(w * h),
    lower: new Uint8Array(w * h), inner: new Uint8Array(w * h) };
  let mode, core = null;

  const lipSeed = (x0, x1, y0, y1) => {
    let best = null, bestScore = -Infinity;
    const cx = (x0 + x1) / 2;
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
        const i = y * w + x;
        if (!mouthLike(i)) continue;
        const [r, g] = px(i);
        const score = satOf(i) * 140 + Math.max(0, r - g)
          + Math.max(0, 180 - lumOf(i)) * 0.3
          - Math.abs(x - cx) * 0.6;
        if (score > bestScore) { bestScore = score; best = { x, y }; }
      }
    }
    return bestScore > 25 ? best : null;
  };
  const addWand = (role, point, clip) => {
    if (!point) return;
    const found = sweepWand(data, w, h, point.x, point.y,
      opaque, opaqueCount);
    if (!found) return;
    let mask = edgeSnapSelection(found.mask, data, w, h, 1);
    mask = restrictOpaque(mask, opaque);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i] && clip(x, y) && !isSkin(i)) raw[role][i] = 255;
    }
  };

  if (innerComp) {
    mode = "open";
    const seedMask = new Uint8Array(w * h);
    for (const i of innerComp.px) seedMask[i] = 255;
    const filled = fillHoles(seedMask, w, h);
    const tops = new Array(w).fill(null);
    const bottoms = new Array(w).fill(null);
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (!filled[i] || !opaque[i]) continue;
      if (tops[x] === null) tops[x] = y;
      bottoms[x] = y;
    }
    const valid = tops.map((t, x) => t !== null ? x : -1)
      .filter(x => x >= 0);
    if (valid.length < Math.max(8, w * 0.1)) {
      return fail("口の中の範囲が狭すぎて分けられませんでした。");
    }
    const fillGaps = arr => {
      const out = arr.slice(); let last = null;
      for (let x = 0; x < w; x++) {
        if (out[x] !== null) last = out[x];
        else if (last !== null) out[x] = last;
      }
      last = null;
      for (let x = w - 1; x >= 0; x--) {
        if (out[x] !== null) last = out[x];
        else if (last !== null) out[x] = last;
      }
      return out;
    };
    const smooth = arr => {
      const win = Math.max(1, Math.round(w / 20)) | 1;
      const half = (win - 1) / 2;
      return arr.map((_, x) => {
        let sum = 0, n = 0;
        for (let dx = -half; dx <= half; dx++) {
          sum += arr[clamp(x + dx, 0, w - 1)]; n++;
        }
        return sum / n;
      });
    };
    const topS = smooth(fillGaps(tops));
    const botS = smooth(fillGaps(bottoms));
    const topAt = x => topS[x] + shift;
    const bottomAt = x => botS[x] + shift;
    const inMinX = Math.min(...valid), inMaxX = Math.max(...valid);
    const inW = inMaxX - inMinX + 1;
    const inTop = Math.min(...valid.map(x => tops[x]));
    const inBottom = Math.max(...valid.map(x => bottoms[x]));
    const inH = inBottom - inTop + 1;
    // 口領域: 口内枠を広げた範囲だけを分割対象にする (影・髪・服を除外)
    const padX = Math.max(4, Math.round(inW * 0.18));
    const padTop = Math.max(6, Math.round(inH * 0.85));
    const padBottom = Math.max(6, Math.round(inH * 0.85));
    const region = {
      x0: Math.max(0, inMinX - padX), x1: Math.min(w - 1, inMaxX + padX),
      y0: Math.max(0, inTop - padTop), y1: Math.min(h - 1, inBottom + padBottom)
    };
    core = { x0: inMinX, x1: inMaxX, y0: inTop, y1: inBottom };
    const inRegion = (x, y) => x >= region.x0 && x <= region.x1
      && y >= region.y0 && y <= region.y1;
    // 口内: 重心に最も近い種画素から自動選択
    let innerSeed = null, bestD = Infinity;
    for (const i of innerComp.px) {
      const x = i % w, y = (i / w) | 0;
      const d = (x - innerComp.mx) ** 2 + (y - innerComp.my) ** 2;
      if (d < bestD) { bestD = d; innerSeed = { x, y }; }
    }
    addWand("inner", innerSeed, inRegion);
    // 口内に囲まれた画素 (歯・舌) は位置で振り分け
    const enclosed = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (filled[i] && opaque[i] && !raw.inner[i]) enclosed[i] = 1;
    }
    for (const c of connectedComponents(enclosed, w, h)) {
      const role = c.my < innerComp.my ? "upper" : "lower";
      // 歯らしい明るい成分だけ唇側へ。暗い残りは口内へ
      let bright = 0;
      for (const i of c.px) if (lumOf(i) > 175) bright++;
      const target = bright > c.px.length * 0.5 ? role : "inner";
      for (const i of c.px) raw[target][i] = 255;
    }
    for (const i of innerComp.px) raw.inner[i] = 255;
    // 上唇・下唇: 口内の上下で種点を取り自動選択
    addWand("upper",
      lipSeed(inMinX, inMaxX, region.y0, inTop + 2),
      (x, y) => inRegion(x, y) && y <= bottomAt(x) + overlap);
    addWand("lower",
      lipSeed(inMinX, inMaxX, inBottom - 2, region.y1),
      (x, y) => inRegion(x, y) && y >= topAt(x) - overlap);
    // 穴埋め: 口領域の中だけ、口らしい画素を行バンドで割り当て
    for (let x = region.x0; x <= region.x1; x++) {
      for (let y = region.y0; y <= region.y1; y++) {
        const i = y * w + x;
        // 歯 (明るく低彩度) は位置で上唇側/下唇側へ振り分ける
        if (opaque[i] && !isSkin(i) && lumOf(i) > 190 && satOf(i) < 0.12
          && y >= topAt(x) - overlap * 2 && y <= bottomAt(x) + overlap * 2) {
          raw[y < innerComp.my ? "upper" : "lower"][i] = 255;
          continue;
        }
        if (!mouthLike(i)) continue;
        if (y < topAt(x) + overlap) raw.upper[i] = 255;
        if (y > bottomAt(x) - overlap) raw.lower[i] = 255;
        if (y >= topAt(x) - overlap && y <= bottomAt(x) + overlap
          && filled[i]) raw.inner[i] = 255;
      }
    }
  } else {
    // 閉じ口素材: 列ごとの最暗点を複数種点にして線を追う
    mode = "closed";
    const oW = oMaxX - oMinX + 1, oH = oMaxY - oMinY + 1;
    const bandY0 = Math.floor(oMinY + oH * 0.2);
    const bandY1 = Math.ceil(oMinY + oH * 0.8);
    const skinLum = skin ? (skin[0] + skin[1] + skin[2]) / 3 : 210;
    const darkThr = Math.min(150, skinLum - 45);
    const points = [];
    for (let x = oMinX; x <= oMaxX; x++) {
      let bestY = -1, bestLum = Infinity;
      for (let y = bandY0; y <= bandY1; y++) {
        const i = y * w + x;
        if (!opaque[i]) continue;
        const lum = lumOf(i);
        if (lum < bestLum) { bestLum = lum; bestY = y; }
      }
      if (bestY >= 0 && bestLum < darkThr) points.push({ x, y: bestY });
    }
    if (!points.length) {
      return fail("口の中も唇の境目の線も見つけられませんでした。"
        + "開いた口か、境目のはっきりした口パーツを選んでね。");
    }
    const sortedY = points.map(p => p.y).sort((a, b) => a - b);
    const medianY = sortedY[sortedY.length >> 1];
    const kept = points.filter(p =>
      Math.abs(p.y - medianY) <= Math.max(5, h * 0.14));
    const span = kept.length
      ? Math.max(...kept.map(p => p.x)) - Math.min(...kept.map(p => p.x)) + 1
      : 0;
    if (kept.length < Math.max(10, oW * 0.2)
      || span < Math.max(12, oW * 0.25)) {
      return fail("唇の境目の線が短くて分けられませんでした。"
        + "境目のはっきりした口パーツを選んでね。");
    }
    const lineX0 = Math.min(...kept.map(p => p.x));
    const lineX1 = Math.max(...kept.map(p => p.x));
    const curve = new Array(w).fill(medianY);
    for (const p of kept) curve[p.x] = p.y;
    let last = medianY;
    for (let x = 0; x < w; x++) {
      if (kept.some(p => p.x === x)) last = curve[x];
      else curve[x] = last;
    }
    last = medianY;
    for (let x = w - 1; x >= 0; x--) {
      if (kept.some(p => p.x === x)) last = curve[x];
      else if (x < lineX0) curve[x] = last;
    }
    const win = Math.max(1, Math.round(w / 16)) | 1;
    const halfWin = (win - 1) / 2;
    const curveS = curve.map((_, x) => {
      let sum = 0, n = 0;
      for (let dx = -halfWin; dx <= halfWin; dx++) {
        sum += curve[clamp(x + dx, 0, w - 1)]; n++;
      }
      return sum / n + shift;
    });
    // 複数種点で線を自動選択して合成
    let lineMask = new Uint8Array(w * h);
    const step = Math.max(2, Math.round(span / 14));
    for (let k = 0; k < kept.length; k += step) {
      const p = kept[k];
      const found = sweepWand(data, w, h, p.x, p.y,
        opaque, opaqueCount, 20);
      if (found) lineMask = combineSelection(lineMask, found.mask, "add");
    }
    const padX = Math.max(4, Math.round(span * 0.15));
    const bandHalf = clamp(Math.round(span * 0.3), 8, 48);
    const region = {
      x0: Math.max(0, lineX0 - padX), x1: Math.min(w - 1, lineX1 + padX)
    };
    core = { x0: lineX0, x1: lineX1, y0: medianY - bandHalf,
      y1: medianY + bandHalf };
    const inBand = (x, y) => x >= region.x0 && x <= region.x1
      && Math.abs(y - curveS[x]) <= bandHalf;
    addWand("upper",
      lipSeed(lineX0, lineX1, medianY - bandHalf, medianY),
      (x, y) => inBand(x, y) && y <= curveS[x] + overlap);
    addWand("lower",
      lipSeed(lineX0, lineX1, medianY, medianY + bandHalf),
      (x, y) => inBand(x, y) && y >= curveS[x] - overlap);
    for (let x = region.x0; x <= region.x1; x++) {
      for (let y = 0; y < h; y++) {
        const i = y * w + x;
        if (!inBand(x, y)) continue;
        if (lineMask[i] && Math.abs(y - curveS[x]) <= overlap + 2) {
          raw.upper[i] = 255; raw.lower[i] = 255;
          continue;
        }
        if (!mouthLike(i)) continue;
        if (y <= curveS[x] + overlap) raw.upper[i] = 255;
        if (y >= curveS[x] - overlap) raw.lower[i] = 255;
      }
    }
  }

  // 口から離れた stray 成分 (頬の線・服・影) を除去する
  if (core) {
    const padCx = overlap + 4;
    const padCy = overlap + 4;
    for (const role of ["upper", "lower", "inner"]) {
      const comps = connectedComponents(raw[role], w, h)
        .sort((a, b) => b.px.length - a.px.length);
      if (comps.length <= 1) continue;
      const kept = new Uint8Array(w * h);
      comps.forEach((c, idx) => {
        const nearCore = c.mx + c.bw / 2 >= core.x0 - padCx
          && c.mx - c.bw / 2 <= core.x1 + padCx
          && c.my + c.bh / 2 >= core.y0 - padCy
          && c.my - c.bh / 2 <= core.y1 + padCy;
        if (idx === 0 || nearCore) {
          for (const i of c.px) kept[i] = 255;
        }
      });
      raw[role] = kept;
    }
  }
  // 重なりを growShrink で付与し、不透明画素のみに制限する
  for (const role of ["upper", "lower", "inner"]) {
    if (!maskStats(raw[role], w, h).count) continue;
    raw[role] = restrictOpaque(
      growShrink(raw[role], w, h, overlap), opaque);
    // 肌画素は重なりでも取り込まない (口だけパーツでは透明が障壁)
    for (let i = 0; i < w * h; i++) {
      if (raw[role][i] && isSkin(i)) raw[role][i] = 0;
    }
  }
  const parts = [];
  for (const def of MOUTH_SPLIT_DEFS) {
    if (mode === "closed" && def.role === "inner") continue;
    const part = { ...def, raw: raw[def.role], enabled: true };
    refreshPart(part, opaque, w, h);
    if (part.count < Math.max(12, opaqueCount * 0.015)) {
      return fail(`${def.label}の部分が少なすぎて分けられませんでした。`
        + "境界スライダーやタップ修正で調整するか、別の口パーツを選んでね。");
    }
    parts.push(part);
  }
  return { ok: true, mode, parts, reason: null, opaque };
}


function connectedComponents(mask, w, h) {
  const seen = new Uint8Array(w * h), comps = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || seen[s]) continue;
    const stack = [s]; seen[s] = 1;
    const px = []; let edge = 0, sx = 0, sy = 0;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    while (stack.length) {
      const i = stack.pop(); px.push(i);
      const x = i % w, y = (i / w) | 0; sx += x; sy += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge++;
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (j < 0 || j >= w * h || seen[j] || !mask[j]) continue;
        if (Math.abs((j % w) - x) > 1) continue;
        seen[j] = 1; stack.push(j);
      }
    }
    comps.push({ px, edge, mx: sx / px.length, my: sy / px.length,
      bw: maxX - minX + 1, bh: maxY - minY + 1 });
  }
  return comps;
}

// 本体255固定、境界の外側1pxだけ部分アルファ (stage2と同じ急峻さ)
function featherMask(raw, opaque, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (raw[i]) { out[i] = 255; continue; }
    if (!opaque[i]) continue;
    let nb = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && raw[ny * w + nx]) nb++;
    }
    if (nb >= 3) out[i] = Math.min(160, 40 + nb * 18);
  }
  return out;
}

// ---------- 対象チェック ----------
export function mouthSplitTargetError(state) {
  const part = (state.parts || []).find(p => p.id === state.selectedPartId);
  if (!part) return "先に画面で口パーツを選んでね。";
  const name = String(part.name || "");
  if (name.startsWith("region:")) return "ガイドは分けられません。口パーツを選んでね。";
  if (name.startsWith("expression:")) {
    return "表情差分は分けられません。通常の口パーツを選んでね。";
  }
  if (!part.image) return "選んだパーツに画像がありません。";
  if (part.locked) return "🔒固定中です。固定を外してから分けてね。";
  if (Math.abs(part.rotation || 0) > 0.01) {
    return "回転しているパーツはまだ分けられません。回転を0に戻してね。";
  }
  if (part.meshId || (part.deformerIds || []).length) {
    return "メッシュ／デフォーマ付きパーツはまだ分けられません。";
  }
  // 重複防止: 同部位が既にあれば作らない (不足分のみの部分適用は
  // 順序と連動が崩れるため、理由を表示して止める)
  const dup = (state.parts || []).filter(p => p.id !== part.id
    && MOUTH_SPLIT_DEFS.some(d => d.name === String(p.name || "")));
  if (dup.length) {
    return "すでに分かれた口パーツ（"
      + dup.map(p => p.name).join("・")
      + "）があります。重複して作らないため止めました。"
      + "分け直す場合は先にそれらを消してね。";
  }
  return null;
}

// ---------- 適用 ----------
function partCanvas(data, w, part) {
  const { bbox, mask } = part;
  const canvas = document.createElement("canvas");
  canvas.width = bbox.w; canvas.height = bbox.h;
  const ctx = canvas.getContext("2d");
  const od = ctx.createImageData(bbox.w, bbox.h);
  for (let y = 0; y < bbox.h; y++) for (let x = 0; x < bbox.w; x++) {
    const si = (y + bbox.y) * w + x + bbox.x;
    const di = (y * bbox.w + x) * 4;
    od.data[di] = data[si * 4];
    od.data[di + 1] = data[si * 4 + 1];
    od.data[di + 2] = data[si * 4 + 2];
    od.data[di + 3] = Math.min(data[si * 4 + 3], mask[si]);
  }
  ctx.putImageData(od, 0, 0);
  return canvas;
}

function ensureMouthParams(state) {
  if (!Array.isArray(state.parameters)) state.parameters = [];
  for (const def of [
    { id: "ParamMouthOpenY", name: "口の開閉", min: 0, max: 1, def: 0 },
    { id: "ParamMouthForm", name: "口の形（笑い）", min: -1, max: 1, def: 0 }
  ]) {
    if (state.parameters.some(p => p.id === def.id)) continue;
    state.parameters.push({ id: def.id, name: def.name, value: def.def,
      defaultValue: def.def, min: def.min, max: def.max,
      step: 0.01, visible: true, locked: false, createdAt: Date.now() });
  }
}

// 部位別連動を明示的に付ける。基準倍率は元の openScaleY (無ければ1.0)。
// 新規パーツの scaleY は1なので、潰れた状態で分割しても基準は1.0のまま。
function addMouthBindings(state, part, role, baseScaleY, groupH) {
  if (!Array.isArray(state.bindings)) state.bindings = [];
  let nextId = Math.max(0, ...state.bindings.map(
    b => Number(String(b.id).match(/binding_(\d+)/)?.[1] || 0))) + 1;
  const add = (parameterId, property, outputMin, outputMax) => {
    if (state.bindings.some(b => b.targetId === part.id
      && b.parameterId === parameterId && b.property === property)) return;
    const parameter = state.parameters.find(p => p.id === parameterId);
    if (!parameter) return;
    state.bindings.push({ id: `binding_${nextId++}`, parameterId,
      targetType: "part", targetId: part.id, property,
      inputMin: parameter.min, inputMax: parameter.max,
      outputMin, outputMax, enabled: true, createdAt: Date.now() });
  };
  const [lo, hi] = MOUTH_OPEN_SCALE[role];
  add("ParamMouthOpenY", "scaleY", baseScaleY * lo, baseScaleY * hi);
  const formX = { upper: [0.98, 1.06], lower: [0.96, 1.08],
    inner: [0.96, 1.06] }[role];
  add("ParamMouthForm", "scaleX", formX[0], formX[1]);
  if (role === "lower") {
    add("ParamMouthOpenY", "y", part.y, part.y + groupH * 0.22);
  }
}

export function applyMouthSplit(state, source, imageData, split) {
  const chosen = split.parts.filter(p => p.enabled);
  if (!chosen.length) return 0;
  const iw = imageData.width, ih = imageData.height;
  const ratioX = source.width / iw, ratioY = source.height / ih;
  const baseScaleY = Math.abs(Number(source.openScaleY)) || 1;
  // 共通アンカー: 口グループ上端寄り (rig-anchors の mouthGroupAnchor と同じ)
  const anchorAbsX = source.x + source.width / 2;
  const anchorAbsY = source.y + source.height * 0.12;

  recordHistory(state);
  const preHistLen = Array.isArray(state.history) ? state.history.length : 0;
  const srcIndex = state.parts.indexOf(source);
  const created = [];
  for (const def of chosen) { // inner → lower → upper (奥→手前)
    const p = createPart(state, {
      name: def.name,
      image: partCanvas(imageData.data, iw, def),
      x: source.x + def.bbox.x * ratioX,
      y: source.y + def.bbox.y * ratioY,
      width: def.bbox.w * ratioX,
      height: def.bbox.h * ratioY,
      trim: false
    });
    p.category = "口";
    p.autoGenerated = "mouth-split";
    p.mouthSplitRole = def.role;
    p.anchorX = (anchorAbsX - p.x) / p.width;
    p.anchorY = (anchorAbsY - p.y) / p.height;
    p.mouthGroupAnchor = true;
    if (Number.isFinite(source.opacity)) p.opacity = source.opacity;
    created.push(p);
  }
  // 元パーツの直後へ inner→lower→upper の順で差し込む
  for (const p of created) {
    state.parts.splice(state.parts.indexOf(p), 1);
  }
  state.parts.splice(srcIndex + 1, 0, ...created);
  // 元は削除せず非表示で残す
  source.visible = false;
  ensureMouthParams(state);
  for (const p of created) {
    addMouthBindings(state, p, p.mouthSplitRole, baseScaleY, source.height);
  }
  state.selectedPartId = created[created.length - 1].id;
  // createPart が積んだ中間履歴を畳んで Undo 1件にする (stage2と同じ)
  if (Array.isArray(state.history) && state.history.length > preHistLen) {
    state.history.length = preHistLen;
    state.historyIndex = preHistLen - 1;
  }
  recordHistory(state);
  state.refreshPartList?.();
  state.requestRender?.();
  return created.length;
}

// ---------- UI ----------
function busyToast(text) {
  let el = document.getElementById("mouthSplitBusy");
  if (!el) {
    el = document.createElement("div");
    el.id = "mouthSplitBusy";
    el.style.cssText = "position:fixed;left:50%;bottom:96px;"
      + "transform:translateX(-50%);z-index:2147483647;background:#333;"
      + "color:#fff;padding:12px 18px;border-radius:999px;font-size:15px;"
      + "box-shadow:0 4px 16px rgba(0,0,0,.35);pointer-events:none;"
      + "max-width:92vw;text-align:center";
    document.body.appendChild(el);
  }
  el.textContent = text; el.style.display = "block";
  return () => { el.style.display = "none"; };
}
function messageModal(title, body) {
  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.style.zIndex = "2147483646";
  modal.innerHTML = `<div class="feature-modal-card"
      style="max-height:88dvh;overflow:auto">
    <h2></h2><p class="feature-note" style="white-space:pre-wrap"></p>
    <div style="display:flex;gap:8px;padding:8px 0">
      <button type="button" class="feature-close"
        style="flex:1;color:#333;min-height:48px">閉じる</button>
    </div></div>`;
  modal.querySelector("h2").textContent = title;
  modal.querySelector(".feature-note").textContent = body;
  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());
  document.body.appendChild(modal);
}

let running = false;
export function openMouthSplitModal(state, toast) {
  if (running) { toast?.("解析中です。少し待ってね"); return; }
  running = true;
  const done = busyToast("👄 口を解析中…");
  toast?.("口を解析中…");
  setTimeout(() => {
    try {
      const error = mouthSplitTargetError(state);
      if (error) {
        done();
        messageModal("👄 口を上唇・下唇・中に分ける",
          error + "\n\n何も変更していません。");
        return;
      }
      const source = state.parts.find(p => p.id === state.selectedPartId);
      const iw = source.image.naturalWidth || source.image.width;
      const ih = source.image.naturalHeight || source.image.height;
      if (!iw || !ih) {
        done();
        messageModal("👄 口を上唇・下唇・中に分ける",
          "画像の読み込みが終わっていません。少し待ってからもう一度押してね。");
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = iw; canvas.height = ih;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(source.image, 0, 0);
      const imageData = ctx.getImageData(0, 0, iw, ih);
      const split = splitMouthPixels(imageData.data, iw, ih);
      done();
      if (!split.ok) {
        messageModal("👄 口を上唇・下唇・中に分ける",
          split.reason + "\n\n何も変更していません。");
        return;
      }
      showPreview(state, toast, source, canvas, imageData, split);
    } catch (e) {
      done();
      messageModal("👄 口を上唇・下唇・中に分ける",
        "解析でエラーが出ました。元の状態は変わっていません。\n\n理由: "
        + (e?.message || e));
    } finally { running = false; }
  }, 30);
}

function showPreview(state, toast, source, srcCanvas, imageData, split) {
  const iw = imageData.width, ih = imageData.height;
  const modal = document.createElement("div");
  modal.className = "feature-modal";
  modal.style.zIndex = "2147483645";
  modal.innerHTML = `<div class="feature-modal-card"
      style="max-height:88dvh;overflow:auto">
    <h2>👄 口を上唇・下唇・中に分ける</h2>
    <p class="feature-note"></p>
    <div style="text-align:center">
      <canvas class="ms-overlay" style="width:100%;height:auto;
        touch-action:manipulation;border-radius:8px;
        background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/20px 20px">
      </canvas>
      <div style="font-size:13px;padding:4px 0">
        <span style="color:#e11d63">■</span>上唇
        <span style="color:#f59e0b">■</span>下唇
        <span style="color:#2563eb">■</span>口の中
        （画像をタップで自動選択して直せます）
      </div>
    </div>
    <div class="ms-status" aria-live="polite" style="min-height:44px;
      display:flex;align-items:center;justify-content:center;text-align:center;
      font-size:16px;font-weight:bold;color:#333;background:#fff0f6;
      border:1px solid #f3c6d8;border-radius:12px;padding:8px;margin:6px 0">
    </div>
    <div class="ms-roles" style="display:flex;gap:6px;flex-wrap:wrap"></div>
    <div style="display:flex;gap:6px;padding:6px 0">
      <button type="button" class="ms-add" style="flex:1;min-height:44px">＋ 足す</button>
      <button type="button" class="ms-sub" style="flex:1;min-height:44px">－ 引く</button>
    </div>
    <div class="ms-list"></div>
    <label style="display:block;padding:8px 0">境界の上下
      <input type="range" class="ms-shift" min="-12" max="12" value="0"
        style="width:70%;min-height:44px"></label>
    <div style="display:flex;gap:8px;position:sticky;bottom:0;
        background:inherit;padding:8px 0">
      <button type="button" class="feature-close"
        style="flex:1;color:#333;min-height:48px">キャンセル</button>
      <button type="button" class="feature-apply"
        style="flex:1;color:#333;min-height:48px">分ける</button>
    </div></div>`;
  document.body.appendChild(modal);
  const note = modal.querySelector(".feature-note");
  const list = modal.querySelector(".ms-list");
  const overlay = modal.querySelector(".ms-overlay");
  const status = modal.querySelector(".ms-status");
  overlay.width = iw; overlay.height = ih;
  // 小さい口でもタップしやすいよう横幅いっぱいに拡大する。
  // 縦長素材で画面を占めすぎないよう、表示高さ約360px相当で頭打ちにする。
  overlay.style.width = `min(100%, ${Math.max(220,
    Math.round(360 * iw / Math.max(1, ih)))}px)`;
  let tapMarker = null;
  let markerTimer = null;
  const setStatus = text => { status.textContent = text; };
  let current = split;
  let activeRole = current.parts.some(p => p.role === "inner")
    ? "inner" : "upper";
  let tapMode = "add";
  const enabledByRole = {};
  const roleColors = { upper: [225, 29, 99], lower: [245, 158, 11],
    inner: [37, 99, 235] };

  const drawOverlay = () => {
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, iw, ih);
    ctx.drawImage(srcCanvas, 0, 0);
    const od = ctx.createImageData(iw, ih);
    for (const part of current.parts) {
      const [r, g, b] = roleColors[part.role];
      for (let i = 0; i < iw * ih; i++) {
        if (!part.raw?.[i]) continue;
        od.data[i * 4] = r; od.data[i * 4 + 1] = g;
        od.data[i * 4 + 2] = b; od.data[i * 4 + 3] = 150;
      }
    }
    const tmp = document.createElement("canvas");
    tmp.width = iw; tmp.height = ih;
    tmp.getContext("2d").putImageData(od, 0, 0);
    ctx.drawImage(tmp, 0, 0);
    if (tapMarker) {
      const r = Math.max(6, Math.min(iw, ih) * 0.06);
      ctx.save();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(3, r * 0.35);
      ctx.beginPath(); ctx.arc(tapMarker.x, tapMarker.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#e11d63"; ctx.lineWidth = Math.max(2, r * 0.2);
      ctx.beginPath(); ctx.arc(tapMarker.x, tapMarker.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tapMarker.x - r, tapMarker.y);
      ctx.lineTo(tapMarker.x + r, tapMarker.y);
      ctx.moveTo(tapMarker.x, tapMarker.y - r);
      ctx.lineTo(tapMarker.x, tapMarker.y + r);
      ctx.stroke();
      ctx.restore();
    }
  };
  const showTapMarker = (x, y) => {
    tapMarker = { x, y };
    drawOverlay();
    if (markerTimer) clearTimeout(markerTimer);
    markerTimer = setTimeout(() => {
      tapMarker = null;
      if (modal.isConnected) drawOverlay();
    }, 800);
  };
  const renderRoles = () => {
    const box = modal.querySelector(".ms-roles");
    box.innerHTML = "";
    for (const part of current.parts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = part.label;
      btn.style.cssText = "flex:1;min-height:44px;border-radius:10px;"
        + (activeRole === part.role
          ? "background:#f9a8c9;font-weight:bold" : "");
      btn.addEventListener("click", () => {
        activeRole = part.role; renderRoles();
        setStatus(`画像をタップすると自動選択して「${part.label}」に`
          + (tapMode === "add" ? "足します" : "から引きます"));
      });
      box.appendChild(btn);
    }
    for (const [sel, mode] of [[".ms-add", "add"], [".ms-sub", "subtract"]]) {
      const btn = modal.querySelector(sel);
      btn.style.background = tapMode === mode ? "#f9a8c9" : "";
      btn.style.fontWeight = tapMode === mode ? "bold" : "";
    }
  };
  const activeLabel = () =>
    current.parts.find(p => p.role === activeRole)?.label || "パーツ";
  modal.querySelector(".ms-add").addEventListener("click", () => {
    tapMode = "add"; renderRoles();
    setStatus(`画像をタップすると自動選択して「${activeLabel()}」に足します`);
  });
  modal.querySelector(".ms-sub").addEventListener("click", () => {
    tapMode = "subtract"; renderRoles();
    setStatus(`画像をタップすると自動選択して「${activeLabel()}」から引きます`);
  });
  overlay.addEventListener("pointerdown", e => {
    e.preventDefault();
    const point = tapPointToImage(e.clientX, e.clientY,
      overlay.getBoundingClientRect(), iw, ih);
    if (!point) {
      setStatus("タップ位置を読み取れませんでした。もう一度タップしてね");
      return;
    }
    const { x, y } = point;
    const target = current.parts.find(p => p.role === activeRole);
    const label = target?.label || "パーツ";
    const beforeCount = target?.count || 0;
    const selection = mouthTapSelection(imageData.data, iw, ih, x, y);
    let selectionCount = 0;
    for (const v of selection) if (v) selectionCount++;
    if (!selectionCount) {
      setStatus(describeTapEdit({ ok: false, mode: tapMode, label,
        beforeCount, afterCount: beforeCount, selectionCount }));
      showTapMarker(x, y);
      return;
    }
    const result = applyTapEdit(current, activeRole, tapMode,
      selection, current.opaque, iw, ih);
    const afterCount = current.parts
      .find(p => p.role === activeRole)?.count || 0;
    setStatus(describeTapEdit({ ok: result.ok, reason: result.reason,
      mode: tapMode, label, beforeCount, afterCount, selectionCount }));
    if (result.ok) render();
    showTapMarker(x, y);
  });

  const render = () => {
    note.textContent = (current.mode === "closed"
      ? "閉じ口素材なので上唇・下唇の2つに分けます（口の中は作りません）。\n"
      : "上唇・下唇・口の中の3つに分けます。\n")
      + "元の口パーツは非表示にして残します（消えません）。"
      + "キャンセルでは何も変わりません。"
      + "境界スライダーを動かすとタップ修正はリセットされます。";
    if (!current.parts.some(p => p.role === activeRole)) {
      activeRole = current.parts[0].role;
    }
    drawOverlay();
    renderRoles();
    list.innerHTML = "";
    for (const part of current.parts) {
      if (enabledByRole[part.role] !== undefined) {
        part.enabled = enabledByRole[part.role];
      }
      const row = document.createElement("div");
      row.style.cssText = "border:1px solid #f3c6d8;border-radius:12px;"
        + "padding:8px;margin:8px 0";
      const thumb = partCanvas(imageData.data, iw, part).toDataURL();
      row.innerHTML = `<label style="display:flex;gap:8px;align-items:center;
          min-height:44px">
        <input type="checkbox" ${part.enabled ? "checked" : ""}
          style="width:26px;height:26px">
        <img alt="" src="${thumb}" style="width:150px;height:80px;
          object-fit:contain;border-radius:8px;
          background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/20px 20px">
        <span>${part.label}（${part.name}）<br>
        <small>${part.bbox.w}×${part.bbox.h}px・元画素そのまま</small></span>
        </label>`;
      row.querySelector("input[type=checkbox]")
        .addEventListener("change", e => {
          part.enabled = e.target.checked;
          enabledByRole[part.role] = e.target.checked;
        });
      list.appendChild(row);
    }
  };
  render();
  setStatus(`画像をタップすると自動選択して「${activeLabel()}」に足します`);

  modal.querySelector(".ms-shift").addEventListener("input", e => {
    const next = splitMouthPixels(imageData.data, iw, ih,
      { shift: Number(e.target.value) });
    if (next.ok) {
      current = next; render();
      setStatus("境界を動かしました（タップ修正はリセット）。"
        + `画像をタップすると「${activeLabel()}」を直せます`);
    } else {
      setStatus(next.reason || "その境界では分けられませんでした");
    }
  });
  modal.querySelector(".feature-close")
    .addEventListener("click", () => modal.remove());
  modal.querySelector(".feature-apply").addEventListener("click", () => {
    try {
      const n = applyMouthSplit(state, source, imageData, current);
      modal.remove();
      if (n) {
        toast?.(`口を${n}パーツに分けました（↶で戻せます）`);
      } else {
        messageModal("👄 口を上唇・下唇・中に分ける",
          "分けませんでした（選んだパーツがありません）。何も変更していません。");
      }
    } catch (e) {
      messageModal("👄 口を上唇・下唇・中に分ける",
        "分割でエラーが出ました。\n\n理由: " + (e?.message || e));
    }
  });
}
