// 第2段階 (?v=8800): 元画像を端末内で解析し、目・口パーツを輪郭抽出する。
// v8800 第3段階(案A): missingDefs の重複判定をカテゴリ・左右位置・
// 日本語名まで拡張 (手作りパーツと重複生成しない)。抽出自体は無変更。
// 外部API不使用。ガイド位置 (region:eye0/eye1/mouth) を基準に、
// 肌色との差 + 色クラス (まつ毛/虹彩/白目/唇) でアルファマスクを作る。
// v8700 無反応対策: 押した瞬間に「解析中」を必ず表示し、例外・
// ガイド不足・候補なしは理由つきダイアログで知らせる (無言で終わらない)。
// v8600 品質改善: 元画素のRGBは一切加工せず保持 (再着色・平滑化なし、
// 縮小なしで切り取る)。アルファは急峻な境界でくっきりさせ、
// 連結成分で肌・髪のノイズを落とし、内部の穴を埋める。
// プレビューで候補ごとに選択・位置/大きさ調整でき、キャンセルで無変更。
// 既存パーツは削除・上書きせず、不足分だけ生成。重複生成防止。Undo可能。
import { createPart } from "../parts/part-manager.js?v=10100";
import { recordHistory } from "../core/history-manager.js?v=10100";
import { partVisualCenter, partVisualSize } from "./guide-align.js?v=11100";

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// 純粋関数: 画素分類。kind='eye'|'mouth'。戻り値クラス名 or null
export function classifyPixel(r,g,b,skin,kind){
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),sat=mx? (mx-mn)/mx:0,lum=(r+g+b)/3;
  const skinDist=skin?Math.hypot(r-skin[0],g-skin[1],b-skin[2]):999;
  if(kind==="eye"){
    if(lum<85&&sat<0.55) return "lash";              // まつ毛・瞳孔・輪郭 (暗く彩度低め)
    if(sat>0.28&&skinDist>40&&lum>=45) return "iris"; // 虹彩 (色がはっきり)
    if(lum>195&&sat<0.22&&skinDist>35) return "white"; // 白目 (肌より明るく無彩色寄り)
    if(skinDist>85&&lum<140&&sat<0.4) return "lash";
    return null;
  }
  // mouth: 唇の赤み/暗い口線。肌との差が前提
  if(skinDist<34) return null;
  if(r>g+22&&r>b+12&&sat>0.2) return "lip";
  if(lum<100&&skinDist>55) return "lip";
  return null;
}
export function sampleSkin(data,w,h){
  // 切り取り範囲の外周リングの中央値を肌基準にする (画像端の背景色を拾わない)
  const rs=[],gs=[],bs=[];
  const push=(x,y)=>{const i=(y*w+x)*4;if(data[i+3]>10){rs.push(data[i]);gs.push(data[i+1]);bs.push(data[i+2]);}};
  for(let x=0;x<w;x+=2){push(x,0);push(x,h-1);if(h>4){push(x,2);push(x,h-3);}}
  for(let y=0;y<h;y+=2){push(0,y);push(w-1,y);if(w>4){push(2,y);push(w-3,y);}}
  if(!rs.length)return[240,210,190];
  const med=a=>{a.sort((p,q)=>p-q);return a[a.length>>1];};
  return[med(rs),med(gs),med(bs)];
}
// 純粋関数: 連結成分でノイズ除去。中心から遠い小成分・縁に張り付く
// 大きな塊 (髪/服の誤抽出) を落とし、本体成分を残す
export function cleanComponents(raw,w,h){
  const seen=new Uint8Array(w*h),out=new Uint8Array(w*h),comps=[];
  const cx=w/2,cy=h/2;
  for(let s=0;s<w*h;s++){if(!raw[s]||seen[s])continue;
    const stack=[s];seen[s]=1;const px=[];let edge=0,sx=0,sy=0;
    while(stack.length){const i=stack.pop();px.push(i);
      const x=i%w,y=(i/w)|0;sx+=x;sy+=y;
      if(x===0||y===0||x===w-1||y===h-1)edge++;
      for(const j of[i-1,i+1,i-w,i+w]){if(j<0||j>=w*h||seen[j]||!raw[j])continue;
        if(Math.abs((j%w)-x)>1)continue;seen[j]=1;stack.push(j);}}
    comps.push({px,edge,mx:sx/px.length,my:sy/px.length});}
  if(!comps.length)return out;
  const biggest=Math.max(...comps.map(c=>c.px.length));
  for(const c of comps){
    const distC=Math.hypot((c.mx-cx)/Math.max(1,w),(c.my-cy)/Math.max(1,h));
    if(c.px.length<Math.max(6,biggest*0.02))continue;          // 孤立ノイズ
    if(c.edge>0&&distC>0.34&&c.px.length<biggest)continue;    // 縁に触れる髪・服の塊
    if(c.edge>c.px.length*0.35&&distC>0.28)continue;
    if(distC>0.45&&c.px.length<biggest*0.25)continue;          // 中心から遠い小塊
    for(const i of c.px)out[i]=255;}
  return out;
}
// 純粋関数: 本体に囲まれた穴 (ハイライト等) を埋める
export function fillHoles(mask,w,h){
  const outside=new Uint8Array(w*h),stack=[];
  for(let x=0;x<w;x++)for(const y of[0,h-1]){const i=y*w+x;if(!mask[i]&&!outside[i]){outside[i]=1;stack.push(i);}}
  for(let y=0;y<h;y++)for(const x of[0,w-1]){const i=y*w+x;if(!mask[i]&&!outside[i]){outside[i]=1;stack.push(i);}}
  while(stack.length){const i=stack.pop(),x=i%w;
    for(const j of[i-1,i+1,i-w,i+w]){if(j<0||j>=w*h||outside[j]||mask[j])continue;
      if(Math.abs((j%w)-x)>1)continue;outside[j]=1;stack.push(j);}}
  const out=Uint8Array.from(mask);
  for(let i=0;i<w*h;i++)if(!mask[i]&&!outside[i])out[i]=255;
  return out;
}
// 純粋関数: クラス別マスク (0..255) と bbox。
// 本体は255固定、境界の外側1pxだけ部分アルファ (急峻な立ち上がり) で
// 手書き風のぼやけを出さない。RGBには触れない。
export function buildClassMask(data,w,h,kind,classes){
  const skin=sampleSkin(data,w,h),raw=new Uint8Array(w*h);
  for(let i=0;i<w*h;i++){const o=i*4;if(data[o+3]<10)continue;
    const c=classifyPixel(data[o],data[o+1],data[o+2],skin,kind);
    if(c&&classes.includes(c))raw[i]=255;}
  let mask=cleanComponents(raw,w,h);
  if(classes.includes("iris"))mask=fillHoles(mask,w,h); // 白目は虹彩の穴を埋めない
  const out=new Uint8Array(w*h);
  let count=0,minX=w,minY=h,maxX=-1,maxY=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;
    if(mask[i]){out[i]=255;count++;
      if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;continue;}
    let nb=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const nx=x+dx,ny=y+dy;if(nx>=0&&ny>=0&&nx<w&&ny<h&&mask[ny*w+nx])nb++;}
    if(nb>=3)out[i]=Math.min(160,40+nb*18);}
  return {mask:out,count,bbox:maxX<0?null:{x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1}};
}
const DEFS=[
 {key:"eyeL-lash",guide:"region:eye0",kind:"eye",side:"L",sub:"lash",classes:["lash"],name:"eyelash-l",cat:"まつ毛",label:"左目 まつ毛・輪郭"},
 {key:"eyeL-iris",guide:"region:eye0",kind:"eye",side:"L",sub:"iris",classes:["iris","lash"],name:"irides-l",cat:"虹彩",label:"左目 虹彩・瞳孔"},
 {key:"eyeL-white",guide:"region:eye0",kind:"eye",side:"L",sub:"white",classes:["white"],name:"eyewhite-l",cat:"白目",label:"左目 白目"},
 {key:"eyeR-lash",guide:"region:eye1",kind:"eye",side:"R",sub:"lash",classes:["lash"],name:"eyelash-r",cat:"まつ毛",label:"右目 まつ毛・輪郭"},
 {key:"eyeR-iris",guide:"region:eye1",kind:"eye",side:"R",sub:"iris",classes:["iris","lash"],name:"irides-r",cat:"虹彩",label:"右目 虹彩・瞳孔"},
 {key:"eyeR-white",guide:"region:eye1",kind:"eye",side:"R",sub:"white",classes:["white"],name:"eyewhite-r",cat:"白目",label:"右目 白目"},
 {key:"mouth",guide:"region:mouth",kind:"mouth",side:null,sub:"mouth",classes:["lip"],name:"mouth",cat:"口",label:"口 全体"},
];
// 重複判定 (v8800): 英語名・生成フラグだけでなく、カテゴリ・左右位置・
// 日本語名でも「既にある」と判定し、手作りパーツと重複生成しない。
// ガイド (region:) と表情差分 (expression:) は通常パーツではないので数えない。
// 🔒固定中パーツも「既にある」として数える (候補を出さず、触らない)。
const SUB_BY_CAT={"まつ毛":"lash","虹彩":"iris","瞳孔":"iris","白目":"white","口":"mouth"};
const SUB_BY_NAME=[
 ["lash",/eyelash|lash|まつ毛|睫毛/i],
 ["iris",/irides|iris|pupil|虹彩|瞳孔/i],
 ["white",/eye[\s_-]?white|eyewhite|sclera|白目/i],
 ["mouth",/mouth|lip|口|唇/i],
 ["eye",/eye|目|瞳/i], // 部位不明の「目」全体パーツは同側3候補すべてを満たす
];
function partSub(part){
  const name=String(part.name||"");
  for(const [sub,re] of SUB_BY_NAME)if(re.test(name))return sub;
  return SUB_BY_CAT[String(part.category||"")]||null;
}
function nameSide(name){
  const n=String(name||"");
  if(/左|left|[-_]l\b|(^|[^a-z])l([^a-z]|$)/i.test(n))return "L";
  if(/右|right|[-_]r\b|(^|[^a-z])r([^a-z]|$)/i.test(n))return "R";
  return null;
}
function partCenterX(part){
  try{const c=partVisualCenter(part);if(Number.isFinite(c?.x))return c.x;}catch{}
  const x=Number(part.x),w=Number(part.width);
  return Number.isFinite(x)?x+(Number.isFinite(w)?w/2:0):null;
}
// 左右判定: 名前優先。無ければ両目ガイドの中点より左右どちらか。
// ガイドが無い/中心が取れない場合は null (判定不能=両側を満たす保守判定)。
function partSide(state,part){
  const byName=nameSide(part.name);
  if(byName)return byName;
  const g0=(state.parts||[]).find(p=>p.name==="region:eye0");
  const g1=(state.parts||[]).find(p=>p.name==="region:eye1");
  const px=partCenterX(part);
  if(!g0||!g1||px===null)return null;
  const x0=partCenterX(g0),x1=partCenterX(g1);
  if(x0===null||x1===null||x0===x1)return null;
  // eye0=左目ガイド、eye1=右目ガイド。中点で分け、ガイド側に寄せる
  const mid=(x0+x1)/2;
  return (x0<x1)===(px<mid)?"L":"R";
}
function defCovered(state,def){
  return (state.parts||[]).some(p=>{
    const name=String(p.name||"");
    if(name.startsWith("region:")||name.startsWith("expression:"))return false;
    if(p.autoGenerated==="stage2"&&p.stage2Key===def.key)return true;
    if(name.toLowerCase()===def.name)return true;
    const sub=partSub(p);
    if(!sub)return false;
    if(def.kind==="mouth")return sub==="mouth";
    if(sub!=="eye"&&sub!==def.sub)return false;
    const side=partSide(state,p);
    return side===null||side===def.side;
  });
}
export function missingDefs(state){
  return DEFS.filter(d=>!defCovered(state,d));
}
function basePart(state){return (state.parts||[]).filter(p=>p.image
  &&!String(p.name||"").startsWith("region:")
  &&!String(p.name||"").startsWith("expression:"))
  .sort((a,b)=>b.width*b.height-a.width*a.height)[0]||null;}
