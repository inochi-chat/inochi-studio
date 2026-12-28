// =========================
// 追加機能ボタン：表情差分／動きプレビュー／
// ワンタップ完成／背景生成／声プレビュー
// ?v=10800: 🌟新機能パネルは廃止。ボタンは✨便利機能
// (#featurePack) のグリッドへ直接入り、小見出し整理で
// 仕上げ／顔・表情／その他へ分類される。
// main.js に2行足すだけ:
//   import { initializeFeaturesAll } from "./ui/features-all.js?v=10800";
//   initializeFeaturesAll(state);
// =========================

import { createPart } from "../parts/part-manager.js?v=10100";
import {
  applyChatRigPreset,
  downloadChatCharacter
} from "../core/chat-link.js?v=11000";
import { generateMesh } from "../mesh/mesh-generator.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";
import {
  buildLightData,
  formatSize,
  LIGHT_PRESETS
} from "./light-export.js?v=10100";
import {
  repairRig, isHeadPart, estimateNeckPivot,
  mouthRole, MOUTH_OPEN_SCALE
} from "../parameters/rig-anchors.js?v=11000";
// 第3段階 案A (?v=8800): 完了モーダルから第2段階抽出プレビューを開く。
// 実行中には抽出せず、自動適用もしない (プレビューで選んだ分だけ生成)。
import { openStage2Modal } from "./stage2-extract.js?v=10200";

export const EXPRESSIONS = [
  { key: "smile", label: "😊 笑顔" },
  { key: "closed-eyes", label: "😌 閉じ目" },
  { key: "sad", label: "🥺 困り顔" },
  { key: "surprise", label: "😮 驚き" },
  { key: "closed-mouth", label: "😐 閉じ口" }
];

export function detectEmotion(text) {
  const t = String(text || "");
  if (/嬉し|うれし|楽しい|ありがとう|大好き|やった|最高|笑/.test(t)) return "smile";
  if (/悲し|つらい|ごめん|困|泣|寂し/.test(t)) return "sad";
  if (/驚|びっくり|えっ|まさか|すごい/.test(t)) return "surprise";
  return "normal";
}

function toast(message) {
  let el = document.getElementById("featuresAllToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "featuresAllToast";
    el.className = "features-all-toast";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 3200);
}

function basePart(state) {
  return [...(state.parts || [])]
    .filter(p => p.image && !String(p.name).startsWith("region:")
      && !String(p.name).startsWith("expression:"))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;
}

function guideRect(state, name) {
  const part = (state.parts || []).find(p => p.name === name);
  return part ? { x: part.x, y: part.y, w: part.width, h: part.height } : null;
}

// 目・口の位置：実際の目・口パーツ → ガイド → 顔の目安 の順
const EYE_RE = /eye|目|瞳|虹彩|白目|まつ毛|eyelash|iris/i;
const MOUTH_RE = /mouth|口/i;
const NOT_FACE_RE = /眉|brow|expression:|region:/i;

function partRect(part) {
  return { x: part.x, y: part.y, w: part.width, h: part.height, part };
}

function faceRegions(state) {
  const base = basePart(state);
  if (!base) return null;
  const parts = (state.parts || []).filter(part =>
    part.image && part.visible !== false
    && !NOT_FACE_RE.test(String(part.name || "")));
  const eyeParts = parts.filter(part =>
    EYE_RE.test(String(part.name || ""))
    || ["目", "虹彩", "まつ毛", "白目"].includes(part.category));
  // 虹彩だけのパーツは小さいので、まつ毛・目を優先し左右で2つに絞る
  const ranked = [...eyeParts].sort((a, b) =>
    (b.width * b.height) - (a.width * a.height));
  const picked = [];
  for (const part of ranked) {
    const cx = part.x + part.width / 2;
    if (picked.some(q => Math.abs(q.x + q.width / 2 - cx)
        < Math.max(part.width, q.width) * 0.6)) continue;
    picked.push(part);
    if (picked.length >= 2) break;
  }
  const eyes = picked.sort((a, b) => a.x - b.x).map(partRect);
  const mouthPart = parts
    .filter(part => MOUTH_RE.test(String(part.name || ""))
      || part.category === "口")
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const guideEyes = [guideRect(state, "region:eye0"),
    guideRect(state, "region:eye1")].filter(Boolean);
  const guideMouth = guideRect(state, "region:mouth");
  const w = base.width, h = base.height;
  return {
    base,
    eyes: eyes.length ? eyes : (guideEyes.length ? guideEyes : [
      { x: base.x + w * 0.34, y: base.y + h * 0.20, w: w * 0.12, h: h * 0.045 },
      { x: base.x + w * 0.54, y: base.y + h * 0.20, w: w * 0.12, h: h * 0.045 }
    ]),
    mouth: mouthPart ? partRect(mouthPart) : (guideMouth || {
      x: base.x + w * 0.45, y: base.y + h * 0.30, w: w * 0.10, h: h * 0.04
    }),
    fromParts: Boolean(eyes.length || mouthPart)
  };
}

// 肌色をイラストから拾う（失敗したら既定色）
function sampleSkin(state, regions) {
  try {
    const img = regions.base.image;
    const canvas = document.createElement("canvas");
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 64, 64);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [R, G, B, A] = [data[i], data[i+1], data[i+2], data[i+3]];
      // 肌っぽい明るい暖色だけ集める
      if (A > 200 && R > 200 && G > 150 && B > 120
          && R >= G && G >= B && R - B < 90) {
        r += R; g += G; b += B; n++;
      }
    }
    if (n > 20) {
      return `rgb(${Math.round(r/n)},${Math.round(g/n)},${Math.round(b/n)})`;
    }
  } catch (error) { /* 拾えなければ既定色 */ }
  return "#f7e3dc";
}

let SKIN = "#f7e3dc";

