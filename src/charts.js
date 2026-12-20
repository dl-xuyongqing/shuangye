import {chartStatistics,resetIntervals} from "./model.js";

const VIEWS={
  yearly:{title:"每年冲动次数",column:"年份",next:"年份"},
  monthly:{title:"每月冲动次数",column:"月份",next:"月份"},
  weekly:{title:"月内每周冲动次数",column:"周段",next:"周段"},
  daily:{title:"每日冲动次数",column:"日期",next:null}
};
const pointStatus=(point,today)=>point.future?"未到日期":!point.tracked?"未纳入统计":point.end>today?"统计至今天":"已统计";
const pointCount=point=>point.future?"—":`${point.count} 次“冲动了”`;
const pointText=(point,today)=>`${point.label} · ${pointCount(point)}${pointStatus(point,today)==="已统计"?"":` · ${pointStatus(point,today)}`}`;

const pad2=value=>String(value).padStart(2,"0");
function dateTimeLabel(value) {
  const date=new Date(value);
  return `${date.getFullYear()}-${pad2(date.getMonth()+1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
const hourValue=hours=>String(+Number(hours).toFixed(2));
const hourText=hours=>`${hourValue(hours)}小时`;
const intervalPointText=point=>`${dateTimeLabel(point.occurredAt)} · 距离上次“冲动了” ${hourText(point.intervalHours)}（上次：${dateTimeLabel(point.previousOccurredAt)}）`;
function niceCeiling(value) {
  if(!Number.isFinite(value)||value<=1)return 1;
  const power=10**Math.floor(Math.log10(value)),normalized=value/power;
  return (normalized<=1?1:normalized<=2?2:normalized<=2.5?2.5:normalized<=5?5:10)*power;
}

// 原生 SVG 支持离线查看，点击年份、月份和周段可逐层下钻。
function drawChart(points,{type,label,description,dimension,today}) {
  const svg=document.querySelector("#statistics-chart"),plot=document.querySelector("#chart-plot");
  const width=Math.max(240,Math.round(plot.getBoundingClientRect().width)||600,points.length>12?points.length*40+54:0);
  const height=260,left=34,right=20,top=28,bottom=dimension==="weekly"?54:36;
  const plotWidth=width-left-right,plotHeight=height-top-bottom,max=Math.max(1,...points.map(p=>p.count));
  const ceiling=max<=4?max:Math.ceil(max/5)*5,step=plotWidth/points.length,barWidth=Math.min(52,step*.62),color="#b18a6b";
  const ticks=[0,Math.ceil(ceiling/2),ceiling].filter((n,i,a)=>a.indexOf(n)===i);
  const position=(point,i)=>({x:left+step*(i+.5),y:top+plotHeight-point.count/ceiling*plotHeight});
  let content=`<title id="statistics-chart-title">${label}</title><desc id="statistics-chart-description">${description}</desc>`;
  for(const tick of ticks){const y=top+plotHeight-tick/ceiling*plotHeight;content+=`<path d="M${left} ${y}H${width-right}" class="chart-gridline"/><text x="${left-8}" y="${y+4}" text-anchor="end" class="chart-axis">${tick}</text>`;}
  if(type==="line") {
    let path="",connected=false;
    points.forEach((point,i)=>{if(!point.tracked){connected=false;return;}const {x,y}=position(point,i);path+=`${connected?"L":"M"}${x} ${y}`;connected=true;});
    content+=`<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" class="chart-line"/>`;
  }
  points.forEach((point,i)=>{
    const {x,y}=position(point,i),fill=!point.tracked?"#c7cebe":point.count?color:"#91a879",title=pointText(point,today);
    if(type==="line")content+=`<circle cx="${x}" cy="${y}" r="4" fill="${point.tracked?fill:"white"}" stroke="${fill}" stroke-width="1.5" class="chart-point"><title>${title}</title></circle>`;
    else {
      const barHeight=point.count/ceiling*plotHeight;
      content+=`<rect x="${x-barWidth/2}" y="${point.count?y:top+plotHeight-3}" width="${barWidth}" height="${point.count?barHeight:3}" rx="${Math.min(4,barWidth/2)}" fill="${fill}"><title>${title}</title></rect>`;
    }
    content+=`<text x="${x}" y="${y-10}" text-anchor="middle" class="chart-value">${point.future?"—":point.count}</text>`;
    content+=`<text x="${x}" y="${height-bottom+24}" text-anchor="middle" class="chart-axis">${point.axis}</text>`;
    if(dimension==="weekly")content+=`<text x="${x}" y="${height-10}" text-anchor="middle" class="chart-axis chart-week-dates">${Number(point.start.slice(-2))}–${Number(point.end.slice(-2))}日</text>`;
    const clickable=point.drilldown&&!point.future;
    content+=`<rect x="${left+step*i}" y="${top-20}" width="${step}" height="${height-top+20}" fill="transparent" data-chart-index="${i}" class="chart-hit${clickable?" chart-drillable":""}"${point.future?"":` tabindex="0"${clickable?' role="button"':""} aria-label="${title}${clickable?"，点击查看下一级":""}"`}><title>${title}</title></rect>`;
  });
  svg.setAttribute("viewBox",`0 0 ${width} ${height}`);svg.style.width=`${width}px`;svg.dataset.chartType=type;svg.innerHTML=content;
}

