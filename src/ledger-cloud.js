import {LEDGER_FORMAT_VERSION,mergeLedgerStates,validateLedgerState} from "./ledger-model.js";

// 同一把 lulema 密钥按固定标签派生记账专用凭证；服务端只认派生凭证访问账本空间。
export async function deriveLedgerKey(rawKey){
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey("raw",encoder.encode(rawKey),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode("lulema-ledger:v1")));
  let binary="";for(const byte of signature)binary+=String.fromCharCode(byte);
  return "lf_"+btoa(binary).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
async function requestLedgerCloud(connection,path,options={}){
  const headers={Authorization:`Bearer ${connection.key}`,Accept:"application/json",...options.headers};
  if(options.body)headers["Content-Type"]="application/json";
  let response;
  try{response=await fetch(`${connection.apiUrl}${path}`,{...options,headers,cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000)});}
  catch{throw new Error(navigator.onLine===false?"当前离线，恢复网络后请点击“批量同步”":"无法连接云端，请检查服务地址、网络和允许访问的网站配置");}
  const data=await response.json().catch(()=>null);
  if(response.status===404)throw new Error("云端需要升级：请执行数据库迁移并重新部署 Worker");
  if(!response.ok)throw new Error(data?.error||`云端返回错误（${response.status}）`);
  return data;
}
export async function fetchLedgerState(connection){
  return validateLedgerState(await requestLedgerCloud(connection,"/api/ledger/state"));
}
export async function pushLedgerBatch(connection,changed){
  return validateLedgerState(await requestLedgerCloud(connection,"/api/ledger/sync",{method:"POST",body:JSON.stringify(changed)}));
}
export async function synchronizeLedger(connection,local){
  const remote=await fetchLedgerState(connection);
  const merged=mergeLedgerStates(local,remote),changed={version:LEDGER_FORMAT_VERSION,categories:{},entries:{}};
  for(const [id,category] of Object.entries(merged.categories))if(category.mutationId!==remote.categories[id]?.mutationId)changed.categories[id]=category;
  for(const [id,entry] of Object.entries(merged.entries))if(entry.mutationId!==remote.entries[id]?.mutationId)changed.entries[id]=entry;
  if(!Object.keys(changed.categories).length&&!Object.keys(changed.entries).length)return remote;
  return pushLedgerBatch(connection,changed);
}
