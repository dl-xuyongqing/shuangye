const SVG_NS="http://www.w3.org/2000/svg";
const shell=document.querySelector("#orbit-shell"),track=document.querySelector("#orbit-track"),dotsWrap=document.querySelector("#orbit-dots");
const moduleTypes=[
  {name:"严于律己",href:"./lulema.html",className:"lulema-module",kindLabel:"SELF-DISCIPLINE",description:"记录真实，看见自己的节奏",icon:"i-leaf",art:"./assets/entry-rhythm.svg"},
  {name:"记账",href:"./ledger.html",className:"ledger-module",kindLabel:"MONTHLY LEDGER",description:"每月收入与支出，一眼看清",icon:"i-ledger",art:"./assets/entry-ledger.svg"}
];
const cardData=Array.from({length:10},(_,index)=>({...moduleTypes[index%2],number:index+1}));
const cardCount=cardData.length;
// 电脑端采用向右展开的 3D 封面堆叠；手机端把同一组卡片改为上下堆叠，避免横向挤压。
const coverflowLayout=[
  {x:0,y:0,z:0,scale:1,rotateY:0,opacity:1},
  {x:210,y:2,z:-115,scale:.84,rotateY:-18,opacity:.78},
  {x:420,y:4,z:-230,scale:.8,rotateY:-36,opacity:.56},
  {x:630,y:6,z:-345,scale:.76,rotateY:-54,opacity:.42},
  {x:840,y:8,z:-460,scale:.72,rotateY:-72,opacity:0}
];
const verticalStackLayout=[
  {x:0,y:0,z:80,scale:1,rotateX:0,opacity:1},
  {x:0,y:105,z:-16,scale:.89,rotateX:8,opacity:.94},
  {x:0,y:176,z:-42,scale:.78,rotateX:11,opacity:.76},
  {x:0,y:230,z:-70,scale:.67,rotateX:14,opacity:.58},
  {x:0,y:270,z:-94,scale:.58,rotateX:16,opacity:.40},
  {x:0,y:302,z:-112,scale:.5,rotateX:18,opacity:.28}
];
const isVertical=()=>window.matchMedia("(max-width:760px)").matches;
const svgIcon=id=>{const svg=document.createElementNS(SVG_NS,"svg"),use=document.createElementNS(SVG_NS,"use");use.setAttribute("href",`#${id}`);svg.append(use);return svg;};
const node=(tag,className,text="")=>{const element=document.createElement(tag);if(className)element.className=className;if(text)element.textContent=text;return element;};
const cards=cardData.map((item,index)=>{
  const card=node("a",`module-card ${item.className}`);
  card.href=item.href;card.dataset.index=String(index);card.draggable=false;card.setAttribute("aria-label",`第 ${item.number} 张卡片：${item.name}，${item.description}`);
  const art=node("img","card-art");art.src=item.art;art.alt="";art.draggable=false;art.decoding="async";art.setAttribute("aria-hidden","true");
  const icon=node("span","card-icon");icon.append(svgIcon(item.icon));
  const enter=node("span","card-enter","打开");enter.append(svgIcon("i-arrow"));
  card.append(art,node("span","card-number",String(item.number).padStart(2,"0")),icon,node("span","card-kind",item.kindLabel),node("strong","card-title",item.name),node("span","card-desc",item.description),enter);
  track.append(card);return card;
});
const dots=cardData.map((item,index)=>{
  const dot=node("button");dot.type="button";dot.setAttribute("role","tab");dot.dataset.go=String(index);dot.setAttribute("aria-label",`选择第 ${item.number} 张卡片：${item.name}`);dotsWrap.append(dot);return dot;
});
let active=0,dragShift=0,pointer=null,suppressClick=false;
let wheelAccumulator=0,wheelLocked=false,wheelResetTimer=null,wheelUnlockTimer=null,wheelUnlockAt=0;
function scheduleWheelUnlock(delay){
  wheelUnlockAt=Math.max(wheelUnlockAt,performance.now()+delay);
  clearTimeout(wheelUnlockTimer);
  wheelUnlockTimer=setTimeout(()=>{wheelLocked=false;},Math.max(0,wheelUnlockAt-performance.now()));
}
function fitStage(){
  const vertical=isVertical(),stageWidth=vertical?390:1120,stageHeight=vertical?704:480;
  const scale=Math.max(.2,Math.min(shell.clientHeight/stageHeight,shell.clientWidth/stageWidth));
  const fanShiftX=vertical?0:-211*scale;
  shell.style.setProperty("--stage-w",`${stageWidth}px`);
  shell.style.setProperty("--stage-h",`${stageHeight}px`);
  shell.style.setProperty("--stage-scale",scale.toFixed(4));
  shell.style.setProperty("--fan-shift-x",`${fanShiftX.toFixed(1)}px`);
  shell.dataset.layout=vertical?"vertical":"coverflow";
  shell.setAttribute("aria-roledescription",vertical?"10 张卡片的 3D 竖向堆叠轮播":"10 张卡片的 3D 封面堆叠轮播");
  const hint=document.querySelector("#entry-hint-text");
  if(hint)hint.textContent=vertical?"10 张卡片首尾相连 · 上下拖动卡片或滚动切换":"10 张卡片首尾相连 · 左右拖动或上下滚动滚轮切换";
}
function applyCardPositions(){
  const vertical=isVertical();
  cards.forEach((card,index)=>{
    const slot=((index-active)%cardCount+cardCount)%cardCount;
    if(vertical){
      const signed=slot<=5?slot:slot-cardCount,depth=Math.abs(signed),layout=verticalStackLayout[depth],direction=Math.sign(signed);
      card.style.setProperty("--stack-x","0px");
      card.style.setProperty("--stack-y",`${layout.y*direction}px`);
      card.style.setProperty("--stack-z",`${layout.z}px`);
      card.style.setProperty("--stack-scale",layout.scale);
      card.style.setProperty("--stack-rot-x",`${-(layout.rotateX||0)*direction}deg`);
      card.style.setProperty("--stack-rot-y","0deg");
      card.style.setProperty("--card-opacity",layout.opacity);
      card.style.setProperty("--drag-shift-x","0px");
      card.style.setProperty("--drag-shift-y",`${dragShift}px`);
      card.style.zIndex=String(100-slot*8);
      card.dataset.depth=String(depth);
      card.inert=false;card.tabIndex=0;
    }else{
      const depth=Math.min(slot,coverflowLayout.length-1),layout=coverflowLayout[depth];
      card.style.setProperty("--stack-x",`${layout.x}px`);
      card.style.setProperty("--stack-y",`${layout.y}px`);
      card.style.setProperty("--stack-z",`${layout.z}px`);
      card.style.setProperty("--stack-scale",layout.scale);
      card.style.setProperty("--stack-rot-x","0deg");
      card.style.setProperty("--stack-rot-y",`${layout.rotateY}deg`);
      card.style.setProperty("--card-opacity",layout.opacity);
      card.style.setProperty("--drag-shift-x",`${dragShift}px`);
      card.style.setProperty("--drag-shift-y","0px");
      card.style.zIndex=String(100-slot*8);
      card.dataset.depth=String(slot);
      card.inert=slot>3;card.tabIndex=slot>3?-1:0;
    }
  });
}
function render(){
  cards.forEach((card,index)=>{
    const on=index===active;
    card.dataset.active=String(on);
    if(on)card.setAttribute("aria-current","true");else card.removeAttribute("aria-current");
  });
  dots.forEach((dot,index)=>dot.setAttribute("aria-selected",String(index===active)));
  const current=cardData[active];
  document.querySelector("#orbit-number").textContent=`${String(current.number).padStart(2,"0")} / ${cardCount}`;
  document.querySelector("#orbit-caption").textContent=current.name;
  applyCardPositions();
}
function rotate(steps){
  if(!steps)return;
  active=((active+steps)%cardCount+cardCount)%cardCount;
  dragShift=0;
  render();
}
function choose(index){
  const forward=(index-active+cardCount)%cardCount;
  if(!forward)return;
  rotate(forward<=cardCount/2?forward:forward-cardCount);
}
function openActive(){location.href=cards[active].href;}

