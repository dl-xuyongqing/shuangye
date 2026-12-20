import test from "node:test";
import assert from "node:assert/strict";
import {emptyLedgerState,addLedgerCategory,setLedgerEntry,deleteLedgerEntry,LEDGER_FORMAT_VERSION} from "../src/ledger-model.js";
import {emptyState,setRecord,deleteRecord,setRecovery,FORMAT_VERSION} from "../src/model.js";
import {createLedgerSyncBatch,ledgerSyncSnapshot,createRhythmSyncBatch,rhythmSyncSnapshot,saveSyncSnapshot,loadSyncSnapshot,clearSyncSnapshot} from "../src/sync-batch.js";
import {deriveLedgerKey,pushLedgerBatch,fetchLedgerState} from "../src/ledger-cloud.js";
import {pushCloudBatch,fetchCloudState} from "../src/cloud.js";
import {createSyncKey} from "../src/model.js";

test("记账批量同步只汇总快照后变化的分类和金额记录",()=>{
  let state=emptyLedgerState();
  state=addLedgerCategory(state,{name:"工资",kind:"income"},1000);
  const salaryId=Object.keys(state.categories)[0];
  state=setLedgerEntry(state,{month:"2026-12",categoryId:salaryId,amountCents:500000},2000);
  const salaryEntryId=Object.keys(state.entries)[0];
  const snapshot=ledgerSyncSnapshot(state);
  assert.equal(createLedgerSyncBatch(state,snapshot).count,0);

  state=addLedgerCategory(state,{name:"花呗",kind:"repayment"},3000);
  const huabeiId=Object.keys(state.categories).find(id=>id!==salaryId);
  state=setLedgerEntry(state,{month:"2026-12",categoryId:salaryId,amountCents:600000},4000);
  state=setLedgerEntry(state,{month:"2026-12",categoryId:huabeiId,amountCents:100000},5000);
  const batch=createLedgerSyncBatch(state,snapshot);
  assert.equal(batch.count,3);
  assert.equal(batch.state.version,LEDGER_FORMAT_VERSION);
  assert.deepEqual(Object.keys(batch.state.categories),[huabeiId]);
  assert.equal(batch.state.categories[huabeiId].name,"花呗");
  assert.equal(batch.state.entries[salaryEntryId].amountCents,600000);
  assert.equal(Object.keys(batch.state.entries).length,2);

  const uploaded=ledgerSyncSnapshot(state);
  assert.equal(createLedgerSyncBatch(state,uploaded).count,0);
  state=deleteLedgerEntry(state,salaryEntryId,6000);
  const deletion=createLedgerSyncBatch(state,uploaded);
  assert.equal(deletion.count,1);
  assert.equal(deletion.state.entries[salaryEntryId].deleted,true);
  const complete=ledgerSyncSnapshot(state);
  assert.equal(createLedgerSyncBatch(state,complete).count,0);
  assert.ok(createLedgerSyncBatch(state,null).count>=Object.keys(state.categories).length+Object.keys(state.entries).length);
});

test("节奏记录批量同步只汇总变化的记录和计时设置",()=>{
  let state=emptyState();
  state=setRecord(state,"2026-01-01","reset","2026-01-01T08:00:00.000Z",1000);
  const firstId=Object.keys(state.records)[0];
  state=setRecovery(state,"2026-01-01T09:00:00.000Z",2000);
  const snapshot=rhythmSyncSnapshot(state);
  assert.equal(createRhythmSyncBatch(state,snapshot).count,0);

  state=setRecord(state,"2026-01-02","restrained","2026-01-02T08:00:00.000Z",3000);
  const secondId=Object.keys(state.records).find(id=>id!==firstId);
  state=deleteRecord(state,firstId,4000);
  const batch=createRhythmSyncBatch(state,snapshot);
  assert.equal(batch.count,2);
  assert.equal(batch.state.version,FORMAT_VERSION);
  assert.deepEqual(Object.keys(batch.state.records).sort(),[firstId,secondId].sort());
  assert.equal(batch.state.records[firstId].status,null);
  assert.equal(batch.state.recovery,null);

  const uploaded=rhythmSyncSnapshot(state);
  assert.equal(createRhythmSyncBatch(state,uploaded).count,0);
  state=setRecovery(state,"2026-01-02T10:00:00.000Z",5000);
  const withRecovery=createRhythmSyncBatch(state,uploaded);
  assert.equal(withRecovery.count,1);
  assert.equal(withRecovery.state.recovery.start,"2026-01-02T10:00:00.000Z");
  assert.equal(Object.keys(withRecovery.state.records).length,0);
  assert.equal(createRhythmSyncBatch(state,rhythmSyncSnapshot(state)).count,0);
});

