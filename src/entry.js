const SVG_NS="http://www.w3.org/2000/svg";
const shell=document.querySelector("#orbit-shell"),track=document.querySelector("#orbit-track"),dotsWrap=document.querySelector("#orbit-dots");
const moduleTypes=[
  {name:"撸了么",href:"./lulema.html",className:"lulema-module",kindLabel:"RHYTHM JOURNAL",description:"记录真实，看见自己的节奏",icon:"i-leaf"},
  {name:"记账",href:"./ledger.html",className:"ledger-module",kindLabel:"MONTHLY LEDGER",description:"每月收入与应还，一眼看清",icon:"i-ledger"}
];
const cardData=Array.from({length:10},(_,index)=>({...moduleTypes[index%2],number:index+1}));
const cardCount=cardData.length;
// 当前卡片在正中间，其余卡片向左右两侧退后堆叠；第 10 张之后循环接回第 1 张。
const stackLayout=[
  {x:0,y:18,z:80,scale:1.06,rotateY:0,opacity:1},
  {x:112,y:8,z:-10,scale:.9,rotateY:16,opacity:.94},
  {x:180,y:0,z:-42,scale:.82,rotateY:22,opacity:.78},
  {x:232,y:-5,z:-70,scale:.74,rotateY:27,opacity:.62},
  {x:270,y:-8,z:-94,scale:.67,rotateY:31,opacity:.47},
  {x:296,y:-10,z:-112,scale:.61,rotateY:34,opacity:.34}
];
const compactStackLayout=[
  {x:0,y:14,z:70,scale:1.02,rotateY:0,opacity:1},
  {x:64,y:6,z:-15,scale:.68,rotateY:14,opacity:.95},
  {x:102,y:0,z:-40,scale:.54,rotateY:20,opacity:.8},
  {x:126,y:-3,z:-64,scale:.45,rotateY:24,opacity:.65},
  {x:146,y:-5,z:-82,scale:.38,rotateY:27,opacity:.5},
  {x:153,y:-6,z:-96,scale:.32,rotateY:30,opacity:.36}
];
const svgIcon=id=>{const svg=document.createElementNS(SVG_NS,"svg"),use=document.createElementNS(SVG_NS,"use");use.setAttribute("href",`#${id}`);svg.append(use);return svg;};
const node=(tag,className,text="")=>{const element=document.createElement(tag);if(className)element.className=className;if(text)element.textContent=text;return element;};
const cards=cardData.map((item,index)=>{
  const card=node("a",`module-card ${item.className}`);
  card.href=item.href;card.dataset.index=String(index);card.draggable=false;card.setAttribute("aria-label",`第 ${item.number} 张卡片：${item.name}，${item.description}`);
  const icon=node("span","card-icon");icon.append(svgIcon(item.icon));
  const enter=node("span","card-enter","打开");enter.append(svgIcon("i-arrow"));
  card.append(node("span","card-number",String(item.number).padStart(2,"0")),icon,node("span","card-kind",item.kindLabel),node("strong","",item.name),node("span","card-desc",item.description),enter);
  track.append(card);return card;
});
const dots=cardData.map((item,index)=>{
  const dot=node("button");dot.type="button";dot.setAttribute("role","tab");dot.dataset.go=String(index);dot.setAttribute("aria-label",`选择第 ${item.number} 张卡片：${item.name}`);dotsWrap.append(dot);return dot;
});
let active=0,dragShiftX=0,pointer=null,suppressClick=false;
let wheelAccumulator=0,wheelLocked=false,wheelResetTimer=null,wheelUnlockTimer=null,wheelUnlockAt=0;
function scheduleWheelUnlock(delay){
  wheelUnlockAt=Math.max(wheelUnlockAt,performance.now()+delay);
  clearTimeout(wheelUnlockTimer);
  wheelUnlockTimer=setTimeout(()=>{wheelLocked=false;},Math.max(0,wheelUnlockAt-performance.now()));
}
function fitStage(){
  const compact=window.matchMedia("(max-width:760px)").matches,baseWidth=compact?390:720,baseHeight=260;
  const scale=Math.max(.2,Math.min(shell.clientHeight/baseHeight,shell.clientWidth/(compact?330:baseWidth)));
  shell.style.setProperty("--stage-w",`${baseWidth}px`);
  shell.style.setProperty("--stage-h",`${baseHeight}px`);
  shell.style.setProperty("--stage-scale",scale.toFixed(4));
}
function applyCardPositions(){
  const layouts=window.matchMedia("(max-width:760px)").matches?compactStackLayout:stackLayout;
  cards.forEach((card,index)=>{
    const slot=((index-active)%cardCount+cardCount)%cardCount,signed=slot<=5?slot:slot-cardCount,depth=Math.abs(signed),layout=layouts[depth],direction=Math.sign(signed);
    card.style.setProperty("--stack-x",`${layout.x*direction}px`);
    card.style.setProperty("--stack-y",`${layout.y}px`);
    card.style.setProperty("--stack-z",`${layout.z}px`);
    card.style.setProperty("--stack-scale",layout.scale);
    card.style.setProperty("--stack-rot-y",`${layout.rotateY*direction}deg`);
    card.style.setProperty("--card-opacity",layout.opacity);
    card.style.setProperty("--drag-shift-x",`${dragShiftX}px`);
    card.style.zIndex=String(100-slot*8);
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
  dragShiftX=0;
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
  pointer={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
  dragShiftX=0;suppressClick=false;shell.classList.add("dragging");
});
window.addEventListener("pointermove",event=>{
  if(!pointer||event.pointerId!==pointer.id)return;
  const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;
  if(Math.abs(dx)>5||Math.abs(dy)>5)pointer.moved=true;
  if(pointer.moved){
    const deltaX=Math.abs(dx)>Math.abs(dy)?dx:dy;
    dragShiftX=Math.max(-52,Math.min(52,deltaX*.36));
    applyCardPositions();
  }
});
window.addEventListener("pointerup",event=>{
  if(!pointer||event.pointerId!==pointer.id)return;
  const current=pointer,dx=event.clientX-current.x,dy=event.clientY-current.y;
  pointer=null;shell.classList.remove("dragging");dragShiftX=0;
  if(current.moved){suppressClick=true;setTimeout(()=>{suppressClick=false;},380);}
  const gesture=Math.abs(dx)>Math.abs(dy)?dx:dy;
  if(Math.abs(gesture)>36)rotate(gesture<0?1:-1);else render();
});
window.addEventListener("pointercancel",()=>{
  if(!pointer)return;
  pointer=null;dragShiftX=0;shell.classList.remove("dragging");render();
});
window.addEventListener("resize",()=>{fitStage();applyCardPositions();});
render();
fitStage();
if("ResizeObserver" in window)new ResizeObserver(()=>{fitStage();applyCardPositions();}).observe(shell);
if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js",{scope:"./"}).catch(()=>{});