// ===== 顔パーツの画像を読み取る（色・形） =====
function rgbStr(c, a=1){return `rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;}
function hexStr(c){return "#"+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,"0")).join("");}
function lighten(c,t){return c.map(v=>v+(255-v)*t);}
function darken(c,t){return c.map(v=>v*(1-t));}

// ピクセル配列から色と形を測る（テスト可能な純関数）
export function analyzePixels(data, w, h) {
  let n=0, minX=w,maxX=-1,minY=h,maxY=-1;
  const dark=[0,0,0], darkN={v:0}, color=[0,0,0], colorN={v:0};
  const lip=[0,0,0], lipN={v:0}, skin=[0,0,0], skinN={v:0};
  let leftDarkY=0,leftDarkN=0,rightDarkY=0,rightDarkN=0, darkRows=new Set();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4, R=data[i],G=data[i+1],B=data[i+2],A=data[i+3];
    if(A<80) continue;
    n++; if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y;
    const lum=0.299*R+0.587*G+0.114*B, sat=Math.max(R,G,B)-Math.min(R,G,B);
    const isSkin=R>200&&G>150&&B>120&&R>=G&&G>=B&&R-B<90;
    if(isSkin){skin[0]+=R;skin[1]+=G;skin[2]+=B;skinN.v++;}
    if(lum<95){dark[0]+=R;dark[1]+=G;dark[2]+=B;darkN.v++;darkRows.add(y);
      if(x<w/2){leftDarkY+=y;leftDarkN++;}else{rightDarkY+=y;rightDarkN++;}}
    // 虹彩らしい彩度の高い色（肌・白・黒を除く）
    if(sat>45&&lum>35&&lum<225&&!isSkin){color[0]+=R;color[1]+=G;color[2]+=B;colorN.v++;}
    // 唇らしい赤み
    if(R>G+18&&R>B+8&&R>110&&lum<230){lip[0]+=R;lip[1]+=G;lip[2]+=B;lipN.v++;}
  }
  const avg=(c,cnt,fb)=>cnt.v>=8?c.map(v=>v/cnt.v):fb;
  const bw=Math.max(1,maxX-minX+1), bh=Math.max(1,maxY-minY+1);
  const tilt=(leftDarkN>5&&rightDarkN>5)
    ? Math.atan2((rightDarkY/rightDarkN)-(leftDarkY/leftDarkN), w/2) : 0;
  return {
    count:n, bbox:{x:minX,y:minY,w:bw,h:bh}, aspect:bh/bw,
    dark:avg(dark,darkN,null), darkFrac:n?darkN.v/n:0,
    lashRows:darkRows.size, tilt,
    color:avg(color,colorN,null), colorFrac:n?colorN.v/n:0,
    lip:avg(lip,lipN,null), skin:avg(skin,skinN,null)
  };
}

function partPixels(part){
  try{
    const img=part.image; if(!img) return null;
    const scale=Math.min(1,128/Math.max(img.width||1,img.height||1));
    const w=Math.max(8,Math.round((img.width||part.width)*scale));
    const h=Math.max(8,Math.round((img.height||part.height)*scale));
    const c=document.createElement("canvas"); c.width=w; c.height=h;
    const ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(img,0,0,w,h);
    return analyzePixels(ctx.getImageData(0,0,w,h).data,w,h);
  }catch(e){return null;}
}

// 目/口の周辺パーツ（まつ毛・虹彩・白目など重なるもの全部）から様式を決める
export function analyzeFaceStyle(state, regions){
  const parts=(state.parts||[]).filter(p=>p.image&&p.visible!==false
    &&!/expression:|region:/i.test(String(p.name||"")));
  const near=(rect,re,cats)=>parts.filter(p=>{
    const cx=p.x+p.width/2, cy=p.y+p.height/2;
    return (re.test(String(p.name||""))||cats.includes(p.category))
      && Math.abs(cx-(rect.x+rect.w/2))<Math.max(rect.w,p.width)
      && Math.abs(cy-(rect.y+rect.h/2))<Math.max(rect.h,p.height)*1.5;
  });
  const eyeStyle=rect=>{
    const list=rect.part?[rect.part,...near(rect,EYE_RE,["目","虹彩","まつ毛","白目"])]
      .filter((p,i,a)=>a.indexOf(p)===i):near(rect,EYE_RE,["目","虹彩","まつ毛","白目"]);
    let iris=null,lash=null,lashFrac=0,tilt=0,aspect=0.45,skin=null;
    for(const part of list){
      const a=partPixels(part); if(!a||!a.count) continue;
      const isIris=/虹彩|iris|瞳/i.test(String(part.name||""))||part.category==="虹彩";
      if(a.color&&(!iris||isIris)) iris=a.color;
      if(a.dark&&a.darkFrac>lashFrac){lash=a.dark;lashFrac=a.darkFrac;
        tilt=a.tilt;aspect=a.aspect;}
      if(a.skin) skin=a.skin;
    }
    return {iris:iris||[120,80,60], lash:lash||[70,40,45],
      lashWidth:Math.max(0.6,Math.min(1.8,0.7+lashFrac*2.2)),
      tilt:Math.max(-0.18,Math.min(0.18,tilt)), aspect, skin,
      detected:Boolean(iris||lash)};
  };
  const mRect=regions.mouth;
  const mList=mRect.part?[mRect.part,...near(mRect,MOUTH_RE,["口"])]
    .filter((p,i,a)=>a.indexOf(p)===i):near(mRect,MOUTH_RE,["口"]);
  let lip=null,skin=null;
  for(const part of mList){const a=partPixels(part); if(!a)continue;
    if(a.lip)lip=a.lip; if(a.skin)skin=a.skin;}
  // 唇色が濃すぎたら薄める（怖くならない・既定の薄ピンク寄り）
  let lipC=lip||[214,130,145];
  const lum=0.299*lipC[0]+0.587*lipC[1]+0.114*lipC[2];
  if(lum<120) lipC=lighten(lipC,0.35);
  return {eyes:regions.eyes.map(eyeStyle),
    mouth:{lip:lipC, inner:lighten(lipC,0.12), tongue:lighten(lipC,0.45),
      detected:Boolean(lip)}, skin};
}
let FACE_STYLE=null;


function patchCanvas(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(w));
  canvas.height = Math.max(8, Math.round(h));
  draw(canvas.getContext("2d"), canvas.width, canvas.height);
  return canvas;
}

function skinPatch(ctx, w, h, rx = 0.34, ry = 0.30) {
  // パッチを画像端で切らない。楕円の縁で透明へ落とし矩形帯にしない。
  ctx.save();
  ctx.translate(w/2, h/2);
  ctx.scale(1, (h*ry) / (w*rx));
  const grad = ctx.createRadialGradient(0, 0, w*rx*0.35, 0, 0, w*rx);
  grad.addColorStop(0, SKIN);
  grad.addColorStop(0.55, SKIN);
  grad.addColorStop(1, "rgba(247,227,220,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, w*rx, 0, Math.PI*2);
  ctx.fill();
  ctx.restore();
}

function eyeLine(ctx, w, h, curve, style) {
  skinPatch(ctx, w, h, 0.36, 0.26);
  if (style?.tilt) { ctx.translate(w/2,h/2); ctx.rotate(style.tilt); ctx.translate(-w/2,-h/2); }
  ctx.strokeStyle = style ? rgbStr(style.lash,.92) : "rgba(70,40,45,.9)";
  ctx.lineWidth = Math.max(2.5, h * 0.09 * (style?.lashWidth || 1));
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.5);
  ctx.quadraticCurveTo(w/2, h * (0.5 + curve), w * 0.88, h * 0.5);
  ctx.stroke();
}

function mouthLine(ctx, w, h, curve, style) {
  skinPatch(ctx, w, h);
  ctx.strokeStyle = style ? rgbStr(style.lip,.95) : "rgba(214,130,145,.95)";
  ctx.lineWidth = Math.max(2.5, h * 0.10);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.5);
  ctx.quadraticCurveTo(w/2, h * (0.5 + curve), w * 0.82, h * 0.5);
  ctx.stroke();
}

function closedEye(ctx, w, h, curve, style) {
  eyeLine(ctx, w, h, curve, style);
  // まつ毛の小さい線（読み取った太さに合わせる）
  ctx.strokeStyle = style ? rgbStr(style.lash,.88) : "rgba(70,40,45,.85)";
  ctx.lineWidth = Math.max(2, h * 0.06 * (style?.lashWidth || 1));
  ctx.lineCap = "round";
  for (const t of [0.25, 0.5, 0.75]) {
    const x = w * (0.12 + 0.76 * t);
    const y = h * (0.5 + curve * 2 * t * (1 - t) * 2 - curve * 0.0)
      + h * curve * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - w * 0.02, y + h * 0.10 * (style?.lashWidth || 1));
    ctx.stroke();
  }
}

function halfEye(ctx, w, h, style) {
  skinPatch(ctx, w, h, 0.36, 0.26);
  if (style?.tilt) { ctx.translate(w/2,h/2); ctx.rotate(style.tilt); ctx.translate(-w/2,-h/2); }
  // 読み取った虹彩色の下半分を見せる
  if (style) {
    ctx.fillStyle = rgbStr(style.iris,.95);
    ctx.beginPath();
    ctx.ellipse(w/2, h*0.60, w*0.16, h*0.20, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.9)";
    ctx.beginPath(); ctx.arc(w*0.46, h*0.58, Math.max(1.5,h*0.035),0,Math.PI*2); ctx.fill();
  }
  ctx.strokeStyle = style ? rgbStr(style.lash,.92) : "rgba(70,40,45,.9)";
  ctx.lineWidth = Math.max(2.5, h * 0.09 * (style?.lashWidth || 1));
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.52);
  ctx.quadraticCurveTo(w / 2, h * 0.66, w * 0.88, h * 0.52);
  ctx.stroke();
}

function openMouth(ctx, w, h, openness = 1, style) {
  skinPatch(ctx, w, h);
  const mw = w * 0.30, mh = h * 0.34 * openness;
  // 口の中（読み取った唇色を薄めた色、怖くならない）
  ctx.fillStyle = style ? rgbStr(style.inner,.95) : "rgba(216,130,145,.95)";
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, mw, mh, 0, 0, Math.PI * 2);
  ctx.fill();
  // 舌の明るい部分
  ctx.fillStyle = style ? rgbStr(style.tongue,.95) : "rgba(244,170,180,.95)";
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2 + mh * 0.45, mw * 0.62, mh * 0.42,
    0, 0, Math.PI * 2);
  ctx.fill();
  // 上唇の線
  ctx.strokeStyle = style ? rgbStr(darken(style.lip,0.12),.92) : "rgba(196,112,122,.9)";
  ctx.lineWidth = Math.max(2, h * 0.06);
  ctx.beginPath();
  ctx.moveTo(w / 2 - mw, h / 2 - mh * 0.35);
  ctx.quadraticCurveTo(w / 2, h / 2 - mh * 1.05,
    w / 2 + mw, h / 2 - mh * 0.35);
  ctx.stroke();
}

async function canvasImage(canvas) {
  const img = new Image();
  img.src = canvas.toDataURL("image/png");
  await img.decode();
  return img;
}

// 1. 目・口の表情差分を自動生成（expression:* パーツ、チャット互換名）
const AUTO_EXPRESSION_RE =
  /^expression:(smile|closed-eyes|half-eyes|sad|surprise|closed-mouth|open-mouth)/;

export async function generateExpressions(state, options = {}) {
  const regions = faceRegions(state);
  if (!regions) { toast("先に画像を読み込んでね"); return 0; }
  SKIN = sampleSkin(state, regions);
  FACE_STYLE = analyzeFaceStyle(state, regions);
  if (FACE_STYLE.skin) SKIN = rgbStr(FACE_STYLE.skin);
  // 消すのは「自動生成の印があり、かつ🔒でない」差分だけ。
  // 🔒付きと手作り（印なしで名前だけ一致）は消さず、同じ種類も
  // 作り直さない（重複を作らない）。
  const isProtectedDiff = part =>
    (part.autoExpression
      || AUTO_EXPRESSION_RE.test(String(part.name || "")))
    && (part.locked || !part.autoExpression);
  const protectedDiffs = (state.parts || []).filter(isProtectedDiff);
  const protectedNames = protectedDiffs.map(
    part => String(part.name || ""));
  const hasProtectedKind = name => {
    const kind = name.match(AUTO_EXPRESSION_RE)?.[1];
    if (!kind) return protectedNames.includes(name);
    const eyeSuffix = name.match(/-eye(\d+)$/)?.[1];
    return protectedNames.some(protectedName => {
      if (protectedName === name) return true;
      if (protectedName.match(AUTO_EXPRESSION_RE)?.[1] !== kind) {
        return false;
      }
      // 目の差分は左右（eye0/eye1）まで一致したときだけ残す。
      // smile のように目と口で種類名が同じものは混ぜない。
      const protectedEye = protectedName.match(/-eye(\d+)$/)?.[1];
      if (eyeSuffix === undefined) return protectedEye === undefined;
      if (protectedEye !== undefined) {
        return protectedEye === eyeSuffix;
      }
      // 左右指定なしの手作り目差分（…-eye）は両側分として扱う
      return /-eye$/.test(protectedName);
    });
  };
  state.parts = state.parts.filter(part =>
    !(part.autoExpression && !part.locked));
  const made = [];
  let kept = 0;
  const add = async (name, rect, draw, label) => {
    if (hasProtectedKind(name)) { kept++; return; }
    // 元パーツより少し大きく、高解像度で描いて配置は元の大きさに合わせる
    const dispW = Math.max(24, rect.w * 1.35);
    const dispH = Math.max(16, rect.h * 2.0);
    const scale = Math.max(1, 160 / dispW);
    const canvas = patchCanvas(dispW * scale, dispH * scale, draw);
    const image = await canvasImage(canvas);
    const part = createPart(state, {
      name, image,
      x: rect.x + rect.w / 2 - dispW / 2,
      y: rect.y + rect.h / 2 - dispH / 2,
      width: dispW, height: dispH
    });
    part.visible = false; // チャット側で必要なときだけ出す
    part.autoExpression = true;
    part.category = name.includes("mouth") ? "口" : "目";
    made.push({ part, label, url: canvas.toDataURL("image/png") });
  };
  for (const [i, eye] of regions.eyes.entries()) {
    const side = regions.eyes.length > 1 ? (i === 0 ? "左" : "右") : "";
    await add(`expression:closed-eyes-eye${i}`, eye,
      (c, w, h) => closedEye(c, w, h, 0.42, FACE_STYLE.eyes[i]), `${side}目・閉じ目`);
    await add(`expression:half-eyes-eye${i}`, eye,
      (c, w, h) => halfEye(c, w, h, FACE_STYLE.eyes[i]), `${side}目・半目`);
    await add(`expression:smile-eye${i}`, eye,
      (c, w, h) => closedEye(c, w, h, -0.30, FACE_STYLE.eyes[i]), `${side}目・笑い目`);
    await add(`expression:sad-eye${i}`, eye,
      (c, w, h) => closedEye(c, w, h, 0.5, FACE_STYLE.eyes[i]), `${side}目・困り目`);
  }
  const m = regions.mouth;
  await add("expression:closed-mouth-mouth", m,
    (c, w, h) => mouthLine(c, w, h, 0, FACE_STYLE.mouth), "口・閉じ口");
  await add("expression:smile-mouth", m,
    (c, w, h) => mouthLine(c, w, h, 0.36, FACE_STYLE.mouth), "口・笑い口");
  await add("expression:open-mouth-mouth", m,
    (c, w, h) => openMouth(c, w, h, 1, FACE_STYLE.mouth), "口・開き口");
  await add("expression:sad-mouth", m,
    (c, w, h) => mouthLine(c, w, h, -0.30, FACE_STYLE.mouth), "口・困り口");
  await add("expression:surprise-mouth", m,
    (c, w, h) => openMouth(c, w, h, 0.7, FACE_STYLE.mouth), "口・驚き口");
  state.refreshPartList?.();
  state.requestRender?.();
  options.onResult?.({ made: made.length, kept });
  if (options.preview !== false) {
    toast(`目・口の表情差分を${made.length}個作りました`
      + (kept ? `（🔒・手作りの${kept}個はそのまま残しました）` : "")
      + (regions.fromParts ? "（目・口パーツの位置に合わせました）" : ""));
    if (made.length) openExpressionPreview(state, made, FACE_STYLE);
  }
  return made.length;
}

// 作った差分のプレビュー（タップでキャンバス表示を切り替え）
function openExpressionPreview(state, made, style) {
  document.querySelector(".expression-preview-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "features-all-modal expression-preview-modal";
  modal.innerHTML = `
    <div class="features-all-sheet">
      <h3>👁👄 作った目・口（${made.length}個）</h3>
      <p class="features-all-note">タップするとキャンバスに出して確認できます。
      もう一度タップで隠れます。普段は隠れたままでOK（チャットで自動で出ます）</p>
      ${style ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0;font-size:12px">
        ${[["虹彩",style.eyes[0]?.iris],["まつ毛",style.eyes[0]?.lash],
           ["唇",style.mouth?.lip]].filter(x=>x[1]).map(([label,c])=>
          `<span><span style="display:inline-block;width:16px;height:16px;border-radius:4px;vertical-align:-3px;border:1px solid #ccc;background:${hexStr(c)}"></span> ${label} ${hexStr(c)}</span>`).join("")}
        <span>${style.eyes[0]?.detected||style.mouth?.detected?"顔パーツから読み取りました":"読み取れなかったので既定色です"}</span></div>` : ""}
      <div class="expression-preview-grid"
        style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px"></div>
      <div class="features-all-row">
        <button type="button" data-act="hide-all">全部隠す</button>
        <button type="button" data-act="close">閉じる</button>
      </div>
    </div>`;
  const grid = modal.querySelector(".expression-preview-grid");
  for (const item of made) {
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = "min-height:64px;border-radius:12px;padding:6px";
    button.innerHTML =
      `<img alt="" src="${item.url}" style="max-width:100%;max-height:40px">`
      + `<div style="font-size:12px">${item.label}</div>`;
    button.addEventListener("click", () => {
      item.part.visible = !item.part.visible;
      button.style.outline = item.part.visible
        ? "3px solid #f48fb1" : "";
      state.requestRender?.();
    });
    grid.appendChild(button);
  }
  modal.addEventListener("click", event => {
    const act = event.target.dataset?.act;
    if (act === "hide-all") {
      for (const item of made) item.part.visible = false;
      grid.querySelectorAll("button").forEach(b => b.style.outline = "");
      state.requestRender?.();
    }
    if (act === "close") modal.remove();
  });
  document.body.appendChild(modal);
}

// 4. 背景生成（canvas描画、外部サービス不要）
export const BACKGROUNDS = [
  { key: "white", label: "🤍 白い風景" },
  { key: "flower", label: "🌸 花畑" },
  { key: "star", label: "⭐ 星空" },
  { key: "sunset", label: "🌇 夕焼け" }
];

export function drawBackground(ctx, w, h, kind) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (kind === "star") {
    sky.addColorStop(0, "#141038"); sky.addColorStop(1, "#3a2a6e");
  } else if (kind === "sunset") {
    sky.addColorStop(0, "#ffd9a0"); sky.addColorStop(0.6, "#ffb3c8");
    sky.addColorStop(1, "#c8a2ff");
  } else {
    sky.addColorStop(0, "#ffffff"); sky.addColorStop(0.5, "#fff5f8");
    sky.addColorStop(1, kind === "flower" ? "#ffe3ef" : "#eef9ff");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // 丘
  ctx.fillStyle = kind === "star"
    ? "rgba(40,30,90,.8)" : "rgba(190,225,215,.45)";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  for (let x = 0; x <= w; x += w / 24) {
    ctx.lineTo(x, h * 0.86 - Math.sin(x / w * Math.PI * 2 + 0.6) * h * 0.025);
  }
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
  // 雲 or 星
  if (kind === "star") {
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.65})`;
      ctx.beginPath();
      ctx.arc(Math.random()*w, Math.random()*h*0.8,
        Math.random()*2 + 0.6, 0, Math.PI*2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "rgba(255,255,255,.8)";
    for (let i = 0; i < 6; i++) {
      const cx = Math.random()*w, cy = h*(0.06 + i*0.09), cw = w*0.42;
      for (const [dx,dy,r] of [[0,0,.32],[.28,-.08,.4],[.58,0,.34]]) {
        ctx.beginPath();
        ctx.ellipse(cx+dx*cw, cy+dy*cw, r*cw, r*cw*0.55, 0, 0, Math.PI*2);
        ctx.fill();
      }
    }
  }
  // 花びら
  const petals = kind === "flower" ? 90 : 30;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.translate(Math.random()*w, Math.random()*h);
    ctx.rotate(Math.random()*Math.PI);
    ctx.fillStyle = kind === "star"
      ? "rgba(255,190,220,.5)" : "rgba(255,170,200,.75)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 7+Math.random()*8, 4+Math.random()*5, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
}

function downloadCanvas(canvas, filename) {
  canvas.toBlob(blob => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, "image/png");
}

function openBackgroundModal() {
  const modal = document.createElement("div");
  modal.className = "features-all-modal";
  modal.innerHTML = `
    <div class="features-all-sheet">
      <h3>🖼 背景を作る</h3>
      <canvas class="features-all-bg-preview" width="390" height="650"></canvas>
      <div class="features-all-row">
        ${BACKGROUNDS.map(b =>
          `<button type="button" data-bg="${b.key}">${b.label}</button>`).join("")}
      </div>
      <div class="features-all-row">
        <button type="button" data-act="save">💾 画像を保存</button>
        <button type="button" data-act="close">閉じる</button>
      </div>
      <p class="features-all-note">保存した画像はチャットの「背景読込」で使えます</p>
    </div>`;
  document.body.appendChild(modal);
  const preview = modal.querySelector("canvas");
  let kind = "white";
  const render = () =>
    drawBackground(preview.getContext("2d"), 390, 650, kind);
  render();
  modal.addEventListener("click", event => {
    const bg = event.target.dataset?.bg;
    const act = event.target.dataset?.act;
    if (bg) { kind = bg; render(); }
    if (act === "close") modal.remove();
    if (act === "save") {
      const out = document.createElement("canvas");
      out.width = 780; out.height = 1300;
      drawBackground(out.getContext("2d"), 780, 1300, kind);
      downloadCanvas(out, `inochi-background-${kind}.png`);
      toast("背景画像を保存しました");
    }
  });
}

// 2+5. 動き確認（全身）＋声プレビュー
// 全パーツを重ねて描き、頭から足先まで収まる倍率で表示する。
// ピンチ／ドラッグ／ボタンで拡大でき、「全身」でいつでも戻れる。

const PREVIEW_EYE_RE = /eye|目|瞳|虹彩|白目|まつ毛|eyelash|iris/i;
const PREVIEW_IRIS_RE = /iris|瞳|虹彩|pupil/i;
const PREVIEW_MOUTH_RE = /mouth|口/i;
const PREVIEW_HAIR_RE = /hair|髪/i;
const PREVIEW_EAR_RE = /ear|耳/i;
const PREVIEW_TAIL_RE = /tail|しっぽ|尻尾/i;

export function previewVisibleParts(state) {
  return (state.parts || []).filter(part =>
    part.image && part.visible !== false
    && Number(part.width) > 0 && Number(part.height) > 0
    && !String(part.name || "").startsWith("region:"));
}

// 回転・反転込みでパーツ全体の範囲を求める
export function previewPartsBounds(parts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const part of parts || []) {
    const w = Math.abs(part.width * (part.scaleX ?? 1));
    const h = Math.abs(part.height * (part.scaleY ?? 1));
    const cx = part.x + part.width / 2;
    const cy = part.y + part.height / 2;
    const rad = (part.rotation || 0) * Math.PI / 180;
    const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const halfW = (w * cos + h * sin) / 2;
    const halfH = (w * sin + h * cos) / 2;
    minX = Math.min(minX, cx - halfW);
    maxX = Math.max(maxX, cx + halfW);
    minY = Math.min(minY, cy - halfH);
    maxY = Math.max(maxY, cy + halfH);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// 全身が余白付きで収まる倍率と、中央に置くためのずらし量
export function computePreviewFit(bounds, viewW, viewH, padding = 14) {
  if (!bounds || bounds.w <= 0 || bounds.h <= 0
      || viewW <= 0 || viewH <= 0) return null;
  const scale = Math.min(
    Math.max(10, viewW - padding * 2) / bounds.w,
    Math.max(10, viewH - padding * 2) / bounds.h);
  return {
    scale,
    offsetX: viewW / 2 - (bounds.x + bounds.w / 2) * scale,
    offsetY: viewH / 2 - (bounds.y + bounds.h / 2) * scale
  };
}

function previewPartKind(part) {
  const name = String(part.name || "");
  const cat = String(part.category || "");
  if (name.startsWith("expression:")) return "expression";
  if (/眉|brow/i.test(name) || cat === "眉") return "brow";
  if (cat === "顔" || cat === "鼻" || cat === "帽子" || cat === "花飾り"
      || /(^|[\s:_-])(face|nose|headwear)($|[\s:_-])/i.test(name)) return "head";
  if (PREVIEW_IRIS_RE.test(name) || cat === "虹彩") return "iris";
  if (PREVIEW_EYE_RE.test(name)
      || ["目", "まつ毛", "白目"].includes(cat)) return "eye";
  if (PREVIEW_MOUTH_RE.test(name) || cat === "口") return "mouth";
  if (PREVIEW_TAIL_RE.test(name)) return "tail";
  if (PREVIEW_EAR_RE.test(name) || cat === "耳") return "ear";
  if (PREVIEW_HAIR_RE.test(name) || cat === "髪") return "hair";
  return "body";
}

export function openMotionPreview(state) {
  // 動き確認では範囲ガイドを出さない（画面側の状態のみ変更）
  if (state.showRegionGuides) {
    state.showRegionGuides = false;
    state.requestRender?.();
  }
  const parts = previewVisibleParts(state);
  // 表情差分は普段隠れているので、範囲は通常パーツで決める
  const bodyParts = parts.filter(p => previewPartKind(p) !== "expression");
  const bounds = previewPartsBounds(bodyParts.length ? bodyParts : parts);
  if (!bounds) { toast("先に画像を読み込んでね"); return null; }
  const regions = faceRegions(state);
  const openMouthPart = (state.parts || []).find(part =>
    part.image && /^expression:open-mouth/.test(String(part.name || "")));
  const hasEyeParts = bodyParts.some(p =>
    ["eye", "iris"].includes(previewPartKind(p)));
  const hasMouthPart = bodyParts.some(p => previewPartKind(p) === "mouth");
  const neckPivot = estimateNeckPivot(state);

  document.querySelector(".motion-preview-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "features-all-modal motion-preview-modal";
  modal.innerHTML = `
    <div class="motion-preview-sheet" style="width:min(640px,100%);
      height:100dvh;max-height:100dvh;display:flex;flex-direction:column;
      padding:10px 12px calc(10px + env(safe-area-inset-bottom));
      border-radius:20px 20px 0 0;background:#fff7fa;color:#5b3a44;
      box-sizing:border-box">
      <div style="display:flex;align-items:center;gap:8px">
        <h3 style="margin:4px 0;font-size:17px;flex:1">▶️ 動き確認（全身）</h3>
        <span class="motion-preview-info" style="font-size:12px;opacity:.75"></span>
        <button type="button" data-act="close"
          style="min-height:44px;min-width:56px;border-radius:12px;
          border:1px solid #f3c3d4;background:#fff">閉じる</button>
      </div>
      <div class="motion-preview-stage" style="position:relative;flex:1;
        min-height:0;border-radius:14px;overflow:hidden;background:#fff">
        <canvas class="motion-preview-canvas"
          style="display:block;width:100%;height:100%;touch-action:none"></canvas>
      </div>
      <div class="features-all-row" style="margin-top:8px">
        <button type="button" data-act="fit">🧍 全身</button>
        <button type="button" data-act="face">😊 顔アップ</button>
        <button type="button" data-act="zoom-out">－</button>
        <button type="button" data-act="zoom-in">＋</button>
        <button type="button" data-act="bg">🎨 背景</button>
      </div>
      <div class="features-all-row" style="margin-top:6px">
        <button type="button" data-act="play">⏸ 止める</button>
        <button type="button" data-act="speak">🗣 話す動き</button>
        <button type="button" data-act="voice">🔊 声で再生</button>
      </div>
      <div class="features-all-row motion-preview-toggles"
        style="margin-top:6px"></div>
      <div class="features-all-row" style="margin-top:6px">
        <input class="features-all-voice-text" type="text"
          value="こんにちは！今日も会えてうれしいな" aria-label="声プレビューの文"
          style="background:#fff;color:#5b3a44;border:1px solid #f3c3d4">
      </div>
      <p class="features-all-note" style="color:#8a6470;opacity:1">
        ピンチで拡大、ドラッグで移動できます。「全身」で頭から足先まで戻ります。
        声は端末の読み上げ機能を使います。</p>
    </div>`;
  document.body.appendChild(modal);
  const stage = modal.querySelector(".motion-preview-stage");
  const canvas = modal.querySelector(".motion-preview-canvas");
  const ctx = canvas.getContext("2d");
  const info = modal.querySelector(".motion-preview-info");

  const motions = { breath: true, blink: true, gaze: true,
    tilt: true, hair: true };
  const toggleLabels = { breath: "呼吸", blink: "まばたき",
    gaze: "視線", tilt: "傾き", hair: "髪ゆれ" };
  const toggles = modal.querySelector(".motion-preview-toggles");
  for (const key of Object.keys(motions)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.motion = key;
    const paint = () => {
      button.textContent = `${motions[key] ? "☑" : "☐"} ${toggleLabels[key]}`;
      button.style.background = motions[key] ? "#ffd7e6" : "#fff";
    };
    button.style.cssText = "min-height:44px;border-radius:12px;"
      + "border:1px solid #f3c3d4;color:#5b3a44";
    paint();
    button.addEventListener("click", () => {
      motions[key] = !motions[key];
      paint();
    });
    toggles.appendChild(button);
  }
  modal.querySelectorAll(".features-all-row button").forEach(button => {
    if (!button.style.background) {
      button.style.background = "#fff";
      button.style.border = "1px solid #f3c3d4";
      button.style.color = "#5b3a44";
      button.style.borderRadius = "12px";
    }
  });

  let viewW = 390, viewH = 520, dpr = 1;
  let userZoom = 1, panX = 0, panY = 0;
  let playing = true, speaking = false, raf = 0;
  let bgKind = "white"; // white → checker → pink
  const start = performance.now();
  let elapsed = 0, lastNow = start;

  function resize() {
    const rect = stage.getBoundingClientRect();
    viewW = Math.max(50, rect.width);
    viewH = Math.max(50, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
  }
  resize();
  const resizeObserver = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(stage);
  window.addEventListener("resize", resize);

  function currentFit() {
    return computePreviewFit(bounds, viewW, viewH, 14);
  }
  function resetView() { userZoom = 1; panX = 0; panY = 0; }

  function drawChecker() {
    const size = 18;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.fillStyle = "#f3dbe4";
    for (let y = 0; y < viewH / size; y++) {
      for (let x = 0; x < viewW / size; x++) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * size, y * size, size, size);
      }
    }
  }

  function drawPart(part, t, blink, gazeX, gazeY, mouthOpen, headTilt = 0) {
    const kind = previewPartKind(part);
    if (speaking && openMouthPart && kind === "mouth") return;
    let dx = 0, dy = 0, extraRot = 0, scaleYMul = 1, scaleXMul = 1;
    if (playing && motions.blink && (kind === "eye" || kind === "iris")) {
      scaleYMul = 1 - blink * 0.92;
    }
    if (playing && motions.gaze && kind === "iris") {
      dx += gazeX * part.width * 0.10;
      dy += gazeY * part.height * 0.08;
    }
    if (speaking && kind === "mouth") {
      scaleYMul = 1 + mouthOpen * 0.3; // 実再生と同じ穏やかな開閉
      scaleXMul = 1 - mouthOpen * 0.08;
    }
    if (playing && motions.hair && kind === "hair") {
      extraRot = Math.sin(t * 1.7 + part.x * 0.004) * 1.1;
    }
    if (playing && kind === "ear") {
      const twitchPhase = (t + (part.x > bounds.x + bounds.w / 2 ? 1.7 : 0)) % 5.3;
      extraRot = twitchPhase < 0.28
        ? Math.sin(twitchPhase / 0.28 * Math.PI) * 4 : 0;
    }
    if (playing && motions.hair && kind === "tail") {
      extraRot = Math.sin(t * 2.1) * 3;
    }
    // anchor=拡縮中心 (口=上唇/目=下まぶた), pivot=回転中心 (頭=首)
    const anchorX = part.width * (Number.isFinite(part.anchorX)
      ? part.anchorX : kind === "mouth" ? 0.5
      : (kind === "eye" || kind === "iris") ? 0.5 : 0.5);
    const anchorY = part.height * (Number.isFinite(part.anchorY)
      ? part.anchorY : kind === "mouth" ? 0.12
      : (kind === "eye" || kind === "iris") ? 0.88 : 0.5);
    const isHead = ["head", "brow", "eye", "iris", "mouth", "hair", "ear"]
      .includes(kind);
    const pivotX = isHead && neckPivot
      ? neckPivot.x - part.x
      : part.width * (Number.isFinite(part.pivotX) ? part.pivotX : 0.5);
    const pivotY = isHead && neckPivot
      ? neckPivot.y - part.y
      : part.height * (Number.isFinite(part.pivotY) ? part.pivotY : 0.5);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, part.opacity ?? 1));
    ctx.translate(part.x + pivotX + dx, part.y + pivotY + dy);
    // 首かしげは頭だけ。体は傾けない
    ctx.rotate(((part.rotation || 0) + extraRot
      + (isHead ? headTilt * 180 / Math.PI : 0)) * Math.PI / 180);
    ctx.translate(anchorX - pivotX, anchorY - pivotY);
    ctx.scale((part.scaleX ?? 1) * scaleXMul,
      (part.scaleY ?? 1) * scaleYMul);
    ctx.drawImage(part.image,
      -anchorX, -anchorY, part.width, part.height);
    ctx.restore();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    if (playing) elapsed += dt;
    const t = elapsed;
    const fit = currentFit();
    if (!fit) return;
    const scale = fit.scale * userZoom;
    info.textContent = `${bodyParts.length}パーツ・${Math.round(scale * 100)}%`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (bgKind === "checker") drawChecker();
    else if (bgKind === "pink") {
      ctx.fillStyle = "#ffd7e6";
      ctx.fillRect(0, 0, viewW, viewH);
    } else drawBackground(ctx, viewW, viewH, "white");

    // まばたき（たまに二重）・視線・口の開き
    const blinkPhase = t % 3.4;
    let blink = blinkPhase < 0.22
      ? Math.sin(blinkPhase / 0.22 * Math.PI) : 0;
    const blinkPhase2 = (t + 0.55) % 11.9;
    if (blinkPhase2 < 0.22) {
      blink = Math.max(blink, Math.sin(blinkPhase2 / 0.22 * Math.PI));
    }
    const gazeX = Math.sin(t * 0.45) * 0.7 + Math.sin(t * 1.13) * 0.3;
    const gazeY = Math.sin(t * 0.62 + 1.2) * 0.5;
    const mouthOpen = speaking
      ? 0.5 + 0.5 * Math.sin(t * 10) * Math.sin(t * 3.7) : 0;

    ctx.save();
    ctx.translate(panX, panY);
    ctx.translate(fit.offsetX, fit.offsetY);
    ctx.scale(scale, scale);
    // 呼吸と傾きは足元を軸に全身へ
    const footX = bounds.x + bounds.w / 2;
    const footY = bounds.y + bounds.h;
    const breath = playing && motions.breath
      ? Math.sin(t * Math.PI * 2 / 4.4) : 0;
    // 傾きは頭だけ (首軸)。全身を回すと体まで傾いて見えるのでやらない
    // 実再生と統一: 周期2.4秒・±4°（ParamAngleZ ±30 × 連動 -4〜4°/±30）
    const headTilt = playing && motions.tilt
      ? Math.sin(t * Math.PI * 2 / 2.4) * 4 * Math.PI / 180 : 0;
    ctx.translate(footX, footY);
    ctx.scale(1, 1 + breath * 0.006);
    ctx.translate(-footX, -footY - breath * bounds.h * 0.004);

    for (const part of bodyParts) {
      drawPart(part, t, blink, gazeX, gazeY, mouthOpen, headTilt);
    }
    // 話すときは開き口の表情差分を出す
    if (speaking && openMouthPart) {
      const part = openMouthPart;
      ctx.save();
      // 上唇を固定して開く (口の場所が動かない)
      const mAnchorY = part.height * 0.32;
      ctx.translate(part.x + part.width / 2, part.y + mAnchorY);
      ctx.scale(part.scaleX ?? 1,
        (part.scaleY ?? 1) * (0.55 + mouthOpen * 0.7));
      ctx.drawImage(part.image, -part.width / 2, -mAnchorY,
        part.width, part.height);
      ctx.restore();
    }
    // 目パーツが無いモデルは肌色パッチでまばたきを表す
    if (playing && motions.blink && !hasEyeParts && regions && blink > 0.05) {
      for (const eye of regions.eyes) {
        ctx.save();
        ctx.globalAlpha = blink;
        ctx.fillStyle = "#f7e3dc";
        ctx.beginPath();
        ctx.ellipse(eye.x + eye.w / 2, eye.y + eye.h / 2,
          eye.w * 0.55, eye.h * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(70,40,45,.9)";
        ctx.lineWidth = Math.max(1.5, eye.h * 0.08);
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y + eye.h * 0.42);
        ctx.quadraticCurveTo(eye.x + eye.w / 2, eye.y + eye.h * 0.85,
          eye.x + eye.w, eye.y + eye.h * 0.42);
        ctx.stroke();
        ctx.restore();
      }
    }
    // 口パーツも開き口も無いモデルは楕円で口パク
    if (speaking && !hasMouthPart && !openMouthPart && regions) {
      const m = regions.mouth;
      ctx.save();
      ctx.fillStyle = "rgba(214,130,145,.95)";
      ctx.beginPath();
      ctx.ellipse(m.x + m.w / 2, m.y + m.h / 2,
        m.w * 0.28, m.h * (0.12 + mouthOpen * 0.35), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  raf = requestAnimationFrame(frame);

  // ピンチ拡大・ドラッグ移動・ホイール
  const pointers = new Map();
  let pinchDist = 0, pinchZoom = 1, pinchMid = null, pinchPan = null;
  canvas.addEventListener("pointerdown", event => {
    canvas.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pinchZoom = userZoom;
      pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      pinchPan = { x: panX, y: panY };
    }
  });
  canvas.addEventListener("pointermove", event => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    const dx = event.clientX - prev.x, dy = event.clientY - prev.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      panX += dx; panY += dy;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      userZoom = Math.max(0.5, Math.min(8, pinchZoom * dist / pinchDist));
      panX = pinchPan.x + ((a.x + b.x) / 2 - pinchMid.x);
      panY = pinchPan.y + ((a.y + b.y) / 2 - pinchMid.y);
    }
  });
  const endPointer = event => pointers.delete(event.pointerId);
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    userZoom = Math.max(0.5, Math.min(8,
      userZoom * (event.deltaY < 0 ? 1.12 : 0.89)));
  }, { passive: false });
  canvas.addEventListener("dblclick", resetView);

  function close() {
    cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    window.removeEventListener("resize", resize);
    speechSynthesis?.cancel();
    modal.remove();
  }

  modal.addEventListener("click", event => {
    const act = event.target.dataset?.act;
    if (!act) return;
    if (act === "close") close();
    if (act === "fit") resetView();
    if (act === "face") {
      // 上部（顔まわり）を大きく。全身ボタンで戻れる
      userZoom = 2.4;
      const fit = currentFit();
      panX = 0;
      panY = fit ? bounds.h * fit.scale * (userZoom - 1) * 0.42 : 0;
    }
    if (act === "zoom-in") userZoom = Math.min(8, userZoom * 1.3);
    if (act === "zoom-out") userZoom = Math.max(0.5, userZoom / 1.3);
    if (act === "bg") {
      bgKind = bgKind === "white" ? "checker"
        : bgKind === "checker" ? "pink" : "white";
      toast(bgKind === "checker" ? "背景：市松（透明チェック）"
        : bgKind === "pink" ? "背景：ピンク" : "背景：白い風景");
    }
    if (act === "play") {
      playing = !playing;
      event.target.textContent = playing ? "⏸ 止める" : "▶️ 再生";
    }
    if (act === "speak") {
      speaking = !speaking;
      event.target.textContent = speaking ? "🗣 止める" : "🗣 話す動き";
    }
    if (act === "voice") {
      const text = modal.querySelector(".features-all-voice-text").value.trim();
      if (!text) return;
      if (!("speechSynthesis" in window)) {
        toast("この端末では読み上げが使えません");
        return;
      }
      speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ja-JP";
      const voice = speechSynthesis.getVoices()
        .find(v => v.lang?.startsWith("ja"));
      if (voice) utter.voice = voice;
      utter.onstart = () => { speaking = true; };
      utter.onend = utter.onerror = () => { speaking = false; };
      speechSynthesis.speak(utter);
    }
  });
  return modal;
}

function openPreviewModal(state) {
  return openMotionPreview(state);
}

// 3. ワンタップ完成（高完成度版）
// 切り抜き確認→名前/カテゴリ整備→表情差分→自動セットアップ→
// 不足メッシュ→物理→クリッピング→警告チェック→全身プレビュー→
// 軽量書き出し。手作りパーツ・既存メッシュ・既存連動・既存物理は
// 壊さず、不足分だけ補う。全部端末内（無料）。

const ONETAP_CATEGORY_RULES = [
  ["前髪", /front[\s_-]?hair|fronthair|bang|fringe|前髪/i],
  ["後ろ髪", /back[\s_-]?hair|backhair|後ろ髪|後髪/i],
  ["横髪", /side[\s_-]?hair|sidehair|横髪/i],
  ["しっぽ", /tail|しっぽ|尻尾/i],
  ["眉", /eyebrow|brow|眉/i],
  ["白目", /eye[\s_-]?white|eyewhite|sclera|白目/i],
  ["虹彩", /irides|iris|虹彩/i],
  ["瞳孔", /pupil|瞳孔/i],
  ["まつ毛", /eyelash|lash|まつ毛|睫毛/i],
  ["鼻", /nose|鼻/i],
  ["口", /mouth|lip|口/i],
  ["耳", /ears?|耳/i],
  ["首", /neck|首/i],
  ["手袋", /handwear|glove|手袋|手/i],
  ["靴", /footwear|shoe|靴/i],
  ["下半身の服", /bottomwear|legwear|skirt|pants|スカート|下半身/i],
  ["上半身の服", /topwear|cloth|dress|shirt|jacket|上半身|服|着物|袖/i],
  ["帽子", /headwear|earwear|neckwear|hat|ribbon|帽子|リボン|飾り/i],
  ["顔", /face|skin|顔|肌/i],
  ["体", /body|torso|体|胴/i],
  ["その他", /hair|髪/i]
];

export function classifyPartName(name) {
  const text = String(name || "");
  if (text.startsWith("expression:") || text.startsWith("region:")) {
    return null;
  }
  for (const [category, re] of ONETAP_CATEGORY_RULES) {
    if (re.test(text)) return category;
  }
  // 「目」単体は白目/虹彩が分からないので、まばたき対象として
  // まつ毛カテゴリに寄せる（自動まばたき・連動の対象になる）
  if (/eye|目|瞳/i.test(text)) return "まつ毛";
  return null;
}

const GENERIC_NAME_RE =
  /^(新しいパーツ|パーツ|part|image|画像|レイヤー|layer|untitled|objects?|その他)[\s_-]*\d*$/i;

export function fixPartNamesAndCategories(state) {
  const report = { categoriesFixed: 0, renamed: 0, deduped: 0 };
  const parts = (state.parts || []).filter(part =>
    !String(part.name || "").startsWith("region:"));
  const bounds = previewPartsBounds(
    parts.filter(part => part.visible !== false));
  const centerX = bounds ? bounds.x + bounds.w / 2 : 0;
  for (const part of parts) {
    const guessed = classifyPartName(part.name);
    if (guessed && (!part.category || part.category === "未分類"
        || part.category === "その他")) {
      part.category = guessed;
      report.categoriesFixed++;
    }
    // 汎用名だけ、カテゴリ＋左右が分かる名前にする
    if (GENERIC_NAME_RE.test(String(part.name || "").trim())
        && part.category && part.category !== "未分類") {
      const side = ["虹彩", "白目", "まつ毛", "眉", "耳"].includes(part.category)
        ? ((part.x + part.width / 2) < centerX ? "左" : "右") : "";
      part.name = `${side}${part.category}`;
      report.renamed++;
    }
  }
  // 同名が並ぶとチャット側で取り違えるので番号を付ける
  // （expression:* は同名でも意味があるので触らない）
  const seen = new Map();
  for (const part of parts) {
    const name = String(part.name || "");
    if (!name || name.startsWith("expression:")) continue;
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    if (count > 1) {
      part.name = `${name}${count}`;
      report.deduped++;
    }
  }
  return report;
}

// 切り抜きが要るか判定（縁ピクセルから）。data は RGBA 配列。
export function analyzeCutoutNeed(data, width, height) {
  const border = [];
  for (let x = 0; x < width; x += 2) {
    border.push(x, (height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 2) {
    border.push(y * width, y * width + width - 1);
  }
  let opaque = 0;
  const sums = [0, 0, 0], sq = [0, 0, 0];
  for (const p of border) {
    const i = p * 4;
    if (data[i + 3] > 200) opaque++;
    for (let c = 0; c < 3; c++) {
      sums[c] += data[i + c];
      sq[c] += data[i + c] * data[i + c];
    }
  }
  const n = border.length || 1;
  const mean = sums.map(v => v / n);
  const std = Math.sqrt(sq.reduce(
    (acc, v, c) => acc + Math.max(0, v / n - mean[c] * mean[c]), 0));
  return {
    opaqueRatio: opaque / n,
    borderStd: std,
    bg: mean,
    // 縁がほぼ不透明で単色に近い＝背景が残っていて自動切り抜き向き
    needsCutout: opaque / n > 0.9 && std < 28,
    alreadyCut: opaque / n < 0.35
  };
}

// 縁からつながる背景色だけ透明化（キャラ内部の同色は残す）
export function floodRemoveBackground(data, width, height,
  bg, tolerance = 42) {
  const removed = new Uint8Array(width * height);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (removed[p]) return;
    const i = p * 4;
    const d = Math.hypot(data[i] - bg[0], data[i + 1] - bg[1],
      data[i + 2] - bg[2]);
    if (d <= tolerance) { removed[p] = 1; stack.push(p); }
  };
  for (let x = 0; x < width; x++) { push(x, 0); push(x, height - 1); }
  for (let y = 0; y < height; y++) { push(0, y); push(width - 1, y); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width, y = (p / width) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  let count = 0;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    if (removed[p]) { data[i + 3] = 0; count++; }
    else {
      // 縁の白フリンジを弱める
      const d = Math.hypot(data[i] - bg[0], data[i + 1] - bg[1],
        data[i + 2] - bg[2]);
      if (d < tolerance * 1.8 && data[i + 3] > 0) {
        data[i + 3] = Math.round(data[i + 3]
          * Math.max(0.25, d / (tolerance * 1.8)));
      }
    }
  }
  return count / (width * height);
}

function checkAndCutout(state) {
  const visible = previewVisibleParts(state)
    .filter(part => !String(part.name).startsWith("expression:"));
  if (!visible.length) return { status: "skip", note: "パーツなし" };
  if (visible.length >= 4) {
    return { status: "skip",
      note: `パーツ分け済み（${visible.length}個）なので切り抜き不要` };
  }
  const part = [...visible].sort(
    (a, b) => b.width * b.height - a.width * a.height)[0];
  try {
    const iw = part.image.naturalWidth || part.image.width;
    const ih = part.image.naturalHeight || part.image.height;
    const scale = Math.min(1, 1600 / Math.max(iw, ih));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(iw * scale));
    canvas.height = Math.max(1, Math.round(ih * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(part.image, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const analysis = analyzeCutoutNeed(
      imageData.data, canvas.width, canvas.height);
    if (analysis.alreadyCut) {
      return { status: "done", note: "切り抜き済みでした" };
    }
    if (!analysis.needsCutout) {
      return { status: "skip",
        note: "背景が複雑そうなので自動切り抜きは見送り（🤖AI抜きがおすすめ）" };
    }
    const ratio = floodRemoveBackground(imageData.data,
      canvas.width, canvas.height, analysis.bg);
    if (ratio < 0.03 || ratio > 0.92) {
      return { status: "skip",
        note: "切り抜き結果が怪しいので見送り（🤖AI抜きがおすすめ）" };
    }
    ctx.putImageData(imageData, 0, 0);
    part.image = canvas;
    return { status: "done",
      note: `背景を切り抜きました（約${Math.round(ratio * 100)}%透明化）` };
  } catch (error) {
    return { status: "skip", note: `切り抜き確認できず（${error.message}）` };
  }
}

// 自動セットアップ：パラメータ＋カテゴリ別連動（不足分だけ追加）
export function addAutoBindings(state) {
  applyChatRigPreset(state);
  // 口=上唇固定 / 目=下まぶた固定 / 頭=首軸。体へ漏れた顔連動は外す
  repairRig(state);
  if (!Array.isArray(state.bindings)) state.bindings = [];
  const bounds = previewPartsBounds(previewVisibleParts(state));
  const centerX = bounds ? bounds.x + bounds.w / 2 : 0;
  let nextId = Math.max(0, ...state.bindings.map(
    b => Number(String(b.id).match(/binding_(\d+)/)?.[1] || 0))) + 1;
  let added = 0;
  // 出力は今の値からのずれ／倍率で作る (絶対値だと位置が跳ぶ)
  const add = (part, parameterId, property, dMin, dMax, ratio = false) => {
    if (part.locked) return; // 🔒固定中には連動を足さない
    const exists = state.bindings.some(b =>
      b.targetId === part.id && b.parameterId === parameterId
      && b.property === property);
    if (exists) return;
    const parameter = (state.parameters || []).find(
      p => p.id === parameterId);
    const base = Number.isFinite(part[property])
      ? part[property] : (property.startsWith("scale") ? 1 : 0);
    state.bindings.push({
      id: `binding_${nextId++}`,
      parameterId,
      targetType: "part",
      targetId: part.id,
      property,
      inputMin: parameter?.min ?? 0,
      inputMax: parameter?.max ?? 1,
      outputMin: ratio ? base * dMin : base + dMin,
      outputMax: ratio ? base * dMax : base + dMax,
      enabled: true,
      createdAt: Date.now()
    });
    added++;
  };
  for (const part of state.parts || []) {
    if (part.locked) continue; // 🔒固定中は自動セットアップ対象外
    const name = String(part.name || "");
    if (name.startsWith("region:") || name.startsWith("expression:")) {
      continue;
    }
    const cat = part.category;
    const left = (part.x + part.width / 2) < centerX;
    const eyeParam = left ? "ParamEyeLOpen" : "ParamEyeROpen";
    const gazeX = Math.max(1.5, Math.min(6, part.width * 0.08));
    const gazeY = Math.max(1, Math.min(4, part.height * 0.08));
    // 頭パーツは全部、首軸で一緒に傾く。体には顔の傾きを付けない
    if (isHeadPart(part)) {
      add(part, "ParamAngleZ", "rotation", -4, 4);
      add(part, "ParamAngleX", "x", -5, 5);
      add(part, "ParamAngleY", "y", -4, 5);
    }
    switch (cat) {
      case "体": case "上半身の服": case "下半身の服":
        add(part, "ParamBreath", "y", 0, -6); break;
      case "顔": case "鼻":
        add(part, "ParamAngleZ", "rotation", -4, 4); break;
      case "前髪":
        add(part, "ParamAngleZ", "rotation", -5, 5); break;
      case "横髪":
        add(part, "ParamAngleZ", "rotation", -5.5, 5.5); break;
      case "後ろ髪":
        add(part, "ParamAngleZ", "rotation", -3, 3); break;
      case "虹彩": case "瞳孔":
        add(part, "ParamEyeBallX", "x", -gazeX, gazeX);
        add(part, "ParamEyeBallY", "y", -gazeY, gazeY);
        add(part, eyeParam, "scaleY", 0.05, 1, true);
        break;
      case "白目": case "まつ毛":
        add(part, eyeParam, "scaleY", 0.05, 1, true); break;
      case "眉":
        add(part, "ParamAngleZ", "rotation", -4, 4);
        add(part, eyeParam, "y", 2, 0);
        break;
      case "口": {
        const [lo, hi] = MOUTH_OPEN_SCALE[mouthRole(part)];
        add(part, "ParamMouthOpenY", "scaleY", lo, hi, true);
        add(part, "ParamMouthForm", "scaleX", 0.96, 1.1, true);
        break;
      }
      case "耳":
        add(part, "ParamAngleZ", "rotation", -6, 6); break;
      case "しっぽ":
        add(part, "ParamBreath", "rotation", -3, 3); break;
      default:
        if (/hair|髪/i.test(name)) {
          add(part, "ParamAngleZ", "rotation", -4, 4);
        }
    }
  }
  return added;
}

// 不足メッシュだけ作る（既存メッシュの頂点は壊さない）
export function addMissingMeshes(state) {
  if (!Array.isArray(state.meshes)) state.meshes = [];
  let created = 0, kept = 0;
  for (const part of state.parts || []) {
    const name = String(part.name || "");
    if (!part.image || name.startsWith("region:")
        || name.startsWith("expression:")) continue;
    if (state.meshes.some(mesh => mesh.partId === part.id)) {
      kept++;
      continue;
    }
    const clamp = v => Math.max(2, Math.min(12, Math.round(v)));
    try {
      generateMesh(state, part.id, {
        columns: clamp((part.width || 64) / 64),
        rows: clamp((part.height || 64) / 64),
        skipHistory: true
      });
      created++;
    } catch (error) { /* 作れないパーツは飛ばす */ }
  }
  return { created, kept };
}

// 髪・しっぽ・耳・スカート系に物理（既存設定は保持）
export function addAutoPhysics(state) {
  const presets = [
    [/前髪|横髪|後ろ髪/, { strength: 0.7, speed: 1.1, damping: 0.86, angleLimit: 5, horizontal: 1.5, vertical: 0.5 }],
    [/しっぽ/, { strength: 1.1, speed: 0.9, damping: 0.88, angleLimit: 9, horizontal: 3, vertical: 1 }],
    [/耳/, { strength: 0.5, speed: 1.4, damping: 0.84, angleLimit: 4, horizontal: 0.5, vertical: 0.3 }],
    [/下半身の服/, { strength: 0.6, speed: 0.8, damping: 0.88, angleLimit: 4, horizontal: 2, vertical: 0.5 }]
  ];
  let added = 0, kept = 0;
  for (const part of state.parts || []) {
    const name = String(part.name || "");
    if (name.startsWith("region:") || name.startsWith("expression:")) {
      continue;
    }
    const hit = presets.find(([re]) =>
      re.test(part.category || "") || re.test(name)
      || (/hair|髪/i.test(name) && re.source.includes("髪"))
      || (/tail/i.test(name) && re.source.includes("しっぽ"))
      || (/ear/i.test(name) && re.source.includes("耳")));
    if (!hit) continue;
    if (part.physics) { kept++; continue; }
    part.physics = {
      enabled: true,
      ...hit[1],
      angle: 0, velocity: 0,
      phase: Math.random() * Math.PI * 2
    };
    added++;
  }
  return { added, kept };
}

// 虹彩を同じ側の白目でクリッピング（視線移動ではみ出さない）
export function applyAutoClipping(state) {
  const bounds = previewPartsBounds(previewVisibleParts(state));
  const centerX = bounds ? bounds.x + bounds.w / 2 : 0;
  const side = part => (part.x + part.width / 2) < centerX;
  const whites = (state.parts || []).filter(
    part => part.category === "白目" && part.image);
  let added = 0;
  for (const iris of (state.parts || []).filter(part =>
    ["虹彩", "瞳孔"].includes(part.category) && part.image)) {
    if (iris.clipToPartId) continue;
    const white = whites.find(w => side(w) === side(iris) && w.id !== iris.id);
    if (!white || white.clipToPartId === iris.id) continue;
    iris.clipToPartId = white.id;
    iris.clipMode = "alpha";
    added++;
  }
  return added;
}

export function collectOneTapWarnings(state) {
  const warnings = [];
  const parts = previewVisibleParts(state)
    .filter(part => !String(part.name).startsWith("expression:"));
  if (!parts.length) return ["パーツがまだありません"];
  const categories = new Set(parts.map(part => part.category));
  const hasGuide = (state.parts || []).some(
    part => String(part.name || "").startsWith("region:"));
  if (!hasGuide) {
    if (!categories.has("口")) {
      warnings.push("口パーツがありません（口パクは表情差分で代用します）");
    }
    if (!["虹彩", "まつ毛", "白目"].some(c => categories.has(c))) {
      warnings.push("目パーツがありません（まばたきは表情差分で代用します）");
    }
    if (parts.length === 1) {
      warnings.push("パーツが1つだけです。パーツ分けするともっと自然に動きます");
    }
  }
  const unclassified = parts.filter(
    part => !part.category || part.category === "未分類").length;
  if (unclassified) {
    warnings.push(`未分類パーツが${unclassified}個あります（名前を付けると動きが付きます）`);
  }
  const hidden = (state.parts || []).filter(part =>
    part.visible === false
    && !String(part.name || "").startsWith("expression:")).length;
  if (hidden) {
    warnings.push(`非表示パーツが${hidden}個あります（そのまま書き出します）`);
  }
  return warnings;
}

function fixBrokenValues(state) {
  let fixed = 0;
  for (const part of state.parts || []) {
    for (const key of ["x", "y", "width", "height", "rotation",
        "scaleX", "scaleY", "opacity"]) {
      if (part[key] !== undefined && !Number.isFinite(Number(part[key]))) {
        part[key] = key.startsWith("scale") || key === "opacity" ? 1 : 0;
        fixed++;
      }
    }
    if (part.opacity !== undefined) {
      const clamped = Math.max(0, Math.min(1, part.opacity));
      if (clamped !== part.opacity) { part.opacity = clamped; fixed++; }
    }
  }
  return fixed;
}

async function exportLightChatCharacter(state, onProgress) {
  // 全身表示の目安を chat 設定へ（既存設定は壊さない）
  const bounds = previewPartsBounds(previewVisibleParts(state));
  state.chat = (state.chat && typeof state.chat === "object")
    ? state.chat : {};
  if (bounds && bounds.h > bounds.w * 1.15
      && state.chat.fullBody === undefined) {
    state.chat.fullBody = true;
    state.chat.display = {
      ...(state.chat.display || {}), fullBody: true
    };
  }
  const result = await buildLightData(
    state, LIGHT_PRESETS.mid, onProgress);
  const data = result.data;
  const clone = value => JSON.parse(JSON.stringify(value ?? []));
  const clips = (data.parts || [])
    .filter(part => part.clipToPartId)
    .map(part => ({
      partId: part.id,
      clipToPartId: part.clipToPartId,
      clipMode: part.clipMode === "inverse" ? "inverse" : "alpha"
    }));
  data.chat = {
    ...(data.chat || {}),
    version: 2,
    name: state.project?.name || data.chat?.name || "",
    animations: clone(data.animations),
    parameters: clone(data.parameters),
    parameterIds: (data.parameters || []).map(p => p.id).filter(Boolean),
    bindings: clone(data.bindings),
    meshes: clone(data.meshes),
    deformers: clone(data.deformers),
    physics: clone(data.physics),
    expressions: clone(data.expressions),
    clips,
    counts: {
      parts: (data.parts || []).length,
      parameters: (data.parameters || []).length,
      bindings: (data.bindings || []).length,
      meshes: (data.meshes || []).length,
      physics: (data.physics || []).length,
      clips: clips.length
    },
    note: "inochi-chat の「キャラ読込」で読み込めます"
  };
  const text = JSON.stringify(data);
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${state.project?.name || "inochi-model"}-light.inochi.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return {
    size: blob.size,
    originalSize: result.originalSize,
    stats: result.stats
  };
}

export async function runOneTapPipeline(state, onStep) {
  const report = [];
  const step = async (label, fn) => {
    onStep?.(label, "running");
    try {
      const note = await fn();
      if (note && typeof note === "object" && note.skip) {
        report.push({ label, status: "skip", note: note.skip });
        onStep?.(label, "skip", note.skip);
        await new Promise(r => setTimeout(r, 60));
        return;
      }
      report.push({ label, status: "done", note: note || "" });
      onStep?.(label, "done", note || "");
    } catch (error) {
      console.error(error);
      report.push({ label, status: "skip",
        note: `見送り（${error.message}）` });
      onStep?.(label, "skip", error.message);
    }
    await new Promise(r => setTimeout(r, 60));
  };

  recordHistory(state); // undo 1回で一発完成前に戻れる
  await step("✂️ 切り抜き確認", () => {
    const result = checkAndCutout(state);
    if (result.status === "skip") return { skip: result.note };
    return result.note;
  });
  await step("🏷️ 名前・カテゴリ整備", () => {
    const r = fixPartNamesAndCategories(state);
    const fixed = fixBrokenValues(state);
    return `カテゴリ${r.categoriesFixed}件・名前${r.renamed}件`
      + (r.deduped ? `・同名整理${r.deduped}件` : "")
      + (fixed ? `・壊れた値${fixed}件修正` : "");
  });
  await step("👁👄 目・口の表情差分", async () => {
    let result = { made: 0, kept: 0 };
    const count = await generateExpressions(state, {
      preview: false,
      onResult: r => { result = r; }
    });
    if (!count && !result.kept) return { skip: "作れませんでした" };
    return `${count}個作りました`
      + (result.kept
        ? `（🔒・手作りの${result.kept}個はそのまま残しました）`
        : "");
  });
  await step("⚙️ 自動セットアップ", () => {
    const added = addAutoBindings(state);
    return added ? `連動${added}件追加` : "もうセットアップ済み";
  });
  await step("🕸️ 自動メッシュ", () => {
    const r = addMissingMeshes(state);
    return `新規${r.created}件`
      + (r.kept ? `・既存${r.kept}件は保持` : "");
  });
  await step("🍃 物理（髪・しっぽゆれ）", () => {
    const r = addAutoPhysics(state);
    if (!r.added && !r.kept) {
      return { skip: "髪・しっぽ・耳パーツがありません" };
    }
    return `新規${r.added}件`
      + (r.kept ? `・既存${r.kept}件は保持` : "");
  });
  await step("✂️ クリッピング", () => {
    const added = applyAutoClipping(state);
    if (!added) return { skip: "虹彩＋白目の組み合わせがありません（設定済み含む）" };
    return `虹彩${added}件を白目で切り抜き`;
  });
  await step("👁 自動まばたき", () => {
    if (!state.autoBlink) return { skip: "準備できていません" };
    if (!state.autoBlink.isEnabled()) state.autoBlink.toggle();
    return "ONにしました";
  });
  const warnings = collectOneTapWarnings(state);
  state.refreshPartList?.();
  state.requestRender?.();
  recordHistory(state);
  return { report, warnings };
}

async function oneTapComplete(state) {
  if (!basePart(state)) {
    toast("先に画像を読み込んでね（①画像読込）");
    return;
  }
  document.querySelector(".onetap-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "features-all-modal onetap-modal";
  modal.innerHTML = `
    <div class="features-all-sheet" style="max-height:92dvh;overflow:auto">
      <h3>🚀 一発完成</h3>
      <div class="onetap-steps" style="text-align:left;font-size:14px;
        line-height:1.9"></div>
      <div class="onetap-warnings" style="text-align:left;font-size:13px;
        color:#a04a63"></div>
      <div class="features-all-row onetap-actions" style="display:none">
        <button type="button" data-act="preview">▶️ 全身で動き確認</button>
        <button type="button" data-act="light">🪶 軽量で書き出し</button>
      </div>
      <div class="features-all-row onetap-actions2" style="display:none">
        <button type="button" data-act="export">通常書き出し</button>
        <button type="button" data-act="close">閉じる</button>
      </div>
      <div class="features-all-row onetap-actions3" style="display:none">
        <button type="button" data-act="stage2">👁 不足パーツを画像から補う（プレビュー）</button>
      </div>
      <p class="features-all-note">手作りパーツ・既存メッシュ・連動は壊しません。
      undo（↶）で一発完成前に戻れます。</p>
    </div>`;
  document.body.appendChild(modal);
  const stepsEl = modal.querySelector(".onetap-steps");
  const lines = new Map();
  const { report, warnings } = await runOneTapPipeline(state,
    (label, status, note) => {
      if (!lines.has(label)) {
        const div = document.createElement("div");
        lines.set(label, div);
        stepsEl.appendChild(div);
      }
      const icon = status === "running" ? "⏳"
        : status === "done" ? "✅" : "⏭️";
      lines.get(label).textContent =
        `${icon} ${label}${note ? `：${note}` : ""}`;
    });
  const doneCount = report.filter(r => r.status === "done").length;
  modal.querySelector("h3").textContent =
    `🚀 一発完成（${doneCount}/${report.length} できました）`;
  if (warnings.length) {
    modal.querySelector(".onetap-warnings").textContent =
      "気になるところ：\n・" + warnings.join("\n・");
    modal.querySelector(".onetap-warnings").style.whiteSpace = "pre-line";
  }
  modal.querySelector(".onetap-actions").style.display = "";
  modal.querySelector(".onetap-actions2").style.display = "";
  modal.querySelector(".onetap-actions3").style.display = "";
  modal.addEventListener("click", async event => {
    const act = event.target.dataset?.act;
    if (!act) return;
    if (act === "close") modal.remove();
    if (act === "stage2") {
      // 押したときだけ抽出プレビューを開く。候補生成・キャンセルでは
      // プロジェクトは変わらず、適用は別履歴になる (Undoで抽出だけ戻せる)。
      try {
        openStage2Modal(state, toast);
      } catch (error) {
        toast(`プレビューを開けませんでした（${error.message}）`);
      }
    }
    if (act === "preview") openMotionPreview(state);
    if (act === "export") {
      try {
        downloadChatCharacter(state);
        toast("書き出しました。チャットの「キャラ読込」で選んでね");
      } catch (error) {
        toast(`書き出しに失敗しました（${error.message}）`);
      }
    }
    if (act === "light") {
      event.target.disabled = true;
      event.target.textContent = "🪶 軽くしています…";
      try {
        const result = await exportLightChatCharacter(state);
        toast(`軽量書き出し完了 ${formatSize(result.originalSize)}`
          + ` → ${formatSize(result.size)}`);
        event.target.textContent = "🪶 軽量で書き出し";
      } catch (error) {
        console.error(error);
        toast(`軽量書き出しに失敗（${error.message}）。通常書き出しをどうぞ`);
        event.target.textContent = "🪶 軽量で書き出し";
      } finally {
        event.target.disabled = false;
      }
    }
  });
}

export function initializeFeaturesAll(state) {
  // 二重初期化防止（ボタンが既にあれば何もしない）
  if (document.querySelector("[data-fa]")) return;

  const buttonsHtml = `
    <button type="button" data-fa="expressions">👁👄 目・口を自動で作る</button>
    <button type="button" data-fa="autoblink">👁 自動まばたき：OFF</button>
    <button type="button" data-fa="preview">▶️ 動き・声プレビュー</button>
    <button type="button" data-fa="background">🖼 背景を作る</button>
    <button type="button" data-fa="onetap">🚀 ワンタップ完成</button>
  `;

  // ✨便利機能グリッドへ入れる（🌟新機能パネルは作らない）。
  // 小見出し整理 (feature-drawer-groups) が
  // 仕上げ／顔・表情／その他へ振り分ける。
  const featurePack = document.getElementById("featurePack");
  const grid = featurePack?.querySelector(".feature-grid");
  let host = featurePack;
  if (grid) {
    grid.insertAdjacentHTML("beforeend", buttonsHtml);
  } else {
    // 便利機能パネルが無い画面向けの逃げ道（見出しは付けない）
    const panel = document.createElement("section");
    panel.id = "featuresAllPanel";
    panel.className = "panel-section features-all-panel";
    panel.innerHTML =
      `<div class="feature-grid">${buttonsHtml}</div>`;
    const leftPanel = document.querySelector(".left-panel");
    if (leftPanel) leftPanel.appendChild(panel);
    else document.body.appendChild(panel);
    host = panel;
  }

  const blinkButton =
    host.querySelector('[data-fa="autoblink"]');
  const syncBlink = () => {
    if (blinkButton) {
      blinkButton.textContent = state.autoBlink?.isEnabled()
        ? "👁 自動まばたき：ON" : "👁 自動まばたき：OFF";
    }
  };
  document.addEventListener("inochi:auto-blink", syncBlink);
  syncBlink();
  host.addEventListener("click", event => {
    const action =
      event.target.closest?.("[data-fa]")?.dataset?.fa;
    if (action === "expressions") generateExpressions(state);
    if (action === "autoblink") {
      if (state.autoBlink) state.autoBlink.toggle();
      else toast("自動まばたきの準備ができていません。再読み込みしてね");
    }
    if (action === "preview") openPreviewModal(state);
    if (action === "background") openBackgroundModal();
    if (action === "onetap") oneTapComplete(state);
  });
}