test("同步快照按云端连接隔离保存，断开时清除",()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  const snapshot={categories:{cat_one:"mutation_one"},entries:{}};
  saveSyncSnapshot(storage,"test:snapshot","https://api.example\nlf_one",snapshot);
  assert.deepEqual(loadSyncSnapshot(storage,"test:snapshot","https://api.example\nlf_one"),snapshot);
  assert.equal(loadSyncSnapshot(storage,"test:snapshot","https://api.example\nlf_two"),null);
  clearSyncSnapshot(storage,"test:snapshot");
  assert.equal(loadSyncSnapshot(storage,"test:snapshot","https://api.example\nlf_one"),null);
});

test("记账批量上传只发送一次 POST 且只包含待同步的记录",async()=>{
  let state=emptyLedgerState();
  state=addLedgerCategory(state,{name:"工资",kind:"income"},1000);
  const categoryId=Object.keys(state.categories)[0];
  state=setLedgerEntry(state,{month:"2026-12",categoryId,amountCents:500000},2000);
  const snapshot=ledgerSyncSnapshot(state);
  state=setLedgerEntry(state,{month:"2026-12",categoryId,amountCents:600000},3000);
  const batch=createLedgerSyncBatch(state,snapshot);
  const calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    calls.push({url:String(url),method:options.method||"GET",headers:options.headers,body:options.body?JSON.parse(options.body):null});
    return new Response(JSON.stringify(state),{status:200,headers:{"Content-Type":"application/json"}});
  };
  try{
    const raw=createSyncKey(),key=await deriveLedgerKey(raw),connection={apiUrl:"https://api.example",key};
    const remote=await pushLedgerBatch(connection,batch.state);
    assert.equal(remote.entries[Object.keys(state.entries)[0]].amountCents,600000);
    assert.equal(calls.length,1);
    assert.equal(calls[0].method,"POST");
    assert.ok(calls[0].url.endsWith("/api/ledger/sync"));
    assert.equal(calls[0].headers.Authorization,`Bearer ${key}`);
    assert.equal(Object.keys(calls[0].body.categories).length,0);
    assert.equal(Object.keys(calls[0].body.entries).length,1);

    calls.length=0;
    await fetchLedgerState(connection);
    assert.equal(calls.length,1);
    assert.equal(calls[0].method,"GET");
    assert.ok(calls[0].url.endsWith("/api/ledger/state"));
  }finally{globalThis.fetch=originalFetch;}
});

test("节奏记录批量上传只发送一次 POST 且只包含待同步的记录",async()=>{
  let state=emptyState();
  state=setRecord(state,"2026-01-01","reset","2026-01-01T08:00:00.000Z",1000);
  const firstId=Object.keys(state.records)[0];
  const snapshot=rhythmSyncSnapshot(state);
  state=setRecord(state,"2026-01-02","restrained","2026-01-02T08:00:00.000Z",2000);
  state=deleteRecord(state,firstId,3000);
  state=setRecovery(state,"2026-01-02T09:00:00.000Z",4000);
  const batch=createRhythmSyncBatch(state,snapshot);
  const calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options={})=>{
    calls.push({url:String(url),method:options.method||"GET",headers:options.headers,body:options.body?JSON.parse(options.body):null});
    return new Response(JSON.stringify(state),{status:200,headers:{"Content-Type":"application/json"}});
  };
  try{
    const key=createSyncKey(),connection={apiUrl:"https://api.example",key};
    const remote=await pushCloudBatch(connection,batch.state);
    assert.equal(remote.records[firstId].status,null);
    assert.equal(calls.length,1);
    assert.equal(calls[0].method,"POST");
    assert.ok(calls[0].url.endsWith("/api/v2/sync"));
    assert.equal(calls[0].headers.Authorization,`Bearer ${key}`);
    assert.equal(Object.keys(calls[0].body.records).length,2);
    assert.equal(calls[0].body.recovery.start,"2026-01-02T09:00:00.000Z");

    calls.length=0;
    await fetchCloudState(connection);
    assert.equal(calls.length,1);
    assert.equal(calls[0].method,"GET");
    assert.ok(calls[0].url.endsWith("/api/v2/state"));
  }finally{globalThis.fetch=originalFetch;}
});
