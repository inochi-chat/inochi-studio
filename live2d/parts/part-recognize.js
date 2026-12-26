// =========================
// 部位を認識 (?v=8000)
// パーツ名 (日本語/英語・expression:*・region:*) と、
// ガイド (region:eye/mouth/hair/ear) や一番大きなパーツに
// 対する位置・大きさ・縦横比から、各パーツのカテゴリを推定する。
// ここでは推定するだけ。名前・位置・大きさは一切変えず、
// カテゴリの反映は applyRecognizedCategories を呼んだときだけ。
// 🔒固定中 (locked) のパーツは一覧には出すが、反映では変えない。
// DOM に触らない純粋寄りの関数なので Node でもテストできる。
// =========================

// パーツ一覧のカテゴリ選択と同じ一覧 (part-list.js がここから読む)
export const PART_CATEGORIES = [
  "未分類", "顔", "前髪", "後ろ髪", "横髪",
  "眉", "白目", "虹彩", "瞳孔", "まつ毛",
  "鼻", "口", "耳", "首", "体",
  "上半身の服", "下半身の服", "手袋",
  "靴", "帽子", "しっぽ", "その他"
];

// 名前キーワード → カテゴリ。上が優先 (具体的なものから)。
// [正規表現, カテゴリ, 点数]。英語は単語境界で拾い、
// "heart" の中の "ear" のような誤判定を避ける。
const NAME_RULES = [
  [/しっぽ|尻尾|\btail\b/, "しっぽ", 3.2],
  [/手袋|ミトン|\bgloves?\b|\bmittens?\b/, "手袋", 3.2],
  [/靴下|タイツ|\bsocks?\b|\btights\b|\bstockings?\b/, "下半身の服", 3],
  [/靴|ブーツ|スニーカー|サンダル|ローファー|\bshoes?\b|\bboots?\b|\bsneakers?\b|\bsandals?\b/, "靴", 3.2],
  [/帽子|ベレー|キャップ|フード|\bhat\b|\bcap\b|\bberet\b|\bhood\b/, "帽子", 3.2],
  [/まつ毛|まつげ|睫毛|\blash(es)?\b|\beyelash(es)?\b/, "まつ毛", 3.4],
  [/虹彩|\biris\b|\birides\b/, "虹彩", 3.4],
  [/瞳孔|\bpupil\b/, "瞳孔", 3.4],
  [/白目|\bsclera\b|eye[-\s_]?white/, "白目", 3.4],
  [/眉|\bbrows?\b|\beyebrows?\b/, "眉", 3.2],
  [/鼻|\bnose\b/, "鼻", 3.2],
  [/口|唇|くちびる|\bmouth\b|\blips?\b/, "口", 3.2],
  [/前髪|\bbangs\b|\bfringe\b|front[-\s_]?hair/, "前髪", 3.4],
  [/後ろ髪|後髪|ロングヘア|back[-\s_]?hair|long[-\s_]?hair/, "後ろ髪", 3.4],
  [/横髪|サイドヘア|もみあげ|side[-\s_]?hair|\bsidelocks?\b/, "横髪", 3.4],
  [/耳|\bears?\b/, "耳", 3.2],
  [/首|\bneck\b/, "首", 3.2],
  [/スカート|ズボン|パンツ|ショートパンツ|\bskirt\b|\bpants\b|\btrousers\b|\bshorts\b/, "下半身の服", 3.2],
  [/シャツ|ブラウス|トップス|セーラー|ジャケット|コート|上着|パーカー|セーター|ワンピース|ドレス|袖|\bshirt\b|\bblouse\b|\bjacket\b|\bcoat\b|\bhoodie\b|\bsweater\b|\bdress\b|\bsleeves?\b/, "上半身の服", 3.2],
  [/頬|ほっぺ|チーク|肌|\bcheeks?\b|\bblush\b|\bskin\b/, "顔", 3],
  [/顔|\bface\b/, "顔", 3],
  [/瞳|\beyes?\b/, "虹彩", 2.2],
  [/目/, "白目", 2.2],
  [/髪|\bhair\b/, null, 0], // 髪は位置で前/後ろ/横を決める (下で処理)
  [/体|胴|素体|全身|\bbody\b|\btorso\b/, "体", 3],
  [/手|腕|脚|足|\bhands?\b|\barms?\b|\blegs?\b|\bfeet\b|\bfoot\b/, "その他", 2.4],
  [/猫|\bcat\b|リボン|\bribbon\b|花飾り|アクセサリー|\baccessor(y|ies)\b|翼|\bwings?\b|角|\bhorns?\b/, "その他", 2.4]
];

