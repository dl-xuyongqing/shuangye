export const LEDGER_FORMAT_VERSION=1;
export const MAX_LEDGER_CATEGORIES=200;
export const MAX_LEDGER_ENTRIES=24000;
export const MAX_LEDGER_AMOUNT_CENTS=99999999999;
export const LEDGER_KEY_PATTERN=/^lf_[A-Za-z0-9_-]{43}$/;
export const LEDGER_CATEGORY_KINDS=["income","repayment"];
const MONTH_PATTERN=/^(19\d{2}|20\d{2}|2100)-(0[1-9]|1[0-2])$/;
const CATEGORY_ID_PATTERN=/^cat_[A-Za-z0-9_-]{8,64}$/;
const ENTRY_ID_PATTERN=/^entry_[A-Za-z0-9_-]{8,80}$/;
const MUTATION_PATTERN=/^[a-zA-Z0-9_-]{8,80}$/;
const RESERVED=new Set(["__proto__","constructor","prototype"]);

export function emptyLedgerState(){return {version:LEDGER_FORMAT_VERSION,categories:{},entries:{}};}
export function isLedgerMonth(value){return typeof value==="string"&&MONTH_PATTERN.test(value);}
export function ledgerMonthLabel(month){const [year,value]=month.split("-");return `${year} 年 ${Number(value)} 月`;}
export function shiftLedgerMonth(month,amount){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  const [year,monthValue]=month.split("-").map(Number),total=year*12+monthValue-1+amount;
  const nextYear=Math.floor(total/12),nextMonth=total-nextYear*12+1;
  return `${nextYear}-${String(nextMonth).padStart(2,"0")}`;
}
function validMutation(value){return value&&Number.isSafeInteger(value.updatedAt)&&value.updatedAt>=0&&typeof value.mutationId==="string"&&MUTATION_PATTERN.test(value.mutationId);}
function validId(value,pattern){return typeof value==="string"&&pattern.test(value)&&!RESERVED.has(value);}
export function validateLedgerCategory(value){
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("分类格式不正确");
  if(!validMutation(value))throw new Error("分类版本不正确");
  if(!validId(value.id,CATEGORY_ID_PATTERN))throw new Error("分类标识不正确");
  const name=typeof value.name==="string"?value.name.trim():"";
  if(!name||name.length>24)throw new Error("分类名称应为 1–24 个字符");
  if(!LEDGER_CATEGORY_KINDS.includes(value.kind))throw new Error("分类类型不正确");
  if(typeof value.deleted!=="boolean")throw new Error("分类删除标记不正确");
  if(!Number.isSafeInteger(value.createdAt)||value.createdAt<0||value.createdAt>value.updatedAt)throw new Error("分类创建时间不正确");
  return {id:value.id,name,kind:value.kind,deleted:value.deleted,createdAt:value.createdAt,updatedAt:value.updatedAt,mutationId:value.mutationId};
}
export function validateLedgerEntry(value){
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("记录格式不正确");
  if(!validMutation(value))throw new Error("记录版本不正确");
  if(!validId(value.id,ENTRY_ID_PATTERN))throw new Error("记录标识不正确");
  if(!isLedgerMonth(value.month))throw new Error("记账月份不正确");
  if(!validId(value.categoryId,CATEGORY_ID_PATTERN))throw new Error("记录分类不正确");
  if(!Number.isSafeInteger(value.amountCents)||value.amountCents<0||value.amountCents>MAX_LEDGER_AMOUNT_CENTS)throw new Error("金额不正确");
  if(typeof value.deleted!=="boolean")throw new Error("记录删除标记不正确");
  if(value.isSavings!==undefined&&typeof value.isSavings!=="boolean")throw new Error("储蓄标记不正确");
  return {id:value.id,month:value.month,categoryId:value.categoryId,amountCents:value.amountCents,isSavings:value.isSavings===true,deleted:value.deleted,updatedAt:value.updatedAt,mutationId:value.mutationId};
}
export function validateLedgerState(value){
  if(!value||value.version!==LEDGER_FORMAT_VERSION||!value.categories||typeof value.categories!=="object"||Array.isArray(value.categories)||!value.entries||typeof value.entries!=="object"||Array.isArray(value.entries))throw new Error("不是有效的记账备份");
  const categoryEntries=Object.entries(value.categories),entryEntries=Object.entries(value.entries);
  if(categoryEntries.length>MAX_LEDGER_CATEGORIES)throw new Error("分类数量超出限制");
  if(entryEntries.length>MAX_LEDGER_ENTRIES)throw new Error("记账记录数量超出限制");
  const state=emptyLedgerState();
  for(const [key,item] of categoryEntries){const safe=validateLedgerCategory(item);if(key!==safe.id)throw new Error("分类标识不一致");state.categories[safe.id]=safe;}
  for(const [key,item] of entryEntries){const safe=validateLedgerEntry(item);if(key!==safe.id)throw new Error("记录标识不一致");state.entries[safe.id]=safe;}
  return state;
}
function isNewer(incoming,current){return !current||incoming.updatedAt>current.updatedAt||(incoming.updatedAt===current.updatedAt&&incoming.mutationId>current.mutationId);}
export function mergeLedgerStates(local,remote){
  const merged={version:LEDGER_FORMAT_VERSION,categories:{...local.categories},entries:{...local.entries}};
  for(const [id,category] of Object.entries(remote.categories))if(isNewer(category,merged.categories[id]))merged.categories[id]=category;
  for(const [id,entry] of Object.entries(remote.entries))if(isNewer(entry,merged.entries[id]))merged.entries[id]=entry;
  return merged;
}
export function nextLedgerMutation(state,now=Date.now()){
  const newest=Math.max(0,...Object.values(state.categories).map(item=>item.updatedAt),...Object.values(state.entries).map(item=>item.updatedAt));
  return {updatedAt:Math.max(now,newest+1),mutationId:crypto.randomUUID()};
}
export function sortedCategories(state,kind=null){
  return Object.values(state.categories).filter(category=>!category.deleted&&(!kind||category.kind===kind)).sort((a,b)=>a.createdAt-b.createdAt||a.name.localeCompare(b.name,"zh-CN"));
}
export function addLedgerCategory(state,{name,kind},now=Date.now()){
  if(!LEDGER_CATEGORY_KINDS.includes(kind))throw new Error("请选择分类类型");
  if(Object.keys(state.categories).length>=MAX_LEDGER_CATEGORIES)throw new Error("分类空间已满");
  const cleanName=String(name??"").trim();
  if(sortedCategories(state,kind).some(category=>category.name===cleanName))throw new Error("已有同名分类");
  const mutation=nextLedgerMutation(state,now),category=validateLedgerCategory({id:`cat_${crypto.randomUUID()}`,name:cleanName,kind,deleted:false,createdAt:now,...mutation});
  return {...state,categories:{...state.categories,[category.id]:category}};
}
export function renameLedgerCategory(state,id,name,now=Date.now()){
  const current=state.categories[id];if(!current||current.deleted)throw new Error("分类不存在");
  const cleanName=String(name??"").trim();
  if(sortedCategories(state,current.kind).some(category=>category.id!==id&&category.name===cleanName))throw new Error("已有同名分类");
  const category=validateLedgerCategory({...current,name:cleanName,...nextLedgerMutation(state,now)});
  return {...state,categories:{...state.categories,[id]:category}};
}
export function deleteLedgerCategory(state,id,now=Date.now()){
  const current=state.categories[id];if(!current||current.deleted)throw new Error("分类不存在");
  if(Object.values(state.entries).some(entry=>!entry.deleted&&entry.categoryId===id))throw new Error("这个分类已有记录，不能删除；可以改名后继续使用");
  const mutation=nextLedgerMutation(state,now),category=validateLedgerCategory({...current,deleted:true,...mutation});
  return {...state,categories:{...state.categories,[id]:category}};
}
export function ledgerEntryId(month,categoryId){return `entry_${month}_${categoryId}`;}
export function entryFor(state,month,categoryId){const entry=state.entries[ledgerEntryId(month,categoryId)];return entry&&!entry.deleted&&entry.month===month&&entry.categoryId===categoryId?entry:null;}
export function setLedgerEntry(state,{month,categoryId,amountCents,isSavings=false},now=Date.now()){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  const category=state.categories[categoryId];if(!category||category.deleted)throw new Error("请选择一个可用的分类");
  const id=ledgerEntryId(month,categoryId),mutation=nextLedgerMutation(state,now),savings=category.kind==="repayment"&&isSavings===true;
  const entry=validateLedgerEntry({id,month,categoryId,amountCents,isSavings:savings,deleted:false,...mutation});
  return {...state,entries:{...state.entries,[id]:entry}};
}
export function saveLedgerEntryBatch(state,{month,kind,rows},now=Date.now()){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  if(!LEDGER_CATEGORY_KINDS.includes(kind))throw new Error("请选择记录类型");
  if(!Array.isArray(rows)||!rows.length)throw new Error("请至少填写一笔记录");
  const plans=[];
  rows.forEach((row,index)=>{
    const rowNumber=index+1,name=String(row?.name??"").trim(),amountCents=row?.amountCents;
    if(!name)throw new Error(`第 ${rowNumber} 行请选择或输入分类`);
    if(name.length>24)throw new Error(`第 ${rowNumber} 行分类名称应为 1–24 个字符`);
    if(!Number.isSafeInteger(amountCents)||amountCents<0||amountCents>MAX_LEDGER_AMOUNT_CENTS)throw new Error(`第 ${rowNumber} 行金额不正确`);
    if(row?.isSavings!==undefined&&typeof row.isSavings!=="boolean")throw new Error(`第 ${rowNumber} 行储蓄标记不正确`);
    plans.push({name,amountCents,isSavings:kind==="repayment"&&row?.isSavings===true});
  });
  let next=state;
  for(const plan of plans){
    let categoryId=sortedCategories(next,kind).find(category=>category.name===plan.name)?.id||null;
    if(!categoryId){
      const before=new Set(Object.keys(next.categories));
      next=addLedgerCategory(next,{name:plan.name,kind},now);
      categoryId=Object.keys(next.categories).find(id=>!before.has(id));
    }
    next=setLedgerEntry(next,{month,categoryId,amountCents:plan.amountCents,isSavings:plan.isSavings},now);
  }
  return next;
}
export function deleteLedgerEntry(state,id,now=Date.now()){
  const current=state.entries[id];if(!current||current.deleted)throw new Error("记录不存在");
  const entry=validateLedgerEntry({...current,amountCents:0,deleted:true,...nextLedgerMutation(state,now)});
  return {...state,entries:{...state.entries,[id]:entry}};
}
export function ledgerSummary(state,month){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  const categories=sortedCategories(state).map(category=>{const entry=entryFor(state,month,category.id);return {category,entry,amountCents:entry?entry.amountCents:null};});
  const income=categories.filter(item=>item.category.kind==="income"),repayment=categories.filter(item=>item.category.kind==="repayment");
  const incomeTotal=income.reduce((sum,item)=>sum+(item.amountCents??0),0),repaymentTotal=repayment.reduce((sum,item)=>sum+(item.amountCents??0),0);
  // 储蓄仍计入当月支出合计并参与当月结余扣减；expenseTotal 为不含储蓄的支出，用于年度结余统计。
  const savingsTotal=repayment.reduce((sum,item)=>sum+(item.entry?.isSavings?(item.amountCents??0):0),0),expenseTotal=repaymentTotal-savingsTotal;
  return {month,categories,income,repayment,incomeTotal,repaymentTotal,savingsTotal,expenseTotal,balanceCents:incomeTotal-repaymentTotal,incomeRecorded:income.filter(item=>item.entry).length,repaymentRecorded:repayment.filter(item=>item.entry).length};
}
export function ledgerAnnualSummary(state,year){
  if(!Number.isInteger(year)||year<1900||year>2100)throw new Error("年份不正确");
  let incomeTotal=0,expenseTotal=0,savingsTotal=0,incomeMonths=0,expenseMonths=0;
  for(let month=1;month<=12;month++){
    const summary=ledgerSummary(state,`${year}-${String(month).padStart(2,"0")}`);
    incomeTotal+=summary.incomeTotal;expenseTotal+=summary.repaymentTotal;savingsTotal+=summary.savingsTotal;
    if(summary.incomeRecorded>0)incomeMonths++;
    if(summary.repaymentRecorded>0)expenseMonths++;
  }
  const netExpense=expenseTotal-savingsTotal;
  return {year,incomeTotal,expenseTotal,savingsTotal,netExpense,balanceCents:incomeTotal-netExpense,incomeMonths,expenseMonths};
}
export function compareLedgerAmounts(currentEntry,baseEntry){
  if(!currentEntry)return {status:"current-missing",currentCents:null,baseCents:baseEntry?.amountCents??null,deltaCents:null,percent:null};
  if(!baseEntry)return {status:"base-missing",currentCents:currentEntry.amountCents,baseCents:null,deltaCents:null,percent:null};
  const currentCents=currentEntry.amountCents,baseCents=baseEntry.amountCents,deltaCents=currentCents-baseCents;
  if(baseCents===0)return {status:currentCents===0?"zero-flat":"new",currentCents,baseCents,deltaCents,percent:currentCents===0?0:null};
  return {status:deltaCents===0?"flat":deltaCents>0?"up":"down",currentCents,baseCents,deltaCents,percent:Math.round(deltaCents/baseCents*100)};
}
export function categoryComparison(state,categoryId,month){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  const category=state.categories[categoryId];if(!category||category.deleted)throw new Error("分类不存在");
  const previousMonth=shiftLedgerMonth(month,-1),yearAgoMonth=shiftLedgerMonth(month,-12),current=entryFor(state,month,categoryId);
  return {category,month,current,mom:compareLedgerAmounts(current,entryFor(state,previousMonth,categoryId)),yoy:compareLedgerAmounts(current,entryFor(state,yearAgoMonth,categoryId)),previousMonth,yearAgoMonth};
}
export function categoryHistory(state,categoryId,month,count=12){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  return Array.from({length:count},(_,index)=>{
    const itemMonth=shiftLedgerMonth(month,index-(count-1)),entry=entryFor(state,itemMonth,categoryId),isSavings=entry?.isSavings===true;
    return {month:itemMonth,amountCents:entry?entry.amountCents:null,savingsCents:entry?(isSavings?entry.amountCents:0):null,isSavings};
  });
}
export function ledgerHistory(state,month,count=12){
  if(!isLedgerMonth(month))throw new Error("月份格式不正确");
  return Array.from({length:count},(_,index)=>{
    const itemMonth=shiftLedgerMonth(month,index-(count-1)),summary=ledgerSummary(state,itemMonth);
    const hasIncome=summary.incomeRecorded>0,hasRepayment=summary.repaymentRecorded>0;
    return {month:itemMonth,incomeTotal:hasIncome?summary.incomeTotal:null,repaymentTotal:hasRepayment?summary.repaymentTotal:null,savingsTotal:hasRepayment?summary.savingsTotal:null,balanceCents:hasIncome||hasRepayment?summary.balanceCents:null,incomeRecorded:summary.incomeRecorded,repaymentRecorded:summary.repaymentRecorded};
  });
}
export function parseLedgerAmount(input){
  if(typeof input!=="string"&&typeof input!=="number")throw new Error("请输入有效金额");
  const text=String(input).trim().replace(/[,，\s]/g,"");
  if(!/^\d+(\.\d{1,2})?$/.test(text))throw new Error("金额应为非负数，最多保留两位小数");
  const [yuan,decimal=""]=text.split("."),cents=Number(yuan)*100+Number(decimal.padEnd(2,"0"));
  if(!Number.isSafeInteger(cents)||cents>MAX_LEDGER_AMOUNT_CENTS)throw new Error("金额超出可记录范围");
  return cents;
}
export function formatLedgerCents(cents){
  if(!Number.isSafeInteger(cents))throw new Error("金额不正确");
  const sign=cents<0?"-":"",absolute=Math.abs(cents),yuan=Math.floor(absolute/100).toString().replace(/\B(?=(\d{3})+(?!\d))/g,",");
  return `${sign}${yuan}.${String(absolute%100).padStart(2,"0")}`;
}
