import {ledgerHistory,categoryHistory,sortedCategories,ledgerMonthLabel,formatLedgerCents} from "./ledger-model.js";

const SVG_NS="http://www.w3.org/2000/svg";
const KIND_SHORT={income:"收入",repayment:"支出"};

function money(cents){return cents<0?`-¥${formatLedgerCents(-cents)}`:`¥${formatLedgerCents(cents)}`;}
function axisMoney(cents){
  const sign=cents<0?"-":"",yuan=Math.abs(cents)/100;
  if(yuan>=10000)return `${sign}${Number((yuan/10000).toFixed(1))}万`;
  if(yuan>=1000)return `${sign}${Number((yuan/1000).toFixed(1))}k`;
  if(yuan>=10||Number.isInteger(yuan))return `${sign}${Math.round(yuan)}`;
  return `${sign}${Number(yuan.toFixed(2))}`;
}
function niceStep(value){
  const power=10**Math.floor(Math.log10(value)),fraction=value/power;
  const nice=fraction<=1?1:fraction<=2?2:fraction<=2.5?2.5:fraction<=5?5:10;
  return nice*power;
}
// 金额坐标轴同时容纳负结余和正收入，刻度取整，避免 0 附近被截断。
export function createTrendScale(values,targetTicks=4){
  const finite=values.filter(value=>typeof value==="number"&&Number.isFinite(value));
  const minValue=Math.min(0,...finite),maxValue=Math.max(0,...finite);
  if(minValue===0&&maxValue===0)return {min:0,max:1,step:.5,ticks:[0,.5,1]};
  const step=niceStep((maxValue-minValue)/Math.max(1,targetTicks));
  const min=Number((Math.floor(minValue/step)*step).toPrecision(12)),max=Number((Math.ceil(maxValue/step)*step).toPrecision(12));
  const ticks=[];
  for(let index=0;index<24;index++){
    const value=Number((min+index*step).toPrecision(12));
    if(value>max+step*1e-9)break;
    ticks.push(value);
  }
  if(ticks.at(-1)<max-step*1e-9)ticks.push(max);
  return {min,max,step:Number(step.toPrecision(12)),ticks};
}
function escapeAttribute(value){return String(value).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");}
function el(tag,className="",text=""){const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node;}
function emptyBox(text,{action=false}={}){
  const box=el("div","empty-state");box.append(el("span","",text));
  if(action){const button=el("button","text-button","添加分类");button.type="button";button.dataset.openCategories="";button.dataset.kind="income";box.append(document.createElement("br"),button);}
  return box;
}
function totalReading(item){
  const savings=item.savingsTotal>0?`（其中储蓄 ${money(item.savingsTotal)}）`:"";
  return `${ledgerMonthLabel(item.month)} · 收入 ${item.incomeTotal===null?"未录入":money(item.incomeTotal)} · 支出 ${item.repaymentTotal===null?"未录入":`${money(item.repaymentTotal)}${savings}`} · 结余 ${item.balanceCents===null?"未录入":money(item.balanceCents)}`;
}
function categoryReading(item){
  return `${ledgerMonthLabel(item.month)} · ${item.amountCents===null?"未录入":`${money(item.amountCents)}${item.isSavings?"（储蓄，不扣减支出）":""}`}`;
}

// 合计组合图：每月收入、支出（含储蓄分段）分组柱状，叠加结余折线；透明度较低的区域提供整月悬停/轻点读数。
function renderTotalChart(container,reading,history){
  const measured=Math.round(container.clientWidth)||760,width=Math.max(1,measured),compact=width<480;
  const height=compact?236:296,left=compact?38:54,right=compact?8:18,top=compact?20:24,bottom=compact?32:38;
  const plotWidth=width-left-right,plotHeight=height-top-bottom,step=plotWidth/history.length,zeroY=top+plotHeight;
  const values=[];
  for(const item of history){for(const value of [item.incomeTotal,item.repaymentTotal,item.balanceCents])if(value!==null)values.push(value);}
  const scale=createTrendScale(values,compact?3:4),y=value=>top+plotHeight-(value-scale.min)/(scale.max-scale.min)*plotHeight,zeroLine=y(0);
  const barWidth=Math.max(2.5,Math.min(15,step*.26)),barGap=Math.max(1.5,Math.min(3,step*.05));
  const monthX=index=>left+step*(index+.5);
  let markup=`<svg xmlns="${SVG_NS}" class="trend-total-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="近 12 个月每月收入合计、支出合计（含储蓄）与结余的组合图">`;
  for(const tick of scale.ticks){
    const tickY=y(tick).toFixed(1);
    markup+=`<line x1="${left}" y1="${tickY}" x2="${width-right}" y2="${tickY}" class="trend-gridline${Math.abs(tick)<1e-9?" zero":""}"/><text x="${left-7}" y="${(Number(tickY)+3.5).toFixed(1)}" text-anchor="end" class="trend-axis-label">${axisMoney(tick)}</text>`;
  }
  history.forEach((item,index)=>{
    const center=monthX(index);
    const income=item.incomeTotal;
    if(income!==null){
      const barHeight=income===0?2:Math.max(3,zeroLine-y(income)),barY=zeroLine-barHeight;
      markup+=`<rect x="${(center-barGap/2-barWidth).toFixed(1)}" y="${barY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="${Math.min(3,barWidth/2).toFixed(1)}" class="trend-bar-income${income===0?" trend-bar-zero":""}"/>`;
    }
    const total=item.repaymentTotal;
    if(total===null)return;
    const x=(center+barGap/2).toFixed(1),savings=item.savingsTotal??0,expense=total-savings;
    if(total===0){
      markup+=`<rect x="${x}" y="${(zeroLine-2).toFixed(1)}" width="${barWidth.toFixed(1)}" height="2" rx="${Math.min(3,barWidth/2).toFixed(1)}" class="trend-bar-repayment trend-bar-zero"/>`;
      return;
    }
    const totalHeight=Math.max(3,zeroLine-y(total)),expenseHeight=expense<=0?0:Math.max(2,zeroLine-y(expense));
    if(expenseHeight>0)markup+=`<rect x="${x}" y="${(zeroLine-expenseHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${expenseHeight.toFixed(1)}" rx="${Math.min(3,barWidth/2).toFixed(1)}" class="trend-bar-repayment"/>`;
    if(savings>0){
      const savingsHeight=Math.max(2,totalHeight-expenseHeight),radius=expenseHeight>0?Math.min(3,barWidth/2):Math.min(3,barWidth/2);
      markup+=`<rect x="${x}" y="${(zeroLine-totalHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${savingsHeight.toFixed(1)}" rx="${radius.toFixed(1)}" class="trend-bar-savings"/>`;
    }
  });
  let current="",segments=[];
  history.forEach((item,index)=>{
    if(item.balanceCents===null){if(current){segments.push(current);current="";}return;}
    current+=`${current?"L":"M"}${monthX(index).toFixed(1)} ${y(item.balanceCents).toFixed(1)}`;
  });
  if(current)segments.push(current);
  markup+=segments.map(d=>`<path d="${d}" class="trend-balance-line"/>`).join("");
  history.forEach((item,index)=>{if(item.balanceCents!==null)markup+=`<circle cx="${monthX(index).toFixed(1)}" cy="${y(item.balanceCents).toFixed(1)}" r="${compact?3:3.5}" class="trend-balance-point"/>`;});
  history.forEach((item,index)=>{
    if(compact&&(history.length-1-index)%2!==0)return;
    markup+=`<text x="${monthX(index).toFixed(1)}" y="${height-10}" text-anchor="middle" class="trend-month-label">${Number(item.month.slice(5))}月</text>`;
  });
  history.forEach((item,index)=>{
    markup+=`<rect x="${(left+step*index).toFixed(1)}" y="${top-8}" width="${step.toFixed(1)}" height="${plotHeight+bottom+8}" class="trend-total-hit" data-trend-total-index="${index}" tabindex="0" aria-label="${escapeAttribute(totalReading(item))}"/>`;
  });
  markup+="</svg>";
  container.innerHTML=markup;
  reading.textContent=totalReading(history.at(-1));
  const svg=container.querySelector("svg");
  const showMonth=event=>{const target=event.target.closest("[data-trend-total-index]");if(!target)return;const item=history[Number(target.dataset.trendTotalIndex)];if(item)reading.textContent=totalReading(item);};
  for(const type of ["pointermove","pointerdown","focusin","click"])svg.addEventListener(type,showMonth);
}

// 分类小图：12 个月等宽排布，未录入显示为虚线短划，录入 0 元仍保留可见的零值标记。
function renderMiniChart(history,kind,type){
  const width=300,height=92,left=4,right=4,top=7,bottom=8,plotHeight=height-top-bottom,innerWidth=width-left-right,slot=innerWidth/history.length,baseline=top+plotHeight;
  const numeric=history.map(item=>item.amountCents).filter(value=>value!==null),max=Math.max(0,...numeric)||1;
  const monthX=index=>left+slot*(index+.5);
  let markup=`<svg xmlns="${SVG_NS}" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false"><line x1="${left}" y1="${baseline}" x2="${width-right}" y2="${baseline}" class="trend-mini-baseline"/>`;
  if(type==="line"){
    let current="",paths=[],savingsCurrent="",savingsSegments=[];
    history.forEach((item,index)=>{
      if(item.amountCents===null){if(current){paths.push(current);current="";}if(savingsCurrent){savingsSegments.push(savingsCurrent);savingsCurrent="";}return;}
      const x=monthX(index).toFixed(1);
      current+=`${current?"L":"M"}${x} ${(baseline-item.amountCents/max*plotHeight).toFixed(1)}`;
      if(kind==="repayment"&&item.savingsCents>0){const y=(baseline-item.savingsCents/max*plotHeight).toFixed(1);savingsCurrent+=`${savingsCurrent?"L":"M"}${x} ${y}`;}
      else if(savingsCurrent){savingsSegments.push(savingsCurrent);savingsCurrent="";}
    });
    if(current)paths.push(current);
    if(savingsCurrent)savingsSegments.push(savingsCurrent);
    markup+=paths.map(d=>`<path d="${d}" class="trend-mini-line ${kind}"/>`).join("");
    markup+=savingsSegments.map(d=>`<path d="${d}" class="trend-mini-line savings"/>`).join("");
    history.forEach((item,index)=>{if(item.amountCents!==null)markup+=`<circle cx="${monthX(index).toFixed(1)}" cy="${(baseline-item.amountCents/max*plotHeight).toFixed(1)}" r="2.5" class="trend-mini-point ${kind}"/>`;});
    history.forEach((item,index)=>{if(item.amountCents===null)markup+=`<line x1="${(monthX(index)-2.5).toFixed(1)}" y1="${baseline}" x2="${(monthX(index)+2.5).toFixed(1)}" y2="${baseline}" class="trend-mini-missing"/>`;});
  }else{
    const barWidth=Math.min(14,slot*.54);
    history.forEach((item,index)=>{
      const center=monthX(index);
      if(item.amountCents===null){markup+=`<line x1="${(center-2.5).toFixed(1)}" y1="${baseline}" x2="${(center+2.5).toFixed(1)}" y2="${baseline}" class="trend-mini-missing"/>`;return;}
      const barHeight=item.amountCents===0?2:Math.max(4,item.amountCents/max*plotHeight);
      const savings=kind==="repayment"&&item.savingsCents>0?Math.max(2,item.savingsCents/max*plotHeight):0;
      const expenseHeight=Math.max(0,barHeight-savings);
      if(expenseHeight>0)markup+=`<rect x="${(center-barWidth/2).toFixed(1)}" y="${(baseline-expenseHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${expenseHeight.toFixed(1)}" rx="${Math.min(3,barWidth/2).toFixed(1)}" class="trend-mini-bar ${kind}${item.amountCents===0?" trend-bar-zero":""}"/>`;
      if(savings>0)markup+=`<rect x="${(center-barWidth/2).toFixed(1)}" y="${(baseline-barHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${savings.toFixed(1)}" rx="${Math.min(3,barWidth/2).toFixed(1)}" class="trend-mini-bar savings"/>`;
    });
  }
  history.forEach((item,index)=>{markup+=`<rect x="${(left+slot*index).toFixed(1)}" y="${top-2}" width="${slot.toFixed(1)}" height="${plotHeight+bottom+2}" data-mini-index="${index}" class="trend-mini-hit"/>`;});
  return `${markup}</svg>`;
}
function renderCategoryCard(category,items,month,type,selected){
  const card=el("article",`category-trend${selected?" selected":""}`);card.dataset.trendCategory=category.id;
  const head=el("div","trend-card-head"),title=el("div","trend-card-title");
  const dot=el("span",`trend-kind-dot ${category.kind}`);dot.setAttribute("aria-hidden","true");
  const name=el("strong","",category.name);name.title=category.name;
  title.append(dot,name,el("span",`trend-kind-tag ${category.kind}`,KIND_SHORT[category.kind]));
  const latest=items.at(-1),value=el("div","trend-card-value");
  value.append(el("small","",`${Number(month.slice(5))} 月`),el("strong",latest.amountCents===null?"missing":"",latest.amountCents===null?"未录入":money(latest.amountCents)));
  head.append(title,value);
  const mini=el("div","trend-mini");mini.innerHTML=renderMiniChart(items,category.kind,type);
  const reading=el("p","trend-card-reading",categoryReading(latest));
  const recorded=items.filter(item=>item.amountCents!==null),sum=recorded.reduce((total,item)=>total+item.amountCents,0),savingsSum=recorded.reduce((total,item)=>total+(item.savingsCents||0),0);
  const foot=el("div","trend-card-foot"),meta=el("span","trend-card-meta",recorded.length?`${recorded.length}/12 个月已录 · 已录合计 ${money(sum)}${savingsSum>0?`（其中储蓄 ${money(savingsSum)}）`:""}`:"近 12 个月暂无记录");
  const button=el("button","text-button trend-card-compare","同比 / 环比");button.type="button";button.dataset.trendCompare=category.id;button.setAttribute("aria-label",`在同比与环比中查看${category.name}`);button.setAttribute("aria-pressed",String(selected));
  foot.append(meta,button);
  const showMonth=event=>{const target=event.target.closest("[data-mini-index]");if(!target)return;const item=items[Number(target.dataset.miniIndex)];if(item)reading.textContent=categoryReading(item);};
  mini.addEventListener("pointermove",showMonth);mini.addEventListener("pointerdown",showMonth);
  card.append(head,mini,reading,foot);return card;
}

export function renderLedgerTrends({state,month,chartType="bar",selectedCategoryId=null}){
  const totalChart=document.querySelector("#trend-total-chart"),categoryTrends=document.querySelector("#category-trends"),reading=document.querySelector("#trend-total-reading"),categorySummary=document.querySelector("#trend-category-summary"),range=document.querySelector("#trend-range");
  if(!totalChart||!categoryTrends||!reading||!categorySummary||!range)return;
  const type=chartType==="line"?"line":"bar",history=ledgerHistory(state,month,12);
  const categories=[...sortedCategories(state,"income"),...sortedCategories(state,"repayment")];
  const categoryData=categories.map(category=>({category,history:categoryHistory(state,category.id,month,12)}));
  range.textContent=`${ledgerMonthLabel(history[0].month)} — ${ledgerMonthLabel(history.at(-1).month)}`;
  const recordedCategories=categoryData.filter(({history:items})=>items.some(item=>item.amountCents!==null)).length;
  categorySummary.textContent=`共 ${categories.length} 个分类 · ${recordedCategories} 个有记录`;
  categoryTrends.replaceChildren();
  if(categoryData.length){for(const {category,history:items} of categoryData)categoryTrends.append(renderCategoryCard(category,items,month,type,category.id===selectedCategoryId));}
  else categoryTrends.append(emptyBox("添加收入分类或支出分类后，这里会自动为每个分类生成一张 12 个月走势小图。",{action:true}));
  if(history.some(item=>item.incomeTotal!==null||item.repaymentTotal!==null))renderTotalChart(totalChart,reading,history);
  else{reading.textContent="";totalChart.replaceChildren(emptyBox("近 12 个月还没有金额记录，记下第一笔后会自动生成每月合计与结余走势。"));}
}