function drawIntervalChart(points) {
  const svg=document.querySelector("#interval-chart"),plot=document.querySelector("#interval-chart-plot");
  const containerWidth=Math.max(240,Math.round(plot.getBoundingClientRect().width)||320),height=260,left=34,right=20,top=28,bottom=44;
  if(!points.length) {
    svg.setAttribute("viewBox",`0 0 ${containerWidth} ${height}`);svg.style.width="100%";svg.dataset.intervalCount="0";
    svg.innerHTML=`<text x="${containerWidth/2}" y="${height/2-3}" text-anchor="middle" class="chart-axis">近七天至少记录两次“冲动了”后显示间隔</text><text x="${containerWidth/2}" y="${height/2+20}" text-anchor="middle" class="chart-axis">当前近七天还没有可统计的间隔</text>`;
    return;
  }
  const width=containerWidth,plotHeight=height-top-bottom;
  const maxHours=Math.max(...points.map(point=>point.intervalHours)),ceiling=niceCeiling(maxHours);
  const sidePadding=Math.min(52,Math.max(26,width*.14));
  const innerLeft=left+sidePadding,innerRight=width-right-sidePadding,innerWidth=Math.max(1,innerRight-innerLeft);
  const xAt=index=>points.length===1?(innerLeft+innerRight)/2:innerLeft+innerWidth*index/(points.length-1);
  const yAt=hours=>top+plotHeight-hours/ceiling*plotHeight;
  const coords=points.map((point,index)=>({x:xAt(index),y:yAt(point.intervalHours)}));
  const ticks=(ceiling<=5?[0,.5,1]:[0,.25,.5,.75,1]).map(ratio=>ratio*ceiling);
  const tickText=value=>value===0?"0":String(+value.toFixed(2));
  let content=`<title id="interval-chart-title">近七天冲动间隔趋势</title><desc id="interval-chart-description">X轴为冲动发生时间（年月日时分），Y轴为距离上次冲动的小时数</desc>`;
  for(const tick of ticks) {
    const y=yAt(tick);
    content+=`<path d="M${left} ${y}H${width-right}" class="chart-gridline"/><text x="${left-8}" y="${y+4}" text-anchor="end" class="chart-axis">${tickText(tick)}</text>`;
  }
  content+=`<path d="${coords.map((point,index)=>(index?"L":"M")+point.x+" "+point.y).join(" ")}" fill="none" stroke="#b18a6b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="chart-line"/>`;
  const labelEvery=Math.max(1,Math.ceil(points.length/Math.max(1,Math.floor(innerWidth/108)))),lastIndex=points.length-1;
  const showLabel=index=>index===0||index===lastIndex||(index%labelEvery===0&&lastIndex-index>labelEvery/2);
  const bounds=coords.map((coord,index)=>index===0?left:(coords[index-1].x+coord.x)/2);bounds.push(width-right);
  const radius=points.length>24?2.5:points.length>12?3.5:4.5;
  points.forEach((point,index)=>{
    const {x,y}=coords[index],detail=intervalPointText(point),title=`${dateTimeLabel(point.occurredAt)}，距离上次“冲动了” ${hourText(point.intervalHours)}`;
    content+=`<circle cx="${x}" cy="${y}" r="${radius}" fill="#fff" stroke="#b18a6b" stroke-width="2.2" class="chart-point"><title>${title}</title></circle>`;
    if(points.length<=8||showLabel(index))content+=`<text x="${x}" y="${Math.max(top-6,y-11)}" text-anchor="middle" class="chart-value">${hourValue(point.intervalHours)}</text>`;
    if(showLabel(index))content+=`<text x="${x}" y="${height-bottom+24}" text-anchor="middle" class="chart-axis">${dateTimeLabel(point.occurredAt)}</text>`;
    content+=`<rect x="${bounds[index]}" y="${top-22}" width="${Math.max(1,bounds[index+1]-bounds[index])}" height="${height-top+22}" fill="transparent" data-interval-index="${index}" class="chart-hit" tabindex="0" aria-label="${detail}"><title>${detail}</title></rect>`;
  });
  svg.setAttribute("viewBox",`0 0 ${width} ${height}`);svg.style.width=`${width}px`;svg.dataset.intervalCount=String(points.length);svg.innerHTML=content;
}

