// 批量同步只准备本机相对上次同步快照有变化的记录。
// 快照只保存每条记录的 mutationId，避免把整份账本 / 记录再存一遍。
function mutationMap(items){return Object.fromEntries(Object.entries(items||{}).map(([id,item])=>[id,item.mutationId]));}
function changedRecords(items,snapshot={}){
  const changed={};
  for(const [id,item] of Object.entries(items||{}))if(snapshot[id]!==item.mutationId)changed[id]=item;
  return changed;
}
export function ledgerSyncSnapshot(state){
  return {categories:mutationMap(state.categories),entries:mutationMap(state.entries)};
}
export function createLedgerSyncBatch(state,snapshot=null){
  const categories=changedRecords(state.categories,snapshot?.categories),entries=changedRecords(state.entries,snapshot?.entries);
  return {
    state:{version:state.version,categories,entries},
    count:Object.keys(categories).length+Object.keys(entries).length,
  };
}
export function rhythmSyncSnapshot(state){
  return {records:mutationMap(state.records),recovery:state.recovery?.mutationId||null};
}
export function createRhythmSyncBatch(state,snapshot=null){
  const records=changedRecords(state.records,snapshot?.records);
  const recovery=state.recovery&&snapshot?.recovery!==state.recovery.mutationId?state.recovery:null;
  return {
    state:{version:state.version,records,recovery},
    count:Object.keys(records).length+(recovery?1:0),
  };
}
export function loadSyncSnapshot(storage,key,scope){
  try{
    const raw=storage.getItem(key);if(!raw)return null;
    const saved=JSON.parse(raw);
    return saved?.scope===scope&&saved.snapshot&&typeof saved.snapshot==="object"?saved.snapshot:null;
  }catch{return null;}
}
export function saveSyncSnapshot(storage,key,scope,snapshot){
  try{storage.setItem(key,JSON.stringify({scope,snapshot}));}catch{}
}
export function clearSyncSnapshot(storage,key){
  try{storage.removeItem(key);}catch{}
}
