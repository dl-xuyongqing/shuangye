import {emptyState,validateState} from "./model.js";
// 「双页」使用自己的本机存储键；首次打开时自动迁移改名前的 lulema-v2 数据。
export const STATE_KEY="shuangye:state:v1";
export const CLOUD_KEY="shuangye:cloud:v1";
export const SYNC_SNAPSHOT_KEY="shuangye:sync-snapshot:v1";
export const LEGACY_STATE_KEY="lulema-v2:state:v1";
export const LEGACY_CLOUD_KEY="lulema-v2:cloud:v1";
function readWithMigration(storage,key,legacyKey){
  let raw=storage.getItem(key);
  if(!raw){raw=storage.getItem(legacyKey);if(raw){try{storage.setItem(key,raw);}catch{}}}
  return raw;
}
export function loadState(storage=localStorage) {
  const raw=readWithMigration(storage,STATE_KEY,LEGACY_STATE_KEY);
  return raw?validateState(JSON.parse(raw)):emptyState();
}
export function saveState(state,storage=localStorage) { storage.setItem(STATE_KEY,JSON.stringify(state)); }
export function loadCloud(storage=localStorage) {
  const raw=readWithMigration(storage,CLOUD_KEY,LEGACY_CLOUD_KEY);
  if(!raw) return null;
  const value=JSON.parse(raw);
  if(!value||typeof value.apiUrl!=="string"||typeof value.key!=="string") return null;
  return value;
}
export function saveCloud(value,storage=localStorage) {
  if(value) storage.setItem(CLOUD_KEY,JSON.stringify(value));
  else {storage.removeItem(CLOUD_KEY);storage.removeItem(LEGACY_CLOUD_KEY);}
}