// expression:* / region:* の接尾辞 → カテゴリ
function prefixedCategory(name) {
  const region = name.match(/^region:(.+)$/);
  if (region) {
    const s = region[1];
    if (/^eye/.test(s)) return ["白目", "ガイド（目）"];
    if (/^mouth/.test(s)) return ["口", "ガイド（口）"];
    if (/^hair/.test(s)) return ["前髪", "ガイド（髪）"];
    if (/^ear/.test(s)) return ["耳", "ガイド（耳）"];
    return ["その他", "ガイド"];
  }
  const expr = name.match(/^expression:(.+)$/);
  if (expr) {
    const s = expr[1];
    if (/mouth|口/.test(s)) return ["口", "表情差分（口）"];
    if (/brow|眉/.test(s)) return ["眉", "表情差分（眉）"];
    if (/eye|目/.test(s)) return ["白目", "表情差分（目）"];
    if (/blush|cheek|頬/.test(s)) return ["顔", "表情差分（頬）"];
    if (/ear|耳/.test(s)) return ["耳", "表情差分（耳）"];
    // smile / sad など顔全体の差分は位置推定に任せる
    return [null, "表情差分"];
  }
  return [null, null];
}

// パーツの見た目の矩形 (scale/anchor/pivot/rotation 込みの近似)。
// guide-align.js の partLocalToVisual と同じ式。
function visualBox(part) {
  const w = Number(part.width) || 0;
  const h = Number(part.height) || 0;
  const ax = w * (Number.isFinite(part.anchorX) ? part.anchorX : 0.5);
  const ay = h * (Number.isFinite(part.anchorY) ? part.anchorY : 0.5);
  const pvx = w * (Number.isFinite(part.pivotX) ? part.pivotX
    : (Number.isFinite(part.anchorX) ? part.anchorX : 0.5));
  const pvy = h * (Number.isFinite(part.pivotY) ? part.pivotY
    : (Number.isFinite(part.anchorY) ? part.anchorY : 0.5));
  const sx = part.scaleX ?? 1, sy = part.scaleY ?? 1;
  const rad = (part.rotation || 0) * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const toVisual = (lx, ly) => {
    const qx = ax - pvx + (lx - ax) * sx;
    const qy = ay - pvy + (ly - ay) * sy;
    return {
      x: (part.x || 0) + pvx + qx * cos - qy * sin,
      y: (part.y || 0) + pvy + qx * sin + qy * cos
    };
  };
  const corners = [toVisual(0, 0), toVisual(w, 0),
    toVisual(0, h), toVisual(w, h)];
  const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  const bw = Math.max(...xs) - x, bh = Math.max(...ys) - y;
  return { x, y, w: bw, h: bh, cx: x + bw / 2, cy: y + bh / 2 };
}

const partName = p => String(p?.name || "").trim();

