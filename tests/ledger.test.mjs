import test from "node:test";
import assert from "node:assert/strict";
import {emptyLedgerState,addLedgerCategory,renameLedgerCategory,deleteLedgerCategory,sortedCategories,setLedgerEntry,saveLedgerEntryBatch,deleteLedgerEntry,entryFor,ledgerSummary,ledgerAnnualSummary,compareLedgerAmounts,categoryComparison,categoryHistory,ledgerHistory,mergeLedgerStates,validateLedgerState,parseLedgerAmount,formatLedgerCents,shiftLedgerMonth,LEDGER_KEY_PATTERN,LEDGER_FORMAT_VERSION} from "../src/ledger-model.js";
import {createTrendScale} from "../src/ledger-trends.js";
import {deriveLedgerKey,synchronizeLedger} from "../src/ledger-cloud.js";
import {createSyncKey} from "../src/model.js";

test("分类可以手动添加、改名，只有未使用的分类才允许删除",()=>{
  let s=emptyLedgerState();
  s=addLedgerCategory(s,{name:" 工资 ",kind:"income"},1000);
  s=addLedgerCategory(s,{name:"花呗",kind:"repayment"},1001);
  const income=Object.values(s.categories).find(c=>c.kind==="income"),repayment=Object.values(s.categories).find(c=>c.kind==="repayment");
  assert.equal(income.name,"工资");assert.equal(repayment.name,"花呗");
  assert.throws(()=>addLedgerCategory(s,{name:"工资",kind:"income"}),/同名分类/);
  assert.doesNotThrow(()=>addLedgerCategory(s,{name:"工资",kind:"repayment"}));
  assert.throws(()=>addLedgerCategory(s,{name:"",kind:"income"}),/分类名称/);
  s=renameLedgerCategory(s,income.id,"固定工资",2000);
  assert.equal(s.categories[income.id].name,"固定工资");assert.equal(s.categories[income.id].createdAt,1000);
  s=deleteLedgerCategory(s,repayment.id,3000);
  assert.equal(s.categories[repayment.id].deleted,true);assert.equal(sortedCategories(s).some(c=>c.id===repayment.id),false);
  let used=addLedgerCategory(s,{name:"美团月付",kind:"repayment"},3001);const id=Object.keys(used.categories).find(key=>!s.categories[key]);
  used=setLedgerEntry(used,{month:"2026-12",categoryId:id,amountCents:10000},4000);
  assert.throws(()=>deleteLedgerCategory(used,id,5000),/已有记录/);
});
test("按月份汇总收入与应还，未录入和显式零元分开",()=>{
  let s=emptyLedgerState();
  s=addLedgerCategory(s,{name:"工资",kind:"income"},1000);s=addLedgerCategory(s,{name:"奖金",kind:"income"},1001);
  s=addLedgerCategory(s,{name:"花呗",kind:"repayment"},1002);s=addLedgerCategory(s,{name:"美团月付",kind:"repayment"},1003);
  const byName=Object.fromEntries(Object.values(s.categories).map(c=>[c.name,c.id]));
  s=setLedgerEntry(s,{month:"2026-12",categoryId:byName["工资"],amountCents:1000000},2000);
  s=setLedgerEntry(s,{month:"2026-12",categoryId:byName["花呗"],amountCents:35000},2001);
  s=setLedgerEntry(s,{month:"2026-12",categoryId:byName["美团月付"],amountCents:0},2002);
  let summary=ledgerSummary(s,"2026-12");
  assert.equal(summary.incomeTotal,1000000);assert.equal(summary.repaymentTotal,35000);assert.equal(summary.balanceCents,965000);
  assert.equal(summary.incomeRecorded,1);assert.equal(summary.repaymentRecorded,2);
  assert.equal(summary.income.find(item=>item.category.name==="奖金").amountCents,null);
  assert.equal(summary.repayment.find(item=>item.category.name==="美团月付").amountCents,0);
  assert.equal(entryFor(s,"2026-11",byName["工资"]),null);
  s=deleteLedgerEntry(s,entryFor(s,"2026-12",byName["花呗"]).id,3000);
  summary=ledgerSummary(s,"2026-12");assert.equal(summary.repaymentTotal,0);assert.equal(summary.repaymentRecorded,1);assert.equal(summary.balanceCents,1000000);
});
test("记一笔批量录入可同时更新已有分类并新增、去空格分类",()=>{
  let state=emptyLedgerState();
  state=addLedgerCategory(state,{name:"工资",kind:"income"},1000);
  const salaryId=Object.keys(state.categories)[0];
  state=addLedgerCategory(state,{name:"工资",kind:"repayment"},1001);
  state=setLedgerEntry(state,{month:"2026-11",categoryId:salaryId,amountCents:500000},2000);
  const original=structuredClone(state);
  const next=saveLedgerEntryBatch(state,{month:"2026-12",kind:"income",rows:[
    {name:" 工资 ",amountCents:600000},
    {name:"奖金",amountCents:200000},
    {name:"兼职",amountCents:0},
  ]},3000);
  assert.deepEqual(state,original,"批量保存失败前或成功后都不能改写传入的旧状态");
  const summary=ledgerSummary(next,"2026-12");
  assert.equal(summary.incomeTotal,800000);assert.equal(summary.incomeRecorded,3);
  assert.equal(summary.income.find(item=>item.category.name==="工资").category.id,salaryId);
  assert.equal(summary.income.find(item=>item.category.name==="工资").amountCents,600000);
  assert.equal(summary.income.find(item=>item.category.name==="奖金").amountCents,200000);
  assert.equal(summary.income.find(item=>item.category.name==="兼职").amountCents,0);
  assert.equal(Object.values(next.categories).filter(category=>category.name==="奖金").length,1);
  assert.equal(entryFor(next,"2026-11",salaryId).amountCents,500000,"批量录入只写入所选月份");
  assert.equal(validateLedgerState(next).version,LEDGER_FORMAT_VERSION);
});
test("批量录入重复分类不新增重复分类，按最后一次金额更新本月记录",()=>{
  let state=emptyLedgerState();
  state=addLedgerCategory(state,{name:"工资",kind:"income"},1000);
  const original=structuredClone(state);
  const next=saveLedgerEntryBatch(state,{month:"2026-12",kind:"income",rows:[
    {name:"工资",amountCents:100000},
    {name:"奖金",amountCents:200000},
    {name:"工资",amountCents:300000},
    {name:"稿费",amountCents:50000},
    {name:"稿费",amountCents:70000},
  ]},2000);
  assert.deepEqual(state,original);
  const income=Object.values(next.categories).filter(category=>category.kind==="income");
  assert.deepEqual(income.map(category=>category.name).sort(),["工资","奖金","稿费"].sort());
  assert.equal(income.filter(category=>category.name==="稿费").length,1);
  const summary=ledgerSummary(next,"2026-12");
  assert.equal(summary.incomeRecorded,3);assert.equal(summary.incomeTotal,570000);
  assert.equal(summary.income.find(item=>item.category.name==="工资").amountCents,300000);
  assert.equal(summary.income.find(item=>item.category.name==="奖金").amountCents,200000);
  assert.equal(summary.income.find(item=>item.category.name==="稿费").amountCents,70000);
  assert.equal(Object.values(next.entries).filter(entry=>!entry.deleted).length,3);
  assert.equal(validateLedgerState(next).version,LEDGER_FORMAT_VERSION);
});
test("记一笔批量录入先校验整批，缺失或超限金额时不写入任何记录",()=>{
  let state=emptyLedgerState();
  state=addLedgerCategory(state,{name:"工资",kind:"income"},1000);
  const original=structuredClone(state);
  assert.throws(()=>saveLedgerEntryBatch(state,{month:"2026-12",kind:"income",rows:[{name:"",amountCents:100}]},2000),/选择或输入分类/);
  assert.throws(()=>saveLedgerEntryBatch(state,{month:"2026-12",kind:"income",rows:[{name:"奖金",amountCents:-1}]},2000),/金额不正确/);
  assert.throws(()=>saveLedgerEntryBatch(state,{month:"2026-12",kind:"income",rows:[]},2000),/至少填写一笔/);
  assert.throws(()=>saveLedgerEntryBatch(state,{month:"2026-12",kind:"income",rows:[{name:"一".repeat(25),amountCents:100}]},2000),/1–24/);
  assert.deepEqual(state,original);
  assert.equal(Object.keys(state.entries).length,0);
});
test("分类同比和环比区分无数据、新增、持平、上涨、下降和本期缺失",()=>{
  let s=emptyLedgerState();s=addLedgerCategory(s,{name:"工资",kind:"income"},1000);s=addLedgerCategory(s,{name:"花呗",kind:"repayment"},1001);
  const salary=Object.values(s.categories).find(c=>c.name==="工资").id,huabei=Object.values(s.categories).find(c=>c.name==="花呗").id;
  s=setLedgerEntry(s,{month:"2025-12",categoryId:salary,amountCents:500000},2000);
  s=setLedgerEntry(s,{month:"2026-10",categoryId:salary,amountCents:800000},2001);
  s=setLedgerEntry(s,{month:"2026-11",categoryId:salary,amountCents:0},2002);
  s=setLedgerEntry(s,{month:"2026-12",categoryId:salary,amountCents:1000000},2003);
  let c=categoryComparison(s,salary,"2026-12");
  assert.equal(c.current.amountCents,1000000);assert.equal(c.mom.status,"new");assert.equal(c.mom.deltaCents,1000000);assert.equal(c.mom.percent,null);
  assert.equal(c.yoy.status,"up");assert.equal(c.yoy.percent,100);assert.equal(c.yoy.deltaCents,500000);
  c=categoryComparison(s,salary,"2026-11");assert.equal(c.mom.status,"down");assert.equal(c.mom.percent,-100);assert.equal(c.yoy.status,"base-missing");
  c=categoryComparison(s,huabei,"2026-12");assert.equal(c.current,null);assert.equal(c.mom.status,"current-missing");assert.equal(c.yoy.status,"current-missing");
  let zero=emptyLedgerState();zero=addLedgerCategory(zero,{name:"奖金",kind:"income"},1000);const bonus=Object.keys(zero.categories)[0];
  zero=setLedgerEntry(zero,{month:"2026-11",categoryId:bonus,amountCents:0},2000);zero=setLedgerEntry(zero,{month:"2026-12",categoryId:bonus,amountCents:0},2001);
  assert.equal(compareLedgerAmounts(entryFor(zero,"2026-12",bonus),entryFor(zero,"2026-11",bonus)).status,"zero-flat");
  assert.equal(compareLedgerAmounts(null,null).status,"current-missing");
  const history=categoryHistory(s,salary,"2026-12");assert.equal(history.length,12);assert.equal(history[0].month,"2026-01");assert.equal(history.at(-1).month,"2026-12");assert.equal(history.at(-1).amountCents,1000000);
});
test("近 12 个月合计趋势区分未录入与显式零元并覆盖跨年月份",()=>{
  let s=emptyLedgerState();
  s=addLedgerCategory(s,{name:"工资",kind:"income"},1000);s=addLedgerCategory(s,{name:"花呗",kind:"repayment"},1001);
  const byName=Object.fromEntries(Object.values(s.categories).map(c=>[c.name,c.id]));
  s=setLedgerEntry(s,{month:"2025-12",categoryId:byName["工资"],amountCents:500000},2000);
  s=setLedgerEntry(s,{month:"2025-12",categoryId:byName["花呗"],amountCents:100000},2001);
  s=setLedgerEntry(s,{month:"2026-01",categoryId:byName["工资"],amountCents:0},2002);
  s=setLedgerEntry(s,{month:"2026-02",categoryId:byName["工资"],amountCents:600000},2003);
  s=setLedgerEntry(s,{month:"2026-02",categoryId:byName["花呗"],amountCents:250000},2004);
  const history=ledgerHistory(s,"2026-02");
  assert.equal(history.length,12);assert.equal(history[0].month,"2025-03");assert.equal(history.at(-1).month,"2026-02");
  assert.deepEqual(history[0],{month:"2025-03",incomeTotal:null,repaymentTotal:null,savingsTotal:null,balanceCents:null,incomeRecorded:0,repaymentRecorded:0});
  assert.equal(history[9].month,"2025-12");assert.equal(history[9].incomeTotal,500000);assert.equal(history[9].repaymentTotal,100000);assert.equal(history[9].balanceCents,400000);
  assert.equal(history[10].month,"2026-01");assert.equal(history[10].incomeTotal,0);assert.equal(history[10].repaymentTotal,null);assert.equal(history[10].balanceCents,0);assert.equal(history[10].incomeRecorded,1);assert.equal(history[10].repaymentRecorded,0);
  assert.equal(history[11].incomeTotal,600000);assert.equal(history[11].repaymentTotal,250000);assert.equal(history[11].balanceCents,350000);
  assert.throws(()=>ledgerHistory(s,"2026-13"),/月份/);
});
test("趋势图坐标轴兼容负结余和全零金额",()=>{
  const mixed=createTrendScale([-350000,600000,250000],4);
  assert.ok(mixed.min<=-350000&&mixed.max>=600000);assert.ok(mixed.ticks.includes(0));assert.ok(mixed.ticks.length>=4);
  assert.equal(mixed.ticks.every((value,index,all)=>index===0||value>all[index-1]),true);
  const zero=createTrendScale([0,0,0],4);assert.equal(zero.min,0);assert.ok(zero.max>0);assert.ok(zero.ticks.includes(0));
});
test("标记为储蓄的支出计入当月支出并参与当月结余，年度结余不含储蓄",()=>{
  let s=emptyLedgerState();
  s=addLedgerCategory(s,{name:"工资",kind:"income"},1000);s=addLedgerCategory(s,{name:"花呗",kind:"repayment"},1001);s=addLedgerCategory(s,{name:"定期存款",kind:"repayment"},1002);
  const byName=Object.fromEntries(Object.values(s.categories).map(c=>[c.name,c.id]));
  s=setLedgerEntry(s,{month:"2026-12",categoryId:byName["工资"],amountCents:1000000},2000);
  s=setLedgerEntry(s,{month:"2026-12",categoryId:byName["花呗"],amountCents:35000},2001);
  s=setLedgerEntry(s,{month:"2026-12",categoryId:byName["定期存款"],amountCents:200000,isSavings:true},2002);
  const summary=ledgerSummary(s,"2026-12");
  assert.equal(summary.repaymentTotal,235000);assert.equal(summary.savingsTotal,200000);assert.equal(summary.expenseTotal,35000);assert.equal(summary.balanceCents,765000);
  const incomeSavings=setLedgerEntry(s,{month:"2026-12",categoryId:byName["工资"],amountCents:1000000,isSavings:true},2003);
  assert.equal(entryFor(incomeSavings,"2026-12",byName["工资"]).isSavings,false,"收入分类不会标记为储蓄");
  const history=ledgerHistory(s,"2026-12");
  assert.equal(history.at(-1).repaymentTotal,235000);assert.equal(history.at(-1).savingsTotal,200000);assert.equal(history.at(-1).balanceCents,765000);
  const catHistory=categoryHistory(s,byName["定期存款"],"2026-12");
  assert.equal(catHistory.at(-1).amountCents,200000);assert.equal(catHistory.at(-1).savingsCents,200000);assert.equal(catHistory.at(-1).isSavings,true);
  const legacy=structuredClone(s);delete legacy.entries[Object.keys(legacy.entries).find(id=>legacy.entries[id].categoryId===byName["定期存款"])].isSavings;
  assert.equal(validateLedgerState(legacy).entries[Object.keys(legacy.entries).find(id=>legacy.entries[id].categoryId===byName["定期存款"])].isSavings,false);
  const batch=saveLedgerEntryBatch(emptyLedgerState(),{month:"2026-12",kind:"repayment",rows:[{name:"定期存款",amountCents:50000,isSavings:true},{name:"花呗",amountCents:30000}]},3000);
  assert.equal(ledgerSummary(batch,"2026-12").savingsTotal,50000);assert.equal(ledgerSummary(batch,"2026-12").balanceCents,-80000);
  s=setLedgerEntry(s,{month:"2026-11",categoryId:byName["工资"],amountCents:500000},2004);
  s=setLedgerEntry(s,{month:"2025-12",categoryId:byName["工资"],amountCents:999999},2005);
  const annual=ledgerAnnualSummary(s,2026);
  assert.equal(annual.incomeTotal,1500000);assert.equal(annual.expenseTotal,235000);assert.equal(annual.savingsTotal,200000);assert.equal(annual.netExpense,35000);
  assert.equal(annual.balanceCents,1465000);assert.equal(annual.incomeMonths,2);assert.equal(annual.expenseMonths,1);
  assert.throws(()=>ledgerAnnualSummary(s,"2026"),/年份/);
});
test("同步合并按修改时间收敛，删除和改名不会被旧设备复活",()=>{
  let base=emptyLedgerState();base=addLedgerCategory(base,{name:"工资",kind:"income"},1000);const id=Object.keys(base.categories)[0];
  const a=setLedgerEntry(base,{month:"2026-12",categoryId:id,amountCents:100000},2000),b=setLedgerEntry(base,{month:"2026-12",categoryId:id,amountCents:200000},2001);
  const merged=mergeLedgerStates(a,b);assert.equal(entryFor(merged,"2026-12",id).amountCents,200000);assert.deepEqual(mergeLedgerStates(a,b),mergeLedgerStates(b,a));
  const removed=deleteLedgerEntry(merged,Object.keys(merged.entries)[0],3000);
  assert.equal(entryFor(mergeLedgerStates(removed,a),"2026-12",id),null);
  assert.equal(mergeLedgerStates(removed,a).entries[Object.keys(removed.entries)[0]].deleted,true);
  const renamed=renameLedgerCategory(merged,id,"工资收入",4000);assert.equal(mergeLedgerStates(renamed,a).categories[id].name,"工资收入");
  assert.equal(validateLedgerState(removed).version,LEDGER_FORMAT_VERSION);
});
test("金额解析、格式化、月份切换和备份校验",()=>{
  assert.equal(parseLedgerAmount("1,234.56"),123456);assert.equal(parseLedgerAmount("0"),0);assert.equal(parseLedgerAmount("12.3"),1230);
  for(const value of ["","-1","1.234",".5","abc","1e3"])assert.throws(()=>parseLedgerAmount(value),/金额/);
  assert.equal(formatLedgerCents(123456),"1,234.56");assert.equal(formatLedgerCents(5),"0.05");assert.equal(formatLedgerCents(-1234),"-12.34");
  assert.equal(shiftLedgerMonth("2026-01",-1),"2025-12");assert.equal(shiftLedgerMonth("2026-12",1),"2027-01");
  assert.throws(()=>validateLedgerState({version:1,categories:{},entries:{x:1}}),/记录格式/);
  let s=emptyLedgerState();s=addLedgerCategory(s,{name:"工资",kind:"income"},1000);const id=Object.keys(s.categories)[0];s=setLedgerEntry(s,{month:"2026-12",categoryId:id,amountCents:100},2000);
  const bad=structuredClone(s);bad.entries[Object.keys(bad.entries)[0]].amountCents=-1;assert.throws(()=>validateLedgerState(bad),/金额不正确/);
  const badKind=structuredClone(s);badKind.categories[id].kind="other";assert.throws(()=>validateLedgerState(badKind),/分类类型/);
  assert.throws(()=>setLedgerEntry(s,{month:"2026-13",categoryId:id,amountCents:100}),/月份/);
});
test("同一把 lulema 密钥稳定派生出不同的记账专用凭证",async()=>{
  const raw=createSyncKey(),other=createSyncKey(),derived=await deriveLedgerKey(raw);
  assert.match(derived,LEDGER_KEY_PATTERN);assert.equal(derived,await deriveLedgerKey(raw));assert.notEqual(derived,raw);assert.notEqual(derived,await deriveLedgerKey(other));assert.equal(derived.length,46);
});
test("记账客户端同步只发送派生凭证和发生变化的记录",async()=>{
  let s=emptyLedgerState();s=addLedgerCategory(s,{name:"工资",kind:"income"},1000);const categoryId=Object.keys(s.categories)[0];s=setLedgerEntry(s,{month:"2026-12",categoryId,amountCents:500000},2000);
  const originalFetch=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,options={})=>{calls.push({url:String(url),headers:options.headers,body:options.body?JSON.parse(options.body):null});if(String(url).endsWith("/api/ledger/state"))return new Response(JSON.stringify(emptyLedgerState()),{status:200,headers:{"Content-Type":"application/json"}});if(String(url).endsWith("/api/ledger/sync"))return new Response(JSON.stringify(s),{status:200,headers:{"Content-Type":"application/json"}});return new Response("{}",{status:404});};
  try{
    const raw=createSyncKey(),key=await deriveLedgerKey(raw),remote=await synchronizeLedger({apiUrl:"https://api.example",key},s);
    assert.equal(remote.entries[Object.keys(s.entries)[0]].amountCents,500000);assert.equal(calls.length,2);
    assert.equal(calls[0].headers.Authorization,`Bearer ${key}`);assert.ok(calls[0].headers.Authorization.startsWith("Bearer lf_"));assert.equal(calls[0].headers.Authorization.includes(raw),false);
    assert.equal(calls[1].body.version,LEDGER_FORMAT_VERSION);assert.equal(Object.keys(calls[1].body.entries).length,1);assert.equal(Object.keys(calls[1].body.categories).length,1);
  }finally{globalThis.fetch=originalFetch;}
});
