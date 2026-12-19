import test from "node:test";
import assert from "node:assert/strict";
import {emptyState,setRecord} from "../src/model.js";
import {STATE_KEY,CLOUD_KEY,LEGACY_STATE_KEY,LEGACY_CLOUD_KEY,loadState,saveState,loadCloud,saveCloud} from "../src/storage.js";
import {emptyLedgerState,addLedgerCategory} from "../src/ledger-model.js";
import {LEDGER_STATE_KEY,LEDGER_CLOUD_KEY,LEGACY_LEDGER_STATE_KEY,LEGACY_LEDGER_CLOUD_KEY,loadLedgerState,saveLedgerState,loadLedgerCloud,saveLedgerCloud} from "../src/ledger-storage.js";
function memoryStorage(initial={}){const values=new Map(Object.entries(initial));return {getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key),has:key=>values.has(key)};}
test("改名前的本机打卡数据自动迁移到 shuangye 存储键",()=>{
  const original=setRecord(emptyState(),"2026-11-01","reset","2026-11-01T08:00:00Z",1),storage=memoryStorage({[LEGACY_STATE_KEY]:JSON.stringify(original)});
  const loaded=loadState(storage);assert.deepEqual(loaded,original);assert.equal(storage.has(STATE_KEY),true);assert.equal(storage.has(LEGACY_STATE_KEY),true);
  const changed=setRecord(loaded,"2026-11-02","restrained","2026-11-02T08:00:00Z",2);saveState(changed,storage);assert.deepEqual(loadState(storage),changed);
});
test("改名前的本机账本自动迁移，旧存储键不会重新复活已断开的连接",()=>{
  let ledger=emptyLedgerState();ledger=addLedgerCategory(ledger,{name:"工资",kind:"income"},1000);const raw=JSON.stringify(ledger),storage=memoryStorage({[LEGACY_LEDGER_STATE_KEY]:raw});
  assert.deepEqual(loadLedgerState(storage),ledger);assert.equal(storage.has(LEDGER_STATE_KEY),true);
  const cloud={apiUrl:"https://api.example",key:"lf_"+ "a".repeat(43)},legacyCloud={apiUrl:"https://old.example",key:"lu_"+"b".repeat(32)};
  const cloudStorage=memoryStorage({[LEGACY_CLOUD_KEY]:JSON.stringify(legacyCloud),[LEGACY_LEDGER_CLOUD_KEY]:JSON.stringify(cloud)});
  assert.deepEqual(loadCloud(cloudStorage),legacyCloud);assert.equal(cloudStorage.has(CLOUD_KEY),true);
  saveCloud(null,cloudStorage);assert.equal(cloudStorage.has(CLOUD_KEY),false);assert.equal(cloudStorage.has(LEGACY_CLOUD_KEY),false);assert.equal(loadCloud(cloudStorage),null);
  assert.deepEqual(loadLedgerCloud(cloudStorage),cloud);assert.equal(cloudStorage.has(LEDGER_CLOUD_KEY),true);
  saveLedgerCloud(null,cloudStorage);assert.equal(loadLedgerCloud(cloudStorage),null);assert.equal(cloudStorage.has(LEDGER_CLOUD_KEY),false);
});