function toCanvas(img,max=4096){const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  // 原寸のまま (縮小すると輪郭がぼやけて手書き感が出る)。巨大画像のみ上限
  const s=Math.min(1,max/Math.max(w,h)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
  const ctx=c.getContext("2d");ctx.imageSmoothingEnabled=false;
  ctx.drawImage(img,0,0,c.width,c.height);return c;}
// 候補生成: ガイド中心周辺を切り取り、クラス抽出してトリム済みcanvas化
export function buildCandidates(state){
  const base=basePart(state);
  if(!base)return{error:"元になるイラストが見つかりません。先にイラストを読み込んでね。"};
  const iw=base.image.naturalWidth||base.image.width,ih=base.image.naturalHeight||base.image.height;
  if(!iw||!ih)return{error:"元画像の読み込みが終わっていません。少し待ってからもう一度押してね。"};
  const missing=missingDefs(state);
  if(!missing.length)return{error:"目・口パーツはすでに揃っています（不足分がありません）。"};
  const guideNames={ "region:eye0":"左目","region:eye1":"右目","region:mouth":"口" };
  const noGuides=[...new Set(missing.map(d=>d.guide))]
    .filter(g=>!(state.parts||[]).some(p=>p.name===g));
  if(noGuides.length===new Set(missing.map(d=>d.guide)).size)
    return{error:"目・口のガイド（"+noGuides.map(g=>guideNames[g]||g).join("・")
      +"）がまだありません。先に「🎯 ガイドを顔に合わせる」でマーカーを目と口に合わせて適用してから、もう一度押してね。"};
  const src=toCanvas(base.image),bc=partVisualCenter(base),bs=partVisualSize(base);
  const out=[],skipped=[];
  for(const def of missing){
   try{
    const guide=(state.parts||[]).find(p=>p.name===def.guide);
    if(!guide){skipped.push(def.label+"（ガイドなし）");continue;}
    const gc=partVisualCenter(guide),gs=partVisualSize(guide);
    // ガイド中心 -> 元画像正規化座標 (回転は無視、ガイド合わせ済み前提)
    const nx=0.5+(gc.x-bc.x)/Math.max(1,bs.w),ny=0.5+(gc.y-bc.y)/Math.max(1,bs.h);
    const rw=clamp(gs.w/Math.max(1,bs.w)*1.7,0.03,0.6),rh=clamp(gs.h/Math.max(1,bs.h)*2.2,0.02,0.5);
    const sx=clamp(Math.round((nx-rw/2)*src.width),0,src.width-2),
          sy=clamp(Math.round((ny-rh/2)*src.height),0,src.height-2),
          sw=Math.max(2,Math.min(src.width-sx,Math.round(rw*src.width))),
          sh=Math.max(2,Math.min(src.height-sy,Math.round(rh*src.height)));
    const crop=document.createElement("canvas");crop.width=sw;crop.height=sh;
    const cx=crop.getContext("2d");cx.imageSmoothingEnabled=false;
    cx.drawImage(src,sx,sy,sw,sh,0,0,sw,sh);
    const img=cx.getImageData(0,0,sw,sh);
    let {mask,count,bbox}=buildClassMask(img.data,sw,sh,def.kind,def.classes);
    if(def.key==="mouth"&&bbox){/* 上唇/下唇は全体を1パーツとし口パク連動 */}
    if(!bbox||count<12){skipped.push(def.label+"（抽出できず）");continue;}
    // トリム + アルファ適用 (元色維持)
    const c=document.createElement("canvas");c.width=bbox.w;c.height=bbox.h;
    const ctx=c.getContext("2d"),od=ctx.createImageData(bbox.w,bbox.h);
    for(let y=0;y<bbox.h;y++)for(let x=0;x<bbox.w;x++){
      const si=((y+bbox.y)*sw+x+bbox.x),di=(y*bbox.w+x)*4;
      od.data[di]=img.data[si*4];od.data[di+1]=img.data[si*4+1];
      od.data[di+2]=img.data[si*4+2];od.data[di+3]=Math.min(img.data[si*4+3],mask[si]);}
    ctx.putImageData(od,0,0);
    const scaleX=bs.w/src.width,scaleY=bs.h/src.height;
    out.push({...def,canvas:c,count,
      x:bc.x-bs.w/2+(sx+bbox.x)*scaleX,y:bc.y-bs.h/2+(sy+bbox.y)*scaleY,
      width:bbox.w*scaleX,height:bbox.h*scaleY,dx:0,dy:0,scale:1,enabled:true});
   }catch(e){skipped.push(def.label+"（失敗: "+(e?.message||e)+"）");}
  }
  return{candidates:out,skipped};
}
export function applyCandidates(state,candidates){
  const chosen=candidates.filter(c=>c.enabled);
  if(!chosen.length)return 0;
  recordHistory(state);let made=0;
  // Undo分離 (v8800): createPart が生成ごとに履歴を積むため、そのままだと
  // Undo 1回ではカテゴリ等の後付けだけが戻りパーツが残る。適用中の
  // 中間履歴を畳んで「適用前→適用後」の1件にし、一括完成の履歴と分ける。
  const preHistLen=Array.isArray(state.history)?state.history.length:0;
  for(const c of chosen){
    if(missingDefs(state).every(d=>d.key!==c.key))continue; // 重複防止
    const w=c.width*c.scale,h=c.height*c.scale;
    const p=createPart(state,{name:c.name,image:c.canvas,
      x:c.x+c.dx-(w-c.width)/2,y:c.y+c.dy-(h-c.height)/2,width:w,height:h});
    p.category=c.cat;p.autoGenerated="stage2";p.stage2Key=c.key;
    if(c.cat==="口"){p.anchorX=0.5;p.anchorY=0.15;} // 上唇アンカーで口パク連動
    made++;}
  if(Array.isArray(state.history)&&state.history.length>preHistLen){
    state.history.length=preHistLen;
    state.historyIndex=preHistLen-1;
  }
  recordHistory(state);state.refreshPartList?.();state.requestRender?.();
  return made;
}
// 必ず見えるフィードバック (トーストが見えない環境でも無反応にしない)
function stage2Busy(text){
  let el=document.getElementById("stage2Busy");
  if(!el){el=document.createElement("div");el.id="stage2Busy";
    el.style.cssText="position:fixed;left:50%;bottom:96px;transform:translateX(-50%);"
      +"z-index:2147483647;background:#333;color:#fff;padding:12px 18px;border-radius:999px;"
      +"font-size:15px;box-shadow:0 4px 16px rgba(0,0,0,.35);pointer-events:none;max-width:92vw;text-align:center";
    document.body.appendChild(el);}
  el.textContent=text;el.style.display="block";
  return()=>{el.style.display="none";};
}
function stage2Message(title,body){
  const modal=document.createElement("div");modal.className="feature-modal";
  modal.style.zIndex="2147483646";
  modal.innerHTML=`<div class="feature-modal-card" style="max-height:88dvh;overflow:auto">
    <h2>${title}</h2><p class="feature-note" style="white-space:pre-wrap"></p>
    <div style="display:flex;gap:8px;padding:8px 0">
      <button type="button" class="feature-close" style="flex:1;color:#333;min-height:48px">閉じる</button>
    </div></div>`;
  modal.querySelector(".feature-note").textContent=body;
  modal.querySelector(".feature-close").addEventListener("click",()=>modal.remove());
  document.body.appendChild(modal);
}
let stage2Running=false;
export function openStage2Modal(state,toast){
  if(stage2Running){toast?.("解析中です。少し待ってね");return;}
  stage2Running=true;
  const done=stage2Busy("👁 目・口を解析中…");
  toast?.("目・口を解析中…");
  // 先に「解析中」を描画してから重い抽出を始める (押した瞬間に反応させる)
  setTimeout(()=>{
   try{
    const {candidates,skipped,error}=buildCandidates(state);
    done();
    if(error){stage2Message("👁 目・口を画像から生成",error);return;}
    if(!candidates.length){
      stage2Message("👁 目・口を画像から生成",
        "生成できる候補がありませんでした。"
        +(skipped?.length?"\n\n理由:\n・"+skipped.join("\n・"):"")
        +"\n\n🎯ガイドのマーカーが実際の目・口に合っているか確認して、もう一度試してね。");
      return;}
    showStage2Preview(state,toast,candidates,skipped);
   }catch(e){
    done();
    stage2Message("👁 目・口を画像から生成",
      "解析でエラーが出ました。元の状態は変わっていません。\n\n理由: "+(e?.message||e)
      +"\n\nもう一度押すか、🎯ガイドを合わせ直してから試してね。");
   }finally{stage2Running=false;}
  },30);
}
function showStage2Preview(state,toast,candidates,skipped){
  const modal=document.createElement("div");modal.className="feature-modal";
  modal.style.zIndex="2147483645"; // ワンタップ完了モーダルの上に出す (v8800)
  modal.innerHTML=`<div class="feature-modal-card" style="max-height:88dvh;overflow:auto">
    <h2>👁 目・口を画像から生成</h2>
    <p class="feature-note">元画像から抽出した候補です。使うものだけ選んで、位置・大きさを調整してね。キャンセルでは何も変わりません。${skipped.length?"抽出できなかった: "+skipped.join("、"):""}</p>
    <div class="stage2-list"></div>
    <div style="display:flex;gap:8px;position:sticky;bottom:0;background:inherit;padding:8px 0">
      <button type="button" class="feature-close" style="flex:1;color:#333">キャンセル</button>
      <button type="button" class="feature-apply" style="flex:1;color:#333">選んだ候補を生成</button></div></div>`;
  document.body.appendChild(modal);
  const list=modal.querySelector(".stage2-list");
  for(const c of candidates){
    const row=document.createElement("div");
    row.style.cssText="border:1px solid #f3c6d8;border-radius:12px;padding:8px;margin:8px 0";
    const thumb=c.canvas.toDataURL();
    row.innerHTML=`<label style="display:flex;gap:8px;align-items:center">
      <input type="checkbox" checked style="width:26px;height:26px">
      <img alt="" src="${thumb}" style="width:150px;height:100px;object-fit:contain;border-radius:8px;background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/20px 20px">
      <span>${c.label}<br><small>${c.canvas.width}×${c.canvas.height}px・元画素そのまま</small></span></label>
      <label>横 <input type="range" min="-40" max="40" value="0" data-k="dx" style="width:70%"></label><br>
      <label>縦 <input type="range" min="-40" max="40" value="0" data-k="dy" style="width:70%"></label><br>
      <label>大きさ <input type="range" min="60" max="160" value="100" data-k="scale" style="width:70%"></label>`;
    row.querySelector("input[type=checkbox]").addEventListener("change",e=>c.enabled=e.target.checked);
    row.querySelectorAll("input[type=range]").forEach(r=>r.addEventListener("input",()=>{
      c[r.dataset.k]=r.dataset.k==="scale"?Number(r.value)/100:Number(r.value);}));
    list.appendChild(row);}
  modal.querySelector(".feature-close").addEventListener("click",()=>modal.remove());
  modal.querySelector(".feature-apply").addEventListener("click",()=>{
    try{
      const n=applyCandidates(state,candidates);modal.remove();
      toast?.(n?`目・口パーツを${n}件生成しました（↶で戻せます）`:"生成しませんでした");
      if(!n)stage2Message("👁 目・口を画像から生成",
        "生成しませんでした（選んだ候補がなかったか、すでに同じパーツがあります）。");
    }catch(e){
      stage2Message("👁 目・口を画像から生成",
        "生成でエラーが出ました。\n\n理由: "+(e?.message||e));
    }});
}