// 位置推定の基準: ガイドがあれば顔の位置をそこから取り、
// 無ければ一番大きなパーツ (元イラスト/体) の矩形から概算する。
function referenceFrame(parts, boxes) {
  const guide = suffix => {
    const part = parts.find(p => partName(p) === `region:${suffix}`);
    return part ? boxes.get(part.id) : null;
  };
  const eye0 = guide("eye0"), eye1 = guide("eye1");
  const mouth = guide("mouth"), hair = guide("hair");
  const ear0 = guide("ear0"), ear1 = guide("ear1");
  const base = parts
    .filter(p => !partName(p).startsWith("region:")
      && !partName(p).startsWith("expression:"))
    .map(p => ({ part: p, box: boxes.get(p.id) }))
    .filter(e => e.box && e.box.w > 0 && e.box.h > 0)
    .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0] || null;
  const frame = {
    basePart: base?.part || null,
    base: base?.box || null,
    eye0, eye1, mouth, hair, ear0, ear1,
    fromGuides: Boolean(eye0 && eye1 && mouth),
    faceCx: null, eyeY: null, mouthY: null,
    faceW: null, faceTop: null, faceBottom: null
  };
  if (eye0 && eye1) {
    frame.faceCx = (eye0.cx + eye1.cx) / 2;
    frame.eyeY = (eye0.cy + eye1.cy) / 2;
    frame.faceW = Math.max(Math.abs(eye1.cx - eye0.cx) * 2.1,
      eye0.w * 3);
  }
  if (mouth) {
    frame.mouthY = mouth.cy;
    if (frame.faceCx === null) frame.faceCx = mouth.cx;
  }
  if (frame.eyeY !== null && frame.mouthY !== null
      && frame.mouthY > frame.eyeY) {
    const d = frame.mouthY - frame.eyeY;
    frame.faceTop = frame.eyeY - d * 1.25;
    frame.faceBottom = frame.mouthY + d * 0.55;
  } else if (hair) {
    frame.faceTop = hair.y;
    if (frame.faceCx === null) frame.faceCx = hair.cx;
    if (frame.faceW === null) frame.faceW = hair.w * 0.8;
  }
  if (frame.faceCx === null && frame.base) {
    // ガイド無し: 一番大きなパーツの上部が頭、という概算
    const b = frame.base;
    frame.faceCx = b.cx;
    frame.faceW = b.w * 0.42;
    frame.eyeY = b.y + b.h * 0.16;
    frame.mouthY = b.y + b.h * 0.24;
    frame.faceTop = b.y + b.h * 0.03;
    frame.faceBottom = b.y + b.h * 0.30;
  }
  return frame;
}

