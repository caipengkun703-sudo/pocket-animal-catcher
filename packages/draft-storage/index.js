import {assertDraft,clone} from '../editor-model/index.js';
export const DATABASE_NAME='animal-catcher-editor-drafts';
export class DraftConflictError extends Error {constructor(){super('草稿已在其他窗口更新或删除。请导出当前草稿备份，再刷新读取最新版本。');this.name='DraftConflictError';}}
export async function openDraftStore({indexedDB=globalThis.indexedDB,name=DATABASE_NAME,timeoutMs=8000}={}) {
 if(!indexedDB)throw Error('浏览器不支持或禁止 IndexedDB。草稿仍可导出到文件。');
 const db=await new Promise((resolve,reject)=>{
  let expired=false;const req=indexedDB.open(name,1);
  const timer=setTimeout(()=>{expired=true;reject(Error('打开草稿存储超时，请关闭其他编辑器窗口后重试。'));},timeoutMs);
  const fail=error=>{expired=true;clearTimeout(timer);reject(error);};
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('drafts'))req.result.createObjectStore('drafts',{keyPath:'id'});};
  req.onerror=()=>fail(req.error||Error('草稿数据库打开失败'));
  req.onblocked=()=>fail(Error('草稿存储升级被其他窗口占用，请关闭旧编辑器窗口。'));
  req.onsuccess=()=>{clearTimeout(timer);if(expired){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
 });
 function transaction(mode,action){return new Promise((resolve,reject)=>{
  let result,error;let tx;try{tx=db.transaction('drafts',mode);const store=tx.objectStore('drafts');action(store,value=>{result=value;},reason=>{error=reason;tx.abort();});}
  catch(e){reject(e);return;}
  tx.oncomplete=()=>resolve(result); // Request success is not a committed save.
  tx.onabort=()=>reject(error||tx.error||Error('草稿事务已中止，数据未保存'));
  tx.onerror=()=>{error??=tx.error;};
 });}
 return {
  async list(){const rows=await transaction('readonly',(s,done)=>{const req=s.getAll();req.onsuccess=()=>done(req.result);});return rows.map(row=>({draft:clone(assertDraft(row.draft)),version:row.version}));},
  async get(id){return transaction('readonly',(s,done,fail)=>{const req=s.get(id);req.onsuccess=()=>{try{done(req.result?{draft:clone(assertDraft(req.result.draft)),version:req.result.version}:null);}catch(e){fail(e);}};});},
  async save(value,expectedVersion=null){const draft=clone(assertDraft(value));return transaction('readwrite',(s,done,fail)=>{
   const req=s.get(draft.id);req.onsuccess=()=>{
    const existing=req.result;
    if((existing?.version??null)!==expectedVersion){fail(new DraftConflictError());return;}
    const version=(expectedVersion??0)+1;s.put({id:draft.id,version,draft});done(version);
   };
  });},
  async remove(id,expectedVersion){return transaction('readwrite',(s,done,fail)=>{const req=s.get(id);req.onsuccess=()=>{if((req.result?.version??null)!==expectedVersion){fail(new DraftConflictError());return;}s.delete(id);done(undefined);};});},
  close(){db.close();}
 };
}
/** Per-document serialized autosave. An old completion never marks a newer edit saved. */
export function createSaveCoordinator(store,onStatus=()=>{},delay=450){
 const entries=new Map();let disposed=false;
 const emit=(e,status,error='')=>{e.status=status;e.error=error;onStatus(e.latest.id,{status,error,savedRevision:e.savedRevision,version:e.version});};
 function register(draft,version=null){const e={latest:clone(draft),version,savedRevision:version===null?-1:draft.revision,timer:null,inFlight:null,status:version===null?'unsaved':'saved',error:''};entries.set(draft.id,e);emit(e,e.status);}
 function changed(draft){if(disposed)throw Error('保存队列已关闭');if(!entries.has(draft.id))register(draft);const e=entries.get(draft.id);e.latest=clone(assertDraft(draft));clearTimeout(e.timer);emit(e,'unsaved');e.timer=setTimeout(()=>{flush(draft.id).catch(()=>{});},delay);}
 function flush(id){const e=entries.get(id);if(!e)return Promise.resolve();clearTimeout(e.timer);e.timer=null;if(e.inFlight)return e.inFlight;
  const run=async()=>{while(e.latest.revision!==e.savedRevision){const snapshot=clone(e.latest);emit(e,'saving');try{const version=await store.save(snapshot,e.version);e.version=version;e.savedRevision=snapshot.revision;emit(e,e.latest.revision===e.savedRevision?'saved':'unsaved');}catch(error){emit(e,'error',error instanceof Error?error.message:String(error));throw error;}}};
  e.inFlight=run().finally(()=>{e.inFlight=null;});return e.inFlight;
 }
 return {register,changed,flush,
  async flushAll(){await Promise.all([...entries.keys()].map(flush));},
  async remove(id){const e=entries.get(id);if(!e)return;clearTimeout(e.timer);if(e.inFlight)await e.inFlight;await store.remove(id,e.version);entries.delete(id);},
  get hasUnsaved(){return [...entries.values()].some(e=>e.latest.revision!==e.savedRevision);},
  state(id){const e=entries.get(id);return e?{status:e.status,error:e.error,savedRevision:e.savedRevision,version:e.version}:null;},
  dispose(){disposed=true;for(const e of entries.values())clearTimeout(e.timer);}
 };
}