function renderBreadcrumbs(selection) {
  const {dimension,year,month,week}=selection,levels=[
    {dimension:"yearly",label:"全部年份"},{dimension:"monthly",label:`${year} 年`},
    {dimension:"weekly",label:`${month} 月`},{dimension:"daily",label:`第 ${week} 周`}
  ];
  const nav=document.querySelector("#chart-breadcrumbs");nav.replaceChildren();
  for(const level of levels){
    if(nav.children.length){const separator=document.createElement("span");separator.textContent="›";separator.setAttribute("aria-hidden","true");nav.append(separator);}
    const active=level.dimension===dimension,element=document.createElement(active?"span":"button");element.textContent=level.label;
    if(active){element.setAttribute("aria-current","page");element.tabIndex=-1;}else element.dataset.chartLevel=level.dimension;
    nav.append(element);if(active)break;
  }
  document.querySelector("#chart-back").hidden=dimension==="yearly";
}

export function renderCharts(state,today,selection={},type="bar") {
  const stats=chartStatistics(state,today,selection),{dimension,year,month,week}=stats.selection,view=VIEWS[dimension];
  const period=dimension==="yearly"?"全部年份":dimension==="monthly"?`${year} 年`:dimension==="weekly"?`${year} 年 ${month} 月`:`${year} 年 ${month} 月 · 第 ${week} 周`;
  const note=dimension==="weekly"||dimension==="daily"?"每月分为四个周段：1–7 日、8–14 日、15–21 日、22 日至月底。“冲动了”次数只累计所选月份内的记录，“忍住了”不计入次数。":"按自然年、自然月累计“冲动了”次数，每条“冲动了”记录计 1 次；“忍住了”不计入次数。";
  const instruction=view.next?`点击${view.next}的柱子或下方明细，查看下一级次数。`:"悬停或轻点某一天，查看当天“冲动了”次数。";
  document.querySelector("#chart-summary").textContent=`${period} · 共 ${stats.total} 次“冲动了” · 纳入统计 ${stats.trackedDays} 天`;
  for(const [key,count] of Object.entries(stats.counts))document.querySelector(`#count-${key}`).textContent=count;
  const yearSelect=document.querySelector("#chart-year");
  const years=[...new Set([...stats.years,year])].sort((a,b)=>b-a),yearKey=years.join(",");
  if(yearSelect.dataset.options!==yearKey){yearSelect.replaceChildren(...years.map(year=>new Option(`${year} 年`,String(year))));yearSelect.dataset.options=yearKey;}yearSelect.value=String(year);
  const monthSelect=document.querySelector("#chart-month");
  if(!monthSelect.options.length)monthSelect.replaceChildren(...Array.from({length:12},(_,i)=>new Option(`${i+1} 月`,String(i+1))));
  for(const option of monthSelect.options)option.disabled=`${year}-${String(option.value).padStart(2,"0")}-01`>today;
  monthSelect.value=String(month);document.querySelector("#chart-month-field").hidden=dimension==="yearly";
  document.querySelector("#chart-title").textContent=view.title;
  document.querySelector("#chart-unit").textContent="单位：次";
  document.querySelector("#chart-caption").textContent=`${note} ${instruction} 首次记录之前不纳入统计，当前周期统计至今天，未来日期显示“—”。`;
  document.querySelector("#chart-data-label").textContent=`查看${view.title}明细${view.next?" / 继续下钻":""}`;
  document.querySelector("#chart-data-dimension").textContent=view.column;
  document.querySelectorAll("#chart-dimension [data-dimension]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.dimension===dimension)));
  document.querySelectorAll("#chart-type [data-chart-type]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.chartType===type)));
  renderBreadcrumbs(stats.selection);
  drawChart(stats.points,{type,label:`${period}${view.title}，总计 ${stats.total} 次“冲动了”`,description:note,dimension,today});
  const svg=document.querySelector("#statistics-chart");
  const showPoint=event=>{const target=event.target.closest("[data-chart-index]");if(!target)return null;const point=stats.points[Number(target.dataset.chartIndex)];document.querySelector("#chart-point-detail").textContent=pointText(point,today);return point;};
  const drilldown=point=>{if(point?.drilldown&&!point.future)svg.dispatchEvent(new CustomEvent("chart-drilldown",{bubbles:true,detail:point.drilldown}));};
  const activatePoint=event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();drilldown(showPoint(event));}};
  svg.onpointermove=showPoint;svg.onclick=event=>drilldown(showPoint(event));
  svg.querySelectorAll("[data-chart-index]").forEach(el=>{el.addEventListener("focusin",showPoint);el.addEventListener("keydown",activatePoint);});
  document.querySelector("#chart-point-detail").textContent=instruction;
  const body=document.querySelector("#chart-data");body.replaceChildren();
  for(const point of stats.points){
    const row=document.createElement("tr"),labelCell=document.createElement("td");
    if(point.drilldown&&!point.future){const button=document.createElement("button");button.className="text-button";button.textContent=point.label;button.setAttribute("aria-label",`${point.label}，${pointCount(point)}，查看下一级`);button.onclick=()=>drilldown(point);labelCell.append(button);}else labelCell.textContent=point.label;
    row.append(labelCell);
    for(const value of [pointCount(point),pointStatus(point,today)]){const cell=document.createElement("td");cell.textContent=value;row.append(cell);}body.append(row);
  }

  const now=Date.now(),sevenDaysAgo=now-7*86400000;
  const intervalPoints=resetIntervals(state,today,now).intervals.filter(point=>{
    const occurredAt=Date.parse(point.occurredAt);
    return occurredAt>=sevenDaysAgo&&occurredAt<=now;
  });
  const intervalInstruction=intervalPoints.length?"悬停、轻点或聚焦折线上的点，查看该次与上次“冲动了”的间隔。":"近七天还没有可统计的间隔。";
  document.querySelector("#interval-point-detail").textContent=intervalInstruction;
  document.querySelector("#interval-caption").textContent=`近七天：${dateTimeLabel(sevenDaysAgo)} 至 ${dateTimeLabel(now)}。X 轴为发生时间（年-月-日 时:分），Y 轴为距离上次“冲动了”的小时数；第一条记录没有“上一次”，不计入。此图固定显示近七天，不受上方统计范围影响。`;
  drawIntervalChart(intervalPoints);
  const intervalSvg=document.querySelector("#interval-chart");
  const showInterval=event=>{const target=event.target.closest("[data-interval-index]");if(!target)return null;const point=intervalPoints[Number(target.dataset.intervalIndex)];if(point)document.querySelector("#interval-point-detail").textContent=intervalPointText(point);return point;};
  intervalSvg.onpointermove=showInterval;intervalSvg.querySelectorAll("[data-interval-index]").forEach(el=>el.addEventListener("focusin",showInterval));
}
