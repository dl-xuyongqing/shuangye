import {LEDGER_FORMAT_VERSION,MAX_LEDGER_CATEGORIES,LEDGER_CATEGORY_KINDS,LEDGER_KEY_PATTERN,emptyLedgerState,isLedgerMonth,ledgerMonthLabel,shiftLedgerMonth,sortedCategories,addLedgerCategory,renameLedgerCategory,deleteLedgerCategory,entryFor,saveLedgerEntryBatch,deleteLedgerEntry,ledgerSummary,ledgerAnnualSummary,categoryComparison,categoryHistory,mergeLedgerStates,validateLedgerState,parseLedgerAmount,formatLedgerCents} from "./ledger-model.js";
import {renderLedgerTrends} from "./ledger-trends.js";
import {loadLedgerState,saveLedgerState,LEDGER_STATE_KEY,LEDGER_CLOUD_KEY,loadLedgerCloud,saveLedgerCloud} from "./ledger-storage.js";
import {loadCloud as loadLulemaCloud} from "./storage.js";
import {createSyncKey,normalizeApiUrl,dateKey} from "./model.js";
import {validateConnection} from "./cloud.js";
import {deriveLedgerKey,synchronizeLedger} from "./ledger-cloud.js";

const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const KIND_LABEL={income:"收入分类",repayment:"支出分类"};
const ENTRY_KIND_LABEL={income:"收入",repayment:"支出"};
let state=emptyLedgerState(),connection=null,storageBlocked=false;
try{state=loadLedgerState();}catch{storageBlocked=true;}
try{const saved=loadLedgerCloud();if(saved&&LEDGER_KEY_PATTERN.test(saved.key))connection={apiUrl:normalizeApiUrl(saved.apiUrl),key:saved.key};}catch{connection=null;}
let selectedMonth=localMonth(),compareCategoryId=null,trendChartType="bar",entryKind="income",categoryEditingId=null,categoryKind="income";
let entryDrafts={income:[],repayment:[]},entryRowSequence=0,entryDeleteId=null;
let syncRunning=false,syncAgain=false,syncTimer=null,toastTimer=null,lastSync=null,lastError="";