// 位置・大きさ・縦横比からの加点。名前が弱いときの主役。
function positionScores(part, box, frame, add) {
  if (!box || box.w <= 0 || box.h <= 0) return;
  const aspect = box.w / box.h;
  const wgt = frame.fromGuides ? 1 : 0.72; // 概算基準では控えめに
  const near = (target, dist) => target
    && Math.hypot(box.cx - target.cx, box.cy - target.cy) <= dist;

  // ガイドに重なっている小さなパーツはその部位
  for (const eye of [frame.eye0, frame.eye1]) {
    if (eye && near(eye, Math.max(eye.w, eye.h) * 0.9)
        && box.w < eye.w * 1.6) {
      if (box.w < eye.w * 0.24 && aspect > 0.6 && aspect < 1.7) {
        add("瞳孔", 1.8 * wgt, "目の中心の小さな丸");
      } else if (box.w < eye.w * 0.62 && aspect > 0.55 && aspect < 1.8) {
        add("虹彩", 1.9 * wgt, "目の中の丸い部分");
      } else if (aspect > 2.1 && box.h < eye.h * 0.7) {
        add("まつ毛", 1.7 * wgt, "目に重なる横長の線");
      } else {
        add("白目", 1.9 * wgt, "目ガイドに重なる");
      }
    }
    // 目の少し上・横長の薄いものは眉
    if (eye && Math.abs(box.cx - eye.cx) < eye.w * 0.9
        && box.cy < eye.cy - eye.h * 0.55
        && box.cy > eye.cy - eye.h * 2.4
        && aspect > 2.2 && box.w < eye.w * 1.7) {
      add("眉", 1.8 * wgt, "目の上の横長の線");
    }
  }
  if (frame.mouth && near(frame.mouth,
      Math.max(frame.mouth.w, frame.mouth.h) * 1.1)
      && box.w < frame.mouth.w * 2.2) {
    add("口", 2.1 * wgt, "口ガイドに重なる");
  }
  for (const ear of [frame.ear0, frame.ear1]) {
    if (ear && near(ear, Math.max(ear.w, ear.h) * 0.9)
        && box.w < ear.w * 2.2 && box.h < ear.h * 2.2) {
      add("耳", 1.9 * wgt, "耳ガイドに重なる");
    }
  }

  const { faceCx, eyeY, mouthY, faceW, faceTop, faceBottom, base }
    = frame;
  if (faceCx === null || !faceW) return;
  const dxFace = Math.abs(box.cx - faceCx);
  const inFaceX = dxFace < faceW * 0.52;

  // 鼻: 顔の中央、目と口の間、小さい
  if (eyeY !== null && mouthY !== null && inFaceX
      && dxFace < faceW * 0.16
      && box.cy > eyeY + (mouthY - eyeY) * 0.25
      && box.cy < mouthY - (mouthY - eyeY) * 0.15
      && box.w < faceW * 0.2 && box.h < (mouthY - eyeY) * 0.8) {
    add("鼻", 1.7 * wgt, "目と口の間の中央");
  }
  // 顔そのもの: 顔範囲をほぼ覆う大きさで中心が顔にある
  if (faceTop !== null && faceBottom !== null && inFaceX
      && box.w > faceW * 0.72 && box.w < faceW * 1.45
      && box.h > (faceBottom - faceTop) * 0.7
      && box.cy > faceTop && box.cy < faceBottom + (faceBottom - faceTop) * 0.3) {
    add("顔", 1.9 * wgt, "顔の範囲を覆う");
  }
  // 髪まわり: 顔の上・横
  if (faceTop !== null && eyeY !== null) {
    const aboveEyes = box.cy < eyeY + (mouthY - eyeY || faceW * 0.3) * 0.2;
    if (aboveEyes && box.w > faceW * 0.55 && inFaceX
        && box.h > (eyeY - faceTop) * 0.5) {
      // 顔よりずっと大きく下まで垂れるものは後ろ髪寄り
      if (box.h > faceW * 1.15 && box.y + box.h > (mouthY || eyeY)) {
        add("後ろ髪", 1.7 * wgt, "大きく垂れる髪");
      } else {
        add("前髪", 1.8 * wgt, "顔の上の髪");
      }
    }
    // 帽子: 髪よりさらに上、顔幅より少し広い程度
    if (box.y + box.h < faceTop + (eyeY - faceTop) * 0.45
        && box.w > faceW * 0.5 && box.w < faceW * 1.7
        && aspect > 1.1) {
      add("帽子", 1.5 * wgt, "頭の上の横長のもの");
    }
  }
  // 横髪・耳: 顔の左右外側で目の高さ付近
  if (eyeY !== null && dxFace > faceW * 0.42
      && dxFace < faceW * 0.95) {
    if (box.h > faceW * 0.55 && aspect < 0.75) {
      add("横髪", 1.7 * wgt, "顔の横に垂れる髪");
    } else if (Math.abs(box.cy - eyeY) < faceW * 0.42
        && box.w < faceW * 0.55 && box.h < faceW * 0.7) {
      add("耳", 1.5 * wgt, "顔の横・目の高さ");
    }
  }
  // 首: 顎のすぐ下、中央、小さい
  if (faceBottom !== null && dxFace < faceW * 0.22
      && box.cy > faceBottom - faceW * 0.08
      && box.cy < faceBottom + faceW * 0.42
      && box.w < faceW * 0.5 && box.h < faceW * 0.55) {
    add("首", 1.6 * wgt, "顎の下の中央");
  }

  if (!base) return;
  const relY = (box.cy - base.y) / Math.max(1, base.h);
  const relX = Math.abs(box.cx - base.cx) / Math.max(1, base.w);
  const isBase = frame.basePart && part.id === frame.basePart.id;
  if (isBase && box.h > base.h * 0.9) {
    // 一番大きなパーツ自体は体/元イラスト寄り (名前が強い場合はそちら)
    add("体", 1.6, "一番大きなパーツ");
  }
  if (!isBase) {
    if (relY > 0.30 && relY < 0.62 && box.w > base.w * 0.34) {
      add("上半身の服", 1.5 * wgt, "体の上半分の大きな部分");
    }
    if (relY >= 0.55 && relY < 0.88 && box.w > base.w * 0.30) {
      add("下半身の服", 1.5 * wgt, "体の下半分の大きな部分");
    }
    if (relY >= 0.86 && box.h < base.h * 0.16
        && box.w < base.w * 0.45) {
      add("靴", 1.6 * wgt, "一番下の小さな部分");
    }
    // 手袋: 体の横・中ほどの高さの小さなもの
    if (relX > 0.34 && relY > 0.34 && relY < 0.72
        && box.w < base.w * 0.24 && box.h < base.h * 0.2) {
      add("手袋", 1.1 * wgt, "体の横・手の高さ");
    }
    // しっぽ: 横に張り出して細長い
    if (relX > 0.42 && relY > 0.4 && relY < 0.9
        && (aspect > 2.4 || aspect < 0.42)
        && box.w < base.w * 0.6) {
      add("しっぽ", 1.1 * wgt, "横に張り出す細長い部分");
    }
  }
}

