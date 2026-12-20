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

const intervalDateFormatter=new Intl.DateTimeFormat("zh-CN",{year:"numeric",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
function fullDateTime(value) {return intervalDateFormatter.format(new Date(value));}
function shortDateTime(value) {
  const date=new Date(value);
  return `${date.getMonth()+1}/${String(date.getDate()).padStart(2,"0")} ${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
}
function formatDuration(hours) {
  if(hours===null||hours===undefined)return "—";
  const totalMinutes=Math.max(0,Math.round(hours*60)),days=Math.floor(totalMinutes/1440),remaining=totalMinutes%1440,hrs=Math.floor(remaining/60),minutes=remaining%60;
  if(days)return `${days}天${hrs?` ${hrs}小时`:""}${minutes?` ${minutes}分钟`:""}`;
  if(hrs)return `${hrs}小时${minutes?` ${minutes}分钟`:""}`;
  return `${minutes}分钟`;
}
function compactDuration(hours) {
  if(hours===null||hours===undefined)return "—";
  if(hours>=48)return `${+(hours/24).toFixed(1)}天`;
  if(hours>=1)return `${+hours.toFixed(1)}小时`;
  return `${Math.max(1,Math.round(hours*60))}分钟`;
}
function intervalChartValue(hours,useDays) {
  if(useDays){const days=hours/24;return days<0.1?`${Math.max(1,Math.round(hours*60))}分钟`:`${+days.toFixed(days<1?2:1)}天`;}
  if(hours<1)return `${Math.max(1,Math.round(hours*60))}分钟`;
  return `${+hours.toFixed(1)}小时`;
}
const intervalPointText=point=>`${fullDateTime(point.occurredAt)} · 距离上次“冲动了” ${formatDuration(point.intervalHours)}（上次：${fullDateTime(point.previousOccurredAt)}）`;
function niceCeiling(value) {
  if(!Number.isFinite(value)||value<=1)return 1;
  const power=10**Math.floor(Math.log10(value)),normalized=value/power;
  return (normalized<=1?1:normalized<=2?2:normalized<=5?5:10)*power;
}
function intervalRange({dimension,year,month,week}) {
  if(dimension==="yearly")return {start:null,end:null};
  if(dimension==="monthly")return {start:`${year}-01-01`,end:`${year}-12-31`};
  const monthKey=`${year}-${String(month).padStart(2,"0")}`,lastDay=new Date(year,month,0,12).getDate();
  if(dimension==="weekly")return {start:`${monthKey}-01`,end:`${monthKey}-${String(lastDay).padStart(2,"0")}`};
  const start=(week-1)*7+1,end=week===4?lastDay:week*7;
  return {start:`${monthKey}-${String(start).padStart(2,"0")}`,end:`${monthKey}-${String(end).padStart(2,"0")}`};
}

// 原生 SVG 支持离线查看，点击年份、月份和周段可逐层下钻。
function drawChart(points,{type,label,description,dimension,today}) {
  const svg=document.querySelector("#statistics-chart"),plot=document.querySelector("#chart-plot");
  const width=Math.max(280,Math.round(plot.getBoundingClientRect().width)||600,points.length>12?points.length*40+54:0);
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
  const containerWidth=Math.max(280,Math.round(plot.getBoundingClientRect().width)||600),height=260,left=46,right=24,top=28,bottom=48;
  if(!points.length) {
    svg.setAttribute("viewBox",`0 0 ${containerWidth} ${height}`);svg.style.width="100%";svg.dataset.intervalCount="0";
    svg.innerHTML=`<text x="${containerWidth/2}" y="${height/2-3}" text-anchor="middle" class="chart-axis interval-empty-title">至少记录两次“冲动了”后显示间隔</text><text x="${containerWidth/2}" y="${height/2+20}" text-anchor="middle" class="chart-axis interval-empty-copy">当前范围还没有可统计的间隔</text>`;
    return;
  }
  const width=Math.max(containerWidth,points.length===1?320:points.length*68+left+right+48),plotWidth=width-left-right,plotHeight=height-top-bottom;
  const maxHours=Math.max(...points.map(point=>point.intervalHours)),useDays=maxHours>=48,unit=useDays?24:1;
  const values=points.map(point=>point.intervalHours/unit),maxValue=Math.max(1,...values),ceiling=niceCeiling(maxValue);
  const innerLeft=left+24,innerRight=width-right-24;
  const xAt=index=>points.length===1?(innerLeft+innerRight)/2:innerLeft+(innerRight-innerLeft)*index/(points.length-1);
  const yAt=value=>top+plotHeight-value/ceiling*plotHeight;
  const coords=points.map((point,index)=>({x:xAt(index),y:yAt(values[index])}));
  const ticks=(ceiling<=2?[0,.5,1]:[0,.25,.5,.75,1]).map(ratio=>ratio*ceiling);
  const tickText=value=>value===0?"0":String(+value.toFixed(2));
  let content=`<title id="interval-chart-title">距上次“冲动了”的间隔趋势</title><desc id="interval-chart-description">每个点表示一次“冲动了”距离上一次“冲动了”的间隔时间</desc>`;
  for(const tick of ticks) {
    const y=yAt(tick);
    content+=`<path d="M${left} ${y}H${width-right}" class="chart-gridline"/><text x="${left-8}" y="${y+4}" text-anchor="end" class="chart-axis">${tickText(tick)}</text>`;
  }
  content+=`<path d="${coords.map((point,index)=>(index?"L":"M")+point.x+" "+point.y).join(" ")}" fill="none" stroke="#b18a6b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="interval-line"/>`;
  const labelEvery=Math.max(1,Math.ceil(points.length/Math.max(1,Math.floor(plotWidth/84)))),lastIndex=points.length-1;
  const showLabel=index=>index===0||index===lastIndex||(index%labelEvery===0&&lastIndex-index>labelEvery/2);
  const bounds=coords.map((coord,index)=>index===0?left:(coords[index-1].x+coord.x)/2);bounds.push(width-right);
  points.forEach((point,index)=>{
    const {x,y}=coords[index],detail=intervalPointText(point),title=`${fullDateTime(point.occurredAt)}，距离上次“冲动了” ${formatDuration(point.intervalHours)}`;
    content+=`<circle cx="${x}" cy="${y}" r="4.5" fill="#fff" stroke="#b18a6b" stroke-width="2.2" class="interval-point"><title>${title}</title></circle>`;
    if(showLabel(index)){
      content+=`<text x="${x}" y="${Math.max(top-6,y-11)}" text-anchor="middle" class="chart-value interval-value">${intervalChartValue(point.intervalHours,useDays)}</text>`;
      content+=`<text x="${x}" y="${height-bottom+22}" text-anchor="middle" class="chart-axis">${shortDateTime(point.occurredAt).split(" ")[0]}</text>`;
      content+=`<text x="${x}" y="${height-bottom+38}" text-anchor="middle" class="chart-axis chart-week-dates">${shortDateTime(point.occurredAt).split(" ")[1]}</text>`;
    }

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

  const intervalInfo=resetIntervals(state,today),range=intervalRange(stats.selection);
  const intervalPoints=intervalInfo.intervals.filter(point=>(!range.start||point.date>=range.start)&&(!range.end||point.date<=range.end));
  const averageHours=intervalPoints.length?intervalPoints.reduce((sum,point)=>sum+point.intervalHours,0)/intervalPoints.length:null;
  const longestHours=intervalPoints.length?intervalPoints.reduce((max,point)=>Math.max(max,point.intervalHours),0):null;
  const latestHours=intervalPoints.length?intervalPoints.at(-1).intervalHours:null;
  document.querySelector("#interval-summary").textContent=`${period} · ${intervalPoints.length} 个已完成间隔`;
  document.querySelector("#interval-count").textContent=String(intervalPoints.length);
  document.querySelector("#interval-latest").textContent=compactDuration(latestHours);
  document.querySelector("#interval-average").textContent=compactDuration(averageHours);
  document.querySelector("#interval-longest").textContent=compactDuration(longestHours);
  document.querySelector("#interval-unit").textContent=`单位：${longestHours!==null&&longestHours>=48?"天":"小时"}`;
  const intervalInstruction=intervalPoints.length?"悬停或轻点折线上的点，查看该次与上次“冲动了”的间隔。":"当前范围还没有可统计的间隔。";
  document.querySelector("#interval-point-detail").textContent=intervalInstruction;
  document.querySelector("#interval-caption").textContent=`当前范围：${period}。每个点代表一条“冲动了”记录距上一条“冲动了”的间隔；第一条记录没有“上一次”，不计入间隔。图表随上方统计范围联动；当前尚未结束的等待仍显示在“节奏蓄能站”。`;
  drawIntervalChart(intervalPoints);
  const intervalSvg=document.querySelector("#interval-chart");
  const showInterval=event=>{const target=event.target.closest("[data-interval-index]");if(!target)return null;const point=intervalPoints[Number(target.dataset.intervalIndex)];if(point)document.querySelector("#interval-point-detail").textContent=intervalPointText(point);return point;};
  intervalSvg.onpointermove=showInterval;intervalSvg.querySelectorAll("[data-interval-index]").forEach(el=>el.addEventListener("focusin",showInterval));
  const intervalBody=document.querySelector("#interval-data");intervalBody.replaceChildren();
  if(!intervalPoints.length){
    const row=document.createElement("tr"),cell=document.createElement("td");cell.colSpan=3;cell.textContent="当前范围还没有可统计的间隔。";row.append(cell);intervalBody.append(row);
  }else for(const point of intervalPoints){
    const row=document.createElement("tr");
    for(const value of [fullDateTime(point.occurredAt),formatDuration(point.intervalHours),fullDateTime(point.previousOccurredAt)]){const cell=document.createElement("td");cell.textContent=value;row.append(cell);}
    intervalBody.append(row);
  }
}
