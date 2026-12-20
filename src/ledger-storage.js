import {emptyLedgerState,validateLedgerState} from "./ledger-model.js";
export const LEDGER_STATE_KEY="shuangye:ledger:state:v1";
export const LEDGER_CLOUD_KEY="shuangye:ledger:cloud:v1";
export const LEDGER_SYNC_SNAPSHOT_KEY="shuangye:ledger:sync-snapshot:v1";
export const LEGACY_LEDGER_STATE_KEY="lulema-v2:ledger:state:v1";
export const LEGACY_LEDGER_CLOUD_KEY="lulema-v2:ledger:cloud:v1";
function readWithMigration(storage,key,legacyKey){
  let raw=storage.getItem(key);
  if(!raw){raw=storage.getItem(legacyKey);if(raw){try{storage.setItem(key,raw);}catch{}}}
  return raw;
}
export function loadLedgerState(storage=localStorage){
  const raw=readWithMigration(storage,LEDGER_STATE_KEY,LEGACY_LEDGER_STATE_KEY);
  return raw?validateLedgerState(JSON.parse(raw)):emptyLedgerState();
}
export function saveLedgerState(state,storage=localStorage){storage.setItem(LEDGER_STATE_KEY,JSON.stringify(state));}
export function loadLedgerCloud(storage=localStorage){
  const raw=readWithMigration(storage,LEDGER_CLOUD_KEY,LEGACY_LEDGER_CLOUD_KEY);
  if(!raw)return null;
  const value=JSON.parse(raw);
  return value&&typeof value.apiUrl==="string"&&typeof value.key==="string"?{apiUrl:value.apiUrl,key:value.key}:null;
}
export function saveLedgerCloud(value,storage=localStorage){
  if(value)storage.setItem(LEDGER_CLOUD_KEY,JSON.stringify(value));
  else{storage.removeItem(LEDGER_CLOUD_KEY);storage.removeItem(LEGACY_LEDGER_CLOUD_KEY);}
}