// 全パーツを推定する。戻り値はパーツ順の配列:
// { id, name, category, currentCategory, confidence,
//   locked, changed, reason }
// category は推定カテゴリ、changed は今と違うかどうか。
export function classifyParts(state) {
  const parts = Array.isArray(state?.parts) ? state.parts : [];
  const boxes = new Map(parts.map(p => [p.id, visualBox(p)]));
  const frame = referenceFrame(parts, boxes);

  return parts.map(part => {
    const name = partName(part);
    // ?v=8100: 元画像・全体画像は部位認識の対象外
    const box0 = boxes.get(part.id);
    const isBasePhoto = frame.basePart
      && part.id === frame.basePart.id
      && box0 && frame.base
      && box0.w >= frame.base.w * 0.9
      && box0.h >= frame.base.h * 0.9
      && (/photo|image|元画像|イラスト|全体/i.test(name)
        || parts.filter(q => {
          const b = boxes.get(q.id);
          return b && b.w * b.h > box0.w * box0.h * 0.25
            && q.id !== part.id
            && !partName(q).startsWith("region:");
        }).length === 0);
    if (isBasePhoto) {
      const currentCategory = PART_CATEGORIES.includes(part.category)
        ? part.category : "未分類";
      return {
        id: part.id, name: name || "(名前なし)",
        category: currentCategory, currentCategory,
        confidence: 0.95, locked: Boolean(part.locked),
        changed: false, reason: "元画像（対象外）"
      };
    }
    const scores = new Map();
    const reasons = new Map();
    const add = (category, points, reason) => {
      if (!category || !(points > 0)) return;
      scores.set(category, (scores.get(category) || 0) + points);
      if (!reasons.has(category)) reasons.set(category, reason);
    };

    const [prefixed, prefixedReason] = prefixedCategory(name);
    if (prefixed) add(prefixed, 3.6, prefixedReason);

    // iris_r / mouth-open のような区切りも単語として拾う
    const lower = name.toLowerCase().replace(/[_\-]+/g, " ");
    let hairNamed = false;
    for (const [pattern, category, points] of NAME_RULES) {
      if (!pattern.test(lower)) continue;
      if (category === null) { hairNamed = true; continue; }
      add(category, points, `名前「${name}」`);
      break; // 名前は一番具体的な1つだけ
    }
    if (hairNamed) {
      // 「髪」だけの名前は位置で前/後ろ/横を決め、決まらなければ前髪
      add("前髪", 1.6, `名前「${name}」`);
      add("後ろ髪", 1.2, `名前「${name}」`);
      add("横髪", 1.0, `名前「${name}」`);
    }

    positionScores(part, boxes.get(part.id), frame, add);

    const ranked = [...scores.entries()]
      .sort((a, b) => b[1] - a[1]);
    let category = "未分類";
    let confidence = 0.1;
    let reason = "手がかりなし";
    if (ranked.length) {
      const [topCategory, topScore] = ranked[0];
      const secondScore = ranked[1]?.[1] || 0;
      category = topCategory;
      confidence = Math.min(0.95,
        0.30 + Math.min(topScore, 4) * 0.14
        - Math.max(0, secondScore - 1.5) * 0.04);
      confidence = Math.max(0.2, confidence);
      reason = reasons.get(topCategory) || "";
    }
    const currentCategory = PART_CATEGORIES.includes(part.category)
      ? part.category : "未分類";
    return {
      id: part.id,
      name: name || "(名前なし)",
      category,
      currentCategory,
      confidence,
      locked: Boolean(part.locked),
      changed: category !== currentCategory,
      reason
    };
  });
}

// 推定結果をカテゴリへ反映する。🔒固定中は変えない。
// 名前・位置・大きさ・表示は触らない。戻り値は変えた件数。
// 履歴の記録は呼び出し側 (part-list) が先に行う。
export function applyRecognizedCategories(state, results) {
  const byId = new Map((state?.parts || []).map(p => [p.id, p]));
  let changed = 0;
  for (const result of results || []) {
    const part = byId.get(result.id);
    if (!part || part.locked) continue;
    if (!PART_CATEGORIES.includes(result.category)) continue;
    if (part.category !== result.category) {
      part.category = result.category;
      changed++;
    }
  }
  return changed;
}