function localMonth(date=new Date()){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}`;}
function money(cents){return cents<0?`-¥${formatLedgerCents(-cents)}`:`¥${formatLedgerCents(cents)}`;}
function signedMoney(cents){return cents>0?`+${money(cents)}`:cents<0?`-${money(-cents)}`:money(0);}
function shortMoney(cents){const yuan=Math.abs(cents)/100;if(yuan>=10000)return `${(yuan/10000).toFixed(yuan>=100000?0:1)}万`;if(yuan>=1000)return `${(yuan/1000).toFixed(yuan>=10000?0:1)}k`;return `${Math.round(yuan)}`;}
function el(tag,className="",text=""){const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node;}
function toast(message,error=false){const node=$("#toast");node.textContent=message;node.classList.toggle("error",error);node.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.hidden=true,error?6500:3300);}
function showDialog(selector){const dialog=$(selector);if(!dialog.open)dialog.showModal();}
function hasLedgerChanged(local,remote){return Object.keys(local.categories).length!==Object.keys(remote.categories).length||Object.keys(local.entries).length!==Object.keys(remote.entries).length||Object.entries(local.categories).some(([id,item])=>item.mutationId!==remote.categories[id]?.mutationId)||Object.entries(local.entries).some(([id,item])=>item.mutationId!==remote.entries[id]?.mutationId);}
function commit(next,{quiet=false}={}){
  if(storageBlocked){toast("本机账本暂时无法读取。请保留浏览器中的原始数据并检查存储权限。",true);return false;}
  try{saveLedgerState(next);state=next;}catch{toast("浏览器未能保存账本，请检查存储空间或权限；这次修改未保存。",true);return false;}
  render();if(!quiet)scheduleSync();return true;
}

function render(){
  const summary=ledgerSummary(state,selectedMonth);
  $("#month-picker").value=selectedMonth;
  $("#summary-month-label").textContent=ledgerMonthLabel(selectedMonth);
  $("#income-total").textContent=money(summary.incomeTotal);$("#repayment-total").textContent=money(summary.repaymentTotal);$("#balance-total").textContent=money(summary.balanceCents);
  $("#income-note").textContent=`已录入 ${summary.incomeRecorded} / ${summary.income.length} 个分类`;
  $("#repayment-note").textContent=`已录入 ${summary.repaymentRecorded} / ${summary.repayment.length} 个分类${summary.savingsTotal>0?` · 储蓄 ${money(summary.savingsTotal)}`:""}`;
  $("#balance-note").textContent=summary.categories.length?"收入减去支出":"先添加分类，再记第一笔";
  const balanceCard=$("#balance-card");balanceCard.dataset.state=summary.balanceCents<0?"negative":summary.balanceCents>0?"positive":"";
  renderAnnual();renderSummary(summary);renderCompare();renderTrends();renderDetail(summary);renderCategoryList();renderCloud();
}
function renderAnnual(){
  const year=Number(selectedMonth.slice(0,4)),annual=ledgerAnnualSummary(state,year);
  $("#annual-year-label").textContent=`${year} 年`;
  $("#annual-income").textContent=money(annual.incomeTotal);
  $("#annual-income-note").textContent=`已录入 ${annual.incomeMonths} 个月`;
  $("#annual-expense").textContent=money(annual.expenseTotal);
  $("#annual-expense-note").textContent=annual.savingsTotal>0?`含储蓄 ${money(annual.savingsTotal)}（不扣减年度结余）`:"不含储蓄";
  $("#annual-balance").textContent=money(annual.balanceCents);
  $("#annual-balance-card").dataset.state=annual.balanceCents<0?"negative":annual.balanceCents>0?"positive":"";
}
function emptyState(text,{actionLabel=null,attributes=null,className=""}={}){
  const box=el("div",`empty-state ${className}`.trim());box.append(el("span","",text));
  if(actionLabel){const button=el("button","text-button",actionLabel);button.type="button";if(attributes)for(const [name,value] of Object.entries(attributes))button.setAttribute(name,value);box.append(document.createElement("br"),button);}
  return box;
}
function renderSummaryGroup(kind,title,items,total){
  const group=el("div",`summary-group ${kind}-group`),heading=el("div","group-heading"),titleWrap=el("div");
  titleWrap.append(el("span",`group-dot ${kind}`),el("h3","",title));heading.append(titleWrap,el("span","group-total",money(total)));group.append(heading);
  if(!items.length){
    group.append(emptyState(kind==="income"?"还没有收入分类。":"还没有支出分类。",{actionLabel:"添加分类",attributes:{"data-open-categories":"","data-kind":kind}}));
    return group;
  }
  const list=el("div","summary-list");
  for(const {category,entry,amountCents} of items){
    const row=el("button","summary-row");row.type="button";row.dataset.openEntry="";row.dataset.kind=kind;row.dataset.categoryId=category.id;
    const main=el("span","row-main");main.append(el("strong","",category.name));
    const share=entry&&total>0?Math.round(amountCents/total*100):0;
    const savings=kind==="repayment"&&entry?.isSavings;
    main.append(el("small","",entry?(savings?(total>0?`已录入 · 储蓄 · 占该组 ${share}%`:"已录入 · 储蓄"):(total>0?`已录入 · 占该组 ${share}%`:"已录入 · 本月合计为 0")):"本月未录入"));
    const valueWrap=el("span",`row-value${entry?"":" missing"}`);valueWrap.append(el("strong","",entry?money(amountCents):"未录入"));
    if(entry){const bar=el("i","row-bar"),fill=document.createElement("b");fill.style.width=`${share}%`;bar.append(fill);valueWrap.append(bar);}
    row.append(main,valueWrap);list.append(row);
  }
  group.append(list);return group;
}
function renderSummary(summary){
  const container=$("#summary-groups");container.replaceChildren();
  container.append(renderSummaryGroup("income","收入分类",summary.income,summary.incomeTotal));
  container.append(renderSummaryGroup("repayment","支出分类",summary.repayment,summary.repaymentTotal));
}
const trimmedCategoryText=value=>String(value??"").trim();
function existingEntryCategory(kind,name){const normalized=trimmedCategoryText(name);return normalized?sortedCategories(state,kind).find(category=>category.name===normalized)||null:null;}
function newEntryDraft(fields={}){return {key:`entry_row_${++entryRowSequence}`,categoryText:"",amountText:"",isSavings:false,originalEntryId:null,...fields};}
function ensureEntryDraft(kind){if(!entryDrafts[kind]?.length)entryDrafts[kind]=[newEntryDraft()];return entryDrafts[kind];}
function resetEntryDrafts(){entryDrafts={income:[],repayment:[]};entryDeleteId=null;}
function renderEntryKindTabs(){$$("#entry-kind-tabs [data-kind]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.kind===entryKind)));}
function renderEntryCategoryOptions(){
  const options=$("#entry-category-options");options.replaceChildren();
  // 下拉只展示分类名称，不附带本月已填金额。
  for(const category of sortedCategories(state,entryKind)){
    const option=document.createElement("option");option.value=category.name;options.append(option);
  }
}
function setEntryKind(kind){
  entryKind=LEDGER_CATEGORY_KINDS.includes(kind)?kind:"income";
  renderEntryKindTabs();ensureEntryDraft(entryKind);renderEntryRows();
}
function entryRowHint(draft){
  const name=trimmedCategoryText(draft.categoryText),kindText=entryKind==="income"?"收入":"支出";
  if(!name)return {text:"选择已有分类，或直接输入新分类名称",tone:""};
  const category=existingEntryCategory(entryKind,name),savingsNote=entryKind==="repayment"&&draft.isSavings?"，标记为储蓄（计入当月支出）":"";
  if(category)return {text:`已有分类，保存时会更新该分类本月金额${savingsNote}`,tone:"existing"};
  return {text:`将新增${kindText}分类“${name}”${savingsNote}`,tone:"new"};
}
function refreshEntryHints(){
  for(const row of $$("#entry-rows [data-entry-row]")){
    const draft=entryDrafts[entryKind].find(item=>item.key===row.dataset.entryRow),hint=row.querySelector("[data-entry-hint]");if(!draft||!hint)continue;
    const info=entryRowHint(draft);hint.textContent=info.text;hint.classList.toggle("error",info.tone==="error");hint.classList.toggle("new",info.tone==="new");hint.classList.toggle("existing",info.tone==="existing");
  }
  const count=entryDrafts[entryKind].filter(row=>trimmedCategoryText(row.categoryText)||row.amountText.trim()).length;
  $("#entry-submit-label").textContent=count?`保存 ${count} 笔`:"保存记录";
}
function syncEntryDeleteButton(){const row=entryDrafts[entryKind].find(item=>item.originalEntryId&&item.originalEntryId===entryDeleteId);$("#entry-delete").hidden=!row;}
function clearEntryRowError(row){
  if(!row)return;row.classList.remove("invalid");
  for(const input of row.querySelectorAll("[data-entry-category],[data-entry-amount]"))input.removeAttribute("aria-invalid");
}
function markEntryRowError(row,field,message){
  if(!row)return;row.classList.add("invalid");const input=row.querySelector(field==="category"?"[data-entry-category]":"[data-entry-amount]");if(input)input.setAttribute("aria-invalid","true");
  const hint=row.querySelector("[data-entry-hint]");if(hint){hint.textContent=message;hint.classList.remove("new","existing");hint.classList.add("error");}
}
function renderEntryRows(){
  const container=$("#entry-rows"),drafts=entryDrafts[entryKind];container.replaceChildren();renderEntryCategoryOptions();
  const batch=$(".entry-batch");if(batch)batch.dataset.kind=entryKind;
  drafts.forEach((draft,index)=>{
    const row=el("div","entry-row");row.dataset.entryRow=draft.key;
    const heading=el("div","entry-row-heading"),removeText=el("button","entry-row-remove-text","移除");heading.append(el("span","entry-row-title",`第 ${index+1} 笔`),removeText);
    removeText.type="button";removeText.dataset.removeEntryRow="";removeText.disabled=drafts.length<=1;

    const categoryField=el("label","entry-field entry-category-field"),categoryLabel=el("span","entry-field-label","分类"),categoryInput=document.createElement("input");
    categoryLabel.setAttribute("aria-hidden","true");categoryField.append(categoryLabel,categoryInput);
    categoryInput.type="text";categoryInput.className="entry-category-input";categoryInput.dataset.entryCategory="";categoryInput.value=draft.categoryText;
    categoryInput.placeholder="选择或输入新分类";categoryInput.autocomplete="off";categoryInput.spellcheck=false;categoryInput.maxLength=24;
    categoryInput.setAttribute("list","entry-category-options");categoryInput.setAttribute("aria-label",`第 ${index+1} 笔分类`);categoryInput.required=true;

    const amountField=el("label","entry-field entry-amount-field"),amountLabel=el("span","entry-field-label","金额（元）"),amountBox=el("div","entry-amount-box"),currency=el("span","entry-currency","¥"),amountInput=document.createElement("input");
    amountLabel.setAttribute("aria-hidden","true");amountField.append(amountLabel,amountBox);amountBox.append(currency,amountInput);
    amountInput.type="text";amountInput.inputMode="decimal";amountInput.autocomplete="off";amountInput.placeholder="0.00";amountInput.value=draft.amountText;
    amountInput.dataset.entryAmount="";amountInput.setAttribute("aria-label",`第 ${index+1} 笔金额（元）`);amountInput.required=true;

    let savingsField=null;
    if(entryKind==="repayment"){
      savingsField=el("label","entry-field entry-savings-field");
      const savingsLabel=el("span","entry-field-label","是否储蓄"),toggle=el("span","entry-savings-toggle"),checkbox=document.createElement("input"),track=el("span","entry-savings-track"),text=el("span","entry-savings-text",draft.isSavings?"是":"否");
      savingsLabel.setAttribute("aria-hidden","true");checkbox.type="checkbox";checkbox.className="entry-savings-input";checkbox.dataset.entrySavings="";checkbox.checked=Boolean(draft.isSavings);
      checkbox.setAttribute("role","switch");checkbox.setAttribute("aria-label",`第 ${index+1} 笔是否储蓄`);checkbox.title="选择“是”表示这笔是储蓄，计入当月支出";
      track.setAttribute("aria-hidden","true");toggle.append(checkbox,track,text);savingsField.append(savingsLabel,toggle);
    }

    const hint=el("small","entry-row-hint");hint.dataset.entryHint="";
    const actions=el("div","entry-row-actions"),add=el("button","entry-icon-button entry-add-row","+"),remove=el("button","entry-icon-button entry-remove-row","×");
    add.type=remove.type="button";add.dataset.addEntryRow="";remove.dataset.removeEntryRow="";remove.disabled=drafts.length<=1;
    add.title="在下面再加一行";add.setAttribute("aria-label",`在第 ${index+1} 笔后添加一行`);remove.title="移除这一行";remove.setAttribute("aria-label",`移除第 ${index+1} 笔`);
    const addLabel=el("span","entry-add-label","再加一笔");add.append(addLabel);actions.append(add,remove);
    row.append(heading,categoryField,amountField,...(savingsField?[savingsField]:[]),hint,actions);container.append(row);
  });
  refreshEntryHints();syncEntryDeleteButton();
}
function openEntry({kind=null,categoryId=null,id=null}={}){
  let entry=null;
  if(id){const found=state.entries[id];if(found&&!found.deleted){entry=found;categoryId=found.categoryId;kind=state.categories[categoryId]?.kind||null;}}
  if(!entry&&categoryId){const category=state.categories[categoryId];if(category&&!category.deleted){kind=category.kind;entry=entryFor(state,selectedMonth,categoryId);}}
  resetEntryDrafts();entryKind=LEDGER_CATEGORY_KINDS.includes(kind)?kind:"income";
  ensureEntryDraft(entryKind);
  if(categoryId){
    const category=state.categories[categoryId];
    if(category&&!category.deleted){
      const draft=entryDrafts[entryKind][0],amountText=entry?formatLedgerCents(entry.amountCents):"";
      draft.categoryText=category.name;draft.amountText=amountText;draft.isSavings=entry?.isSavings===true;draft.originalEntryId=entry?.id||null;
      if(entry)entryDeleteId=entry.id;
    }
  }
  $("#entry-dialog-title").textContent=entry?"批量修改本月金额":"记一笔";
  $("#entry-month-label").textContent=`${ledgerMonthLabel(selectedMonth)} · 可一次填写多笔，金额按元填写`;
  setEntryKind(entryKind);showDialog("#entry-dialog");
  setTimeout(()=>{const input=$("#entry-rows [data-entry-category]");if(input){input.focus();if(input.value)input.select();}},30);
}
function renderComparison(prefix,result,baseMonth){
  const card=$(`#${prefix}-card`);card.dataset.state=result.status;
  const value=$(`#${prefix}-value`),delta=$(`#${prefix}-delta`),note=$(`#${prefix}-note`);
  const baseName=ledgerMonthLabel(baseMonth);
  if(result.status==="current-missing"){value.textContent="—";delta.textContent="";note.textContent=`本月未录入；${baseName}${result.baseCents===null?"也未录入":`为 ${money(result.baseCents)}`}。`;}
  else if(result.status==="base-missing"){value.textContent="—";delta.textContent="";note.textContent=`${baseName}未录入，暂无可比数据。`;}
  else if(result.status==="new"){value.textContent="新增";delta.textContent=signedMoney(result.deltaCents);note.textContent=`${baseName}为 ¥0.00，本期开始有金额。`;}
  else if(result.status==="zero-flat"){value.textContent="持平";delta.textContent="¥0.00";note.textContent="两期都录入了 ¥0.00。";}
  else{value.textContent=`${result.percent>0?"+":""}${result.percent}%`;delta.textContent=signedMoney(result.deltaCents);note.textContent=`${baseName} ${money(result.baseCents)} → 本期 ${money(result.currentCents)}。`;}
}
function showHistoryBar(bar){
  const chart=$("#history-chart");chart.querySelectorAll(".history-bar.active").forEach(node=>node.classList.remove("active"));bar.classList.add("active");$("#history-reading").textContent=bar.getAttribute("aria-label");
}
function renderHistory(history,kind){
  const chart=$("#history-chart");chart.replaceChildren();chart.setAttribute("aria-label",`${kind==="income"?"收入":"支出"}分类近 12 个月金额`);
  if(!history.length){chart.append(emptyState("暂无历史数据"));$("#history-reading").textContent="";return;}
  const max=Math.max(0,...history.map(item=>item.amountCents??0));
  for(const item of history){
    const missing=item.amountCents===null,bar=el("div",`history-bar ${kind}${missing?" missing":""}${item===history[history.length-1]?" active":""}`);
    bar.tabIndex=0;bar.dataset.historyMonth=item.month;bar.dataset.historyAmount=missing?"":String(item.amountCents);
    const reading=`${ledgerMonthLabel(item.month)}${kind==="income"?"收入":"支出"} · ${missing?"未录入":money(item.amountCents)}${item.isSavings?"（储蓄）":""}`;bar.setAttribute("aria-label",reading);bar.title=reading;
    bar.append(el("span","bar-value",missing?"—":shortMoney(item.amountCents)));
    const track=el("div","bar-track"),fill=document.createElement("i");fill.style.height=missing?"3px":`${max?Math.max(4,Math.round(item.amountCents/max*100)):4}%`;track.append(fill);bar.append(track,el("small","",`${Number(item.month.slice(5))}月`));
    bar.addEventListener("mouseenter",()=>showHistoryBar(bar));bar.addEventListener("focus",()=>showHistoryBar(bar));bar.addEventListener("click",()=>showHistoryBar(bar));
    chart.append(bar);
  }
  const selected=chart.querySelector(".history-bar.active");if(selected)$("#history-reading").textContent=selected.getAttribute("aria-label");
}
function renderNoCompare(){
  $("#compare-kind").textContent="尚未选择";$("#compare-kind").className="kind-tag";$("#compare-name").textContent="";$("#compare-current").textContent="¥0.00";$("#compare-current").dataset.missing="";$("#compare-month-caption").textContent=ledgerMonthLabel(selectedMonth);
  for(const prefix of ["mom","yoy"]){$(`#${prefix}-card`).dataset.state="missing";$(`#${prefix}-value`).textContent="—";$(`#${prefix}-delta`).textContent="";$(`#${prefix}-note`).textContent="先添加一个分类，再录入每月金额。";}
  $("#history-chart").replaceChildren(emptyState("添加分类后，这里会出现近 12 个月的趋势。"));$("#history-reading").textContent="";
}
function renderCompare(){
  const select=$("#compare-category"),income=sortedCategories(state,"income"),repayment=sortedCategories(state,"repayment"),all=[...income,...repayment];
  if(compareCategoryId&&(!state.categories[compareCategoryId]||state.categories[compareCategoryId].deleted))compareCategoryId=null;
  if(!compareCategoryId&&all.length)compareCategoryId=all[0].id;
  select.replaceChildren();
  if(!all.length){const option=new Option("请先添加分类","");option.disabled=true;option.selected=true;select.append(option);select.disabled=true;renderNoCompare();return;}
  select.disabled=false;
  for(const [label,items] of [["收入分类",income],["支出分类",repayment]]){if(!items.length)continue;const group=document.createElement("optgroup");group.label=label;for(const category of items)group.append(new Option(category.name,category.id));select.append(group);}
  select.value=compareCategoryId;
  let comparison;try{comparison=categoryComparison(state,compareCategoryId,selectedMonth);}catch{compareCategoryId=all[0].id;comparison=categoryComparison(state,compareCategoryId,selectedMonth);}
  const category=comparison.category,current=comparison.current;
  $("#compare-kind").textContent=KIND_LABEL[category.kind];$("#compare-kind").className=`kind-tag ${category.kind}`;$("#compare-name").textContent=category.name;
  $("#compare-current").textContent=current?money(current.amountCents):"本月未录入";$("#compare-current").dataset.missing=current?"":"true";$("#compare-month-caption").textContent=ledgerMonthLabel(selectedMonth);
  $("#mom-period").textContent="较上月";$("#yoy-period").textContent="较去年同月";
  renderComparison("mom",comparison.mom,comparison.previousMonth);renderComparison("yoy",comparison.yoy,comparison.yearAgoMonth);
  renderHistory(categoryHistory(state,category.id,selectedMonth,12),category.kind);
  updateTrendSelection();
}
function renderTrends(){
  renderLedgerTrends({state,month:selectedMonth,chartType:trendChartType,selectedCategoryId:compareCategoryId});
  $$("#trend-type [data-trend-chart]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.trendChart===trendChartType)));
}
function updateTrendSelection(){
  $$("#category-trends .category-trend").forEach(card=>{const selected=card.dataset.trendCategory===compareCategoryId;card.classList.toggle("selected",selected);const button=card.querySelector("[data-trend-compare]");if(button)button.setAttribute("aria-pressed",String(selected));});
}
function renderDetail(summary){
  const list=$("#detail-list");list.replaceChildren();
  const recorded=summary.categories.filter(item=>item.entry).sort((a,b)=>(a.category.kind==="income"?0:1)-(b.category.kind==="income"?0:1));
  if(!recorded.length){list.append(emptyState("这个月还没有记账记录。点“记一笔”，先写入第一条收入或支出。",{actionLabel:"记第一笔",attributes:{"data-open-entry":""}}));return;}
  for(const {category,entry,amountCents} of recorded){
    const row=el("div","detail-row"),kind=el("span",`detail-kind ${category.kind}`,ENTRY_KIND_LABEL[category.kind]);
    const main=el("div","detail-main"),savings=category.kind==="repayment"&&entry.isSavings;
    main.append(el("strong","",category.name),el("small","",`${ledgerMonthLabel(selectedMonth)}${savings?" · 储蓄":""}`));
    const amount=el("strong","detail-amount",money(amountCents));
    const actions=el("div","detail-actions"),edit=el("button","","修改"),remove=el("button","danger","删除");edit.type=remove.type="button";edit.dataset.openEntry="";edit.dataset.kind=category.kind;edit.dataset.categoryId=category.id;remove.dataset.deleteEntry=entry.id;edit.setAttribute("aria-label",`修改${category.name}本月金额`);remove.setAttribute("aria-label",`删除${category.name}本月记录`);actions.append(edit,remove);
    row.append(kind,main,amount,actions);list.append(row);
  }
}
function renderCategoryList(){
  const list=$("#category-list"),categories=sortedCategories(state);$("#category-count").textContent=`${categories.length} 个分类`;list.replaceChildren();
  if(!categories.length){list.append(emptyState("还没有分类，在上方添加一个收入分类或支出分类。"));return;}
  for(const category of categories){
    const used=Object.values(state.entries).some(entry=>!entry.deleted&&entry.categoryId===category.id),row=el("div","category-row"),tag=el("span",`kind-tag ${category.kind}`,KIND_LABEL[category.kind]),name=el("strong","",category.name),actions=el("div","category-actions"),edit=el("button","","改名"),remove=el("button","danger","删除");
    edit.type=remove.type="button";edit.dataset.editCategory=category.id;remove.dataset.deleteCategory=category.id;remove.disabled=used;remove.title=used?"已有记账记录，可以改名后继续使用":"删除这个分类";actions.append(edit,remove);row.append(tag,name,actions);list.append(row);
  }
}
function setCategoryKind(kind){
  categoryKind=LEDGER_CATEGORY_KINDS.includes(kind)?kind:"income";
  $$("#category-kind-tabs [data-kind]").forEach(button=>{button.setAttribute("aria-pressed",String(button.dataset.kind===categoryKind));button.disabled=Boolean(categoryEditingId);});
  renderCategoryList();
}
function setCategorySubmitLabel(label){const button=$("#category-submit");if(button.firstChild&&button.firstChild.nodeType===Node.TEXT_NODE)button.firstChild.nodeValue=`${label} `;else button.prepend(document.createTextNode(`${label} `));}
function resetCategoryForm(){
  categoryEditingId=null;$("#category-id").value="";$("#category-name").value="";$("#category-cancel-edit").hidden=true;setCategoryKind(categoryKind);setCategorySubmitLabel("添加分类");
}
function openCategories(kind="income"){
  categoryKind=LEDGER_CATEGORY_KINDS.includes(kind)?kind:"income";resetCategoryForm();renderCategoryList();showDialog("#category-dialog");setTimeout(()=>$("#category-name").focus(),30);
}
function editCategory(id){
  const category=state.categories[id];if(!category||category.deleted)return;
  categoryEditingId=id;categoryKind=category.kind;$("#category-id").value=id;$("#category-name").value=category.name;$("#category-cancel-edit").hidden=false;setCategoryKind(category.kind);setCategorySubmitLabel("保存改名");$("#category-name").focus();$("#category-name").select();
}
function setLedgerConnection(saved){
  try{if(!saved||!LEDGER_KEY_PATTERN.test(saved.key))return null;return {apiUrl:normalizeApiUrl(saved.apiUrl),key:saved.key};}catch{return null;}
}
function renderCloud(){
  const badge=$("#sync-status"),label=$("#sync-label"),detail=$("#cloud-detail");if(!badge)return;
  badge.classList.toggle("syncing",syncRunning);badge.classList.toggle("error",Boolean(lastError)||storageBlocked);detail.classList.toggle("error",Boolean(lastError)||storageBlocked);
  label.textContent=storageBlocked?"存储异常":syncRunning?"正在同步":lastError?"等待同步":connection?(navigator.onLine?"云端已连接":"离线保存"):"本地保存";
  detail.textContent=storageBlocked?"无法读取本机存储。原始数据未被覆盖，请检查浏览器权限后重新打开。":lastError?`${lastError}。本机账本仍然保留。`:syncRunning?"正在合并本机与云端账本…":connection?(lastSync?`已同步 · ${new Date(lastSync).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"})}`:"云端已连接，正在准备同步。"):"尚未连接云端，账本已保存在当前浏览器。";
  $("#cloud-connected").hidden=!connection;$("#sync-now").disabled=syncRunning;$("#connect-cloud").disabled=syncRunning;
}
function openCloud(){
  const lulemaSaved=(()=>{try{return loadLulemaCloud();}catch{return null;}})();
  $("#api-url").value=connection?.apiUrl||lulemaSaved?.apiUrl||"";
  $("#sync-key").value=connection?"":lulemaSaved?.key||"";
  $("#sync-key").placeholder=connection?"已连接；要更换密钥时再填写新的严于律己密钥":"生成新密钥，或填入严于律己已有的密钥";
  $("#sync-key").type="password";$("#toggle-key").textContent="显示";renderCloud();showDialog("#cloud-dialog");
}
function scheduleSync(delay=700){if(!connection)return;clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncNow(),delay);}
async function syncNow({feedback=false}={}){
  if(!connection||storageBlocked)return false;if(syncRunning){syncAgain=true;return false;}
  if(!navigator.onLine){lastError="当前离线，联网后会自动同步";renderCloud();if(feedback)toast(lastError,true);return false;}
  const active=connection,snapshot=state;syncRunning=true;lastError="";renderCloud();
  try{
    const remote=await synchronizeLedger(active,snapshot);if(connection!==active)return false;
    const merged=mergeLedgerStates(state,remote);if(!commit(merged,{quiet:true}))throw new Error("云端已连接，但无法保存本机副本");
    lastSync=Date.now();lastError="";if(feedback)toast("云端与本机账本已同步");if(hasLedgerChanged(merged,remote))syncAgain=true;return true;
  }catch(error){if(connection===active){lastError=error.message;if(feedback)toast(lastError,true);}return false;}
  finally{syncRunning=false;renderCloud();if(syncAgain){syncAgain=false;scheduleSync(300);}}
}
function download(content,name){const url=URL.createObjectURL(new Blob([content],{type:"application/json"})),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

document.addEventListener("click",event=>{
  const closer=event.target.closest("[data-close]");if(closer){closer.closest("dialog").close();return;}
  const deleteEntry=event.target.closest("[data-delete-entry]");if(deleteEntry){if(!confirm("删除这个月的这条金额记录？"))return;try{if(commit(deleteLedgerEntry(state,deleteEntry.dataset.deleteEntry)))toast("已删除这条记账记录。");}catch(error){toast(error.message,true);}return;}
  const deleteCategory=event.target.closest("[data-delete-category]");if(deleteCategory){if(deleteCategory.disabled)return;if(!confirm("删除这个分类？"))return;try{if(commit(deleteLedgerCategory(state,deleteCategory.dataset.deleteCategory)))toast("分类已删除。");}catch(error){toast(error.message,true);}return;}
  const editCategoryButton=event.target.closest("[data-edit-category]");if(editCategoryButton){editCategory(editCategoryButton.dataset.editCategory);return;}
  const openEntryButton=event.target.closest("[data-open-entry]");if(openEntryButton){openEntry({kind:openEntryButton.dataset.kind||null,categoryId:openEntryButton.dataset.categoryId||null,id:openEntryButton.dataset.entryId||null});return;}
  const trendCompareButton=event.target.closest("[data-trend-compare]");if(trendCompareButton){const id=trendCompareButton.dataset.trendCompare,category=state.categories[id];if(category&&!category.deleted){compareCategoryId=id;renderCompare();$("#ledger-compare").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});}return;}
  if(event.target.closest("[data-open-categories]")){const kind=event.target.closest("[data-open-categories]").dataset.kind||"income";openCategories(kind);return;}
  if(event.target.closest("[data-open-cloud]")){openCloud();return;}
});
$$("dialog").forEach(dialog=>{
  dialog.addEventListener("click",event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
  dialog.addEventListener("close",()=>{if(dialog.id==="entry-dialog"&&!dialog.open)resetEntryDrafts();});
});
$("#entry-kind-tabs").addEventListener("click",event=>{const button=event.target.closest("[data-kind]");if(button)setEntryKind(button.dataset.kind);});
$("#category-kind-tabs").addEventListener("click",event=>{const button=event.target.closest("[data-kind]");if(button&&!button.disabled){categoryKind=button.dataset.kind;setCategoryKind(categoryKind);}});
$("#entry-rows").addEventListener("click",event=>{
  const drafts=entryDrafts[entryKind],rowNode=event.target.closest("[data-entry-row]"),index=drafts.findIndex(item=>item.key===rowNode?.dataset.entryRow);
  if(index<0)return;
  const add=event.target.closest("[data-add-entry-row]");
  if(add){
    const draft=newEntryDraft();drafts.splice(index+1,0,draft);renderEntryRows();
    const input=$(`#entry-rows [data-entry-row="${draft.key}"] [data-entry-category]`);if(input)input.focus();return;
  }
  const remove=event.target.closest("[data-remove-entry-row]");
  if(remove){
    if(drafts.length<=1)return;drafts.splice(index,1);renderEntryRows();
    const next=drafts[Math.min(index,drafts.length-1)],input=$(`#entry-rows [data-entry-row="${next.key}"] [data-entry-category]`);if(input)input.focus();
  }
});
$("#entry-rows").addEventListener("input",event=>{
  const rowNode=event.target.closest("[data-entry-row]"),draft=entryDrafts[entryKind].find(item=>item.key===rowNode?.dataset.entryRow);if(!draft)return;
  if(event.target.matches("[data-entry-category]")){
    draft.categoryText=event.target.value;
  }else if(event.target.matches("[data-entry-amount]")){
    draft.amountText=event.target.value;
  }else return;
  clearEntryRowError(rowNode);refreshEntryHints();
});
$("#entry-rows").addEventListener("change",event=>{
  if(!event.target.matches("[data-entry-savings]"))return;
  const rowNode=event.target.closest("[data-entry-row]"),draft=entryDrafts[entryKind].find(item=>item.key===rowNode?.dataset.entryRow);if(!draft)return;
  draft.isSavings=event.target.checked;
  const text=rowNode.querySelector(".entry-savings-text");if(text)text.textContent=draft.isSavings?"是":"否";
  refreshEntryHints();
});
$("#entry-form").addEventListener("submit",event=>{
  event.preventDefault();
  const drafts=entryDrafts[entryKind],rows=[];let firstInvalid=null;
  drafts.forEach((draft,index)=>{
    const name=trimmedCategoryText(draft.categoryText),amountText=draft.amountText.trim();
    if(!name&&!amountText)return;
    const rowNode=$(`#entry-rows [data-entry-row="${draft.key}"]`);
    const fail=(field,message)=>{markEntryRowError(rowNode,field,message);if(!firstInvalid)firstInvalid={rowNode,field,index,message};};
    if(!name){fail("category","请选择已有分类或输入新分类名称");return;}
    if(name.length>24){fail("category","分类名称应为 1–24 个字符");return;}
    let amountCents;try{amountCents=parseLedgerAmount(amountText);}catch(error){fail("amount",!amountText?"请输入金额":error.message);return;}
    rows.push({name,amountCents,isSavings:entryKind==="repayment"&&draft.isSavings===true});
  });
  if(firstInvalid){
    toast(`第 ${firstInvalid.index+1} 笔：${firstInvalid.message}`,true);
    const input=firstInvalid.rowNode?.querySelector(firstInvalid.field==="category"?"[data-entry-category]":"[data-entry-amount]");if(input){input.focus();input.scrollIntoView({block:"nearest"});}return;
  }
  if(!rows.length){toast("请至少填写一笔记录。",true);const first=$("#entry-rows [data-entry-category]");if(first)first.focus();return;}
  try{
    const next=saveLedgerEntryBatch(state,{month:selectedMonth,kind:entryKind,rows});
    if(!commit(next))return;
    $("#entry-dialog").close();toast(`已保存 ${rows.length} 笔记录。`);
  }catch(error){toast(error.message,true);}
});
$("#entry-delete").addEventListener("click",()=>{if(!entryDeleteId)return;if(!confirm("删除这个月的这条金额记录？"))return;try{if(commit(deleteLedgerEntry(state,entryDeleteId))){$("#entry-dialog").close();toast("已删除这条记账记录。");}}catch(error){toast(error.message,true);}});
$("#category-form").addEventListener("submit",event=>{
  event.preventDefault();const name=$("#category-name").value.trim();
  try{
    let next;
    if(categoryEditingId)next=renameLedgerCategory(state,categoryEditingId,name);
    else next=addLedgerCategory(state,{name,kind:categoryKind});
    const edited=Boolean(categoryEditingId);if(!commit(next))return;
    toast(edited?"分类名称已更新。":"分类已添加。");
    if(edited){categoryEditingId=null;$("#category-id").value="";$("#category-name").value="";$("#category-cancel-edit").hidden=true;setCategoryKind(categoryKind);setCategorySubmitLabel("添加分类");}
    else{$("#category-name").value="";$("#category-name").focus();}
  }catch(error){toast(error.message,true);}
});
$("#category-cancel-edit").addEventListener("click",()=>{resetCategoryForm();$("#category-name").focus();});
$("#previous-month").addEventListener("click",()=>{selectedMonth=shiftLedgerMonth(selectedMonth,-1);render();});
$("#next-month").addEventListener("click",()=>{selectedMonth=shiftLedgerMonth(selectedMonth,1);render();});
$("#month-picker").addEventListener("change",event=>{if(isLedgerMonth(event.target.value)){selectedMonth=event.target.value;render();}else{event.target.value=selectedMonth;toast("请选择有效的月份。",true);}});
$("#compare-category").addEventListener("change",event=>{if(event.target.value){compareCategoryId=event.target.value;renderCompare();}});
$("#trend-type").addEventListener("click",event=>{const button=event.target.closest("[data-trend-chart]");if(!button)return;trendChartType=button.dataset.trendChart==="line"?"line":"bar";renderTrends();});
$("#generate-key").addEventListener("click",()=>{if(($("#sync-key").value||connection)&&!confirm("生成新密钥会打开另一份额外账本空间，旧空间只能通过旧密钥访问。继续生成？"))return;$("#sync-key").value=createSyncKey();$("#sync-key").type="text";$("#toggle-key").textContent="隐藏";toast("密钥已生成，请复制并妥善备份。");});
$("#toggle-key").addEventListener("click",()=>{const input=$("#sync-key");input.type=input.type==="password"?"text":"password";$("#toggle-key").textContent=input.type==="password"?"显示":"隐藏";});
$("#copy-key").addEventListener("click",async()=>{const value=$("#sync-key").value;if(!value){toast(connection?"当前连接已保存；密钥请从严于律己的同步设置中查看。":"请先生成或填写同步密钥。",true);return;}try{await navigator.clipboard.writeText(value);toast("同步密钥已复制。");}catch{$("#sync-key").type="text";$("#sync-key").select();toast("请手动复制已选中的密钥。");}});
$("#cloud-form").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!$("#sync-key").value.trim()&&connection){toast("当前已经连接，无需重复提交。");return;}
  let raw;try{raw=validateConnection({apiUrl:$("#api-url").value.trim(),key:$("#sync-key").value.trim()});}catch(error){toast(error.message,true);return;}
  let next;try{next={apiUrl:raw.apiUrl,key:await deriveLedgerKey(raw.key)};}catch{toast("无法派生记账专用凭证，请检查浏览器安全环境。",true);return;}
  if(connection&&connection.key!==next.key&&!confirm("连接另一串密钥会把本机账本合并到对应云端空间。请确认这是你自己的空间。继续连接？"))return;
  const previous=connection;try{saveLedgerCloud(next);}catch{toast("无法保存云端连接，请检查浏览器存储权限。",true);return;}
  connection=next;lastSync=null;const success=await syncNow({feedback:true});
  if(!success&&connection===next){connection=previous;try{saveLedgerCloud(previous);}catch{}renderCloud();}
  else if(success){$("#sync-key").value="";$("#sync-key").placeholder="已连接；要更换密钥时再填写新的严于律己密钥";renderCloud();}
});
$("#sync-now").addEventListener("click",()=>syncNow({feedback:true}));
$("#disconnect-cloud").addEventListener("click",()=>{try{saveLedgerCloud(null);}catch{toast("无法保存连接设置。",true);return;}connection=null;lastSync=null;lastError="";clearTimeout(syncTimer);$("#api-url").value="";$("#sync-key").value="";renderCloud();toast("已断开记账的云端连接；严于律己的连接不受影响。");});
$("#export-data").addEventListener("click",()=>{if(storageBlocked){toast("本机账本暂时无法读取。",true);return;}download(JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2),`shuangye-ledger-backup-${dateKey()}.json`);toast("账本已导出，不包含同步密钥。");});
$("#import-data").addEventListener("click",()=>$("#import-file").click());
$("#import-file").addEventListener("change",async event=>{
  const file=event.target.files[0];if(!file)return;
  try{if(file.size>8_000_000)throw new Error("备份文件过大");const backup=validateLedgerState(JSON.parse(await file.text())),count=Object.values(backup.entries).filter(entry=>!entry.deleted).length;if(!confirm(`导入这份账本备份？其中包含 ${count} 条金额记录，会与本机账本合并。`))return;const merged=mergeLedgerStates(state,backup);if(commit(merged))toast(`已导入账本，共 ${count} 条金额记录。`);}catch(error){toast(`导入失败：${error.message}`,true);}finally{event.target.value="";}
});
window.addEventListener("online",()=>{lastError="";scheduleSync(100);renderCloud();});
window.addEventListener("offline",()=>renderCloud());
window.addEventListener("storage",event=>{
  if(event.key===LEDGER_STATE_KEY&&event.newValue){try{state=mergeLedgerStates(state,validateLedgerState(JSON.parse(event.newValue)));render();scheduleSync();}catch{toast("另一标签页的账本无法读取，请检查数据。",true);}}
  else if(event.key===LEDGER_CLOUD_KEY){try{connection=setLedgerConnection(loadLedgerCloud());}catch{connection=null;}renderCloud();}
});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)scheduleSync(100);});
setInterval(()=>{if(connection&&navigator.onLine)scheduleSync(100);},60000);
if("ResizeObserver" in window){let trendWidth=0;new ResizeObserver(entries=>{const width=Math.round(entries[0].contentRect.width);if(width&&width!==trendWidth){trendWidth=width;renderTrends();}}).observe($("#trend-overview"));}
render();if(storageBlocked)toast("无法读取本机账本，原始数据已保留。请检查浏览器存储权限。",true);else scheduleSync(100);
if("serviceWorker" in navigator)navigator.serviceWorker.register(new URL("../sw.js",import.meta.url),{scope:new URL("../",import.meta.url).pathname}).catch(()=>{});