cards.forEach((card,index)=>card.addEventListener("click",event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
  if(suppressClick){event.preventDefault();return;}
  event.preventDefault();
  if(index===active)openActive();else choose(index);
}));
dots.forEach(dot=>dot.addEventListener("click",()=>choose(Number(dot.dataset.go))));

shell.addEventListener("keydown",event=>{
  if(event.key==="ArrowDown"||event.key==="ArrowRight"){event.preventDefault();rotate(1);}
  else if(event.key==="ArrowUp"||event.key==="ArrowLeft"){event.preventDefault();rotate(-1);}
  else if(event.key==="Home"){event.preventDefault();choose(0);}
  else if(event.key==="End"){event.preventDefault();choose(cardCount-1);}
  else if(event.target===shell&&(event.key==="Enter"||event.key===" ")){event.preventDefault();openActive();}
});
shell.addEventListener("wheel",event=>{
  const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
  if(!delta)return;
  event.preventDefault();
  if(wheelLocked){scheduleWheelUnlock(190);return;}
  wheelAccumulator+=delta;
  clearTimeout(wheelResetTimer);
  wheelResetTimer=setTimeout(()=>{wheelAccumulator=0;},170);
  if(Math.abs(wheelAccumulator)>=40){
    const direction=wheelAccumulator>0?1:-1;
    wheelAccumulator=0;wheelLocked=true;rotate(direction);wheelUnlockAt=performance.now();scheduleWheelUnlock(560);
  }
},{passive:false});
shell.addEventListener("pointerdown",event=>{
  if(event.button!==undefined&&event.button!==0)return;
  pointer={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,vertical:isVertical()};
  dragShift=0;suppressClick=false;shell.classList.add("dragging");
});
window.addEventListener("pointermove",event=>{
  if(!pointer||event.pointerId!==pointer.id)return;
  const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;
  if(Math.abs(dx)>5||Math.abs(dy)>5)pointer.moved=true;
  if(pointer.moved){
    const delta=pointer.vertical?dy:(Math.abs(dx)>Math.abs(dy)?dx:dy);
    dragShift=Math.max(-56,Math.min(56,delta*(pointer.vertical?.46:.36)));
    applyCardPositions();
  }
});
window.addEventListener("pointerup",event=>{
  if(!pointer||event.pointerId!==pointer.id)return;
  const current=pointer,dx=event.clientX-current.x,dy=event.clientY-current.y;
  pointer=null;shell.classList.remove("dragging");dragShift=0;
  if(current.moved){suppressClick=true;setTimeout(()=>{suppressClick=false;},380);}
  const gesture=current.vertical?dy:(Math.abs(dx)>Math.abs(dy)?dx:dy);
  if(Math.abs(gesture)>36)rotate(gesture<0?1:-1);else render();
});
window.addEventListener("pointercancel",()=>{
  if(!pointer)return;
  pointer=null;dragShift=0;shell.classList.remove("dragging");render();
});
window.addEventListener("resize",()=>{fitStage();applyCardPositions();});
render();
fitStage();
applyCardPositions();
if("ResizeObserver" in window)new ResizeObserver(()=>{fitStage();applyCardPositions();}).observe(shell);
if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js",{scope:"./"}).catch(()=>{});
