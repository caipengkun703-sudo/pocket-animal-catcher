import {GAME_VERSION} from '../../game/web-version.mjs';
import {eventData, encodeCSV, SCOPES} from './events.mjs';

const DATABASE = 'animal-catcher-analytics-v1-';
const local = () => { try {return globalThis.localStorage;} catch {return null;} };
const id = () => globalThis.crypto.randomUUID();
function openDatabase(factory, scope) {
  return new Promise((resolve,reject)=>{
    if (!factory) throw Error('浏览器无法使用本地事件存储');
    const request = factory.open(DATABASE+scope,1);
    request.onupgradeneeded = () => {
      const db=request.result;
      db.createObjectStore('profile');
      const events=db.createObjectStore('events',{autoIncrement:true});
      events.createIndex('byId','eventId',{unique:true});
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
}
function transaction(db, names, mode, run) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(names,mode);
    let value;
    tx.onabort=()=>reject(tx.error??Error('本地行为记录写入失败'));
    tx.oncomplete=()=>resolve(value);
    run(tx, result=>{value=result;});
  });
}

export function createAnalyticsService(scope, {
  factory=globalThis.indexedDB, storage=local(), now=Date.now, uuid=id, eventStore, version=GAME_VERSION
}={}) {
  if (!SCOPES.includes(scope)) throw Error('未知事件数据空间');
  const pageId=uuid(), journalPrefix=DATABASE+scope+':exit:', pageJournal=journalPrefix+pageId;
  let dbPromise, tail=Promise.resolve(), muted=false, lastError=null;
  const pending=new Map();
  function database() {
    if (!dbPromise) dbPromise=openDatabase(factory,scope).then(db=>{
      db.onversionchange=()=>{db.close();dbPromise=null;};
      return db;
    }).catch(error=>{dbPromise=null;throw error;});
    return dbPromise;
  }
  async function persist(row) {
    if(eventStore)return eventStore.append({...row,scope});
    const db=await database();
    return transaction(db,['profile','events'],'readwrite',tx=>{
      const profile=tx.objectStore('profile'), events=tx.objectStore('events');
      const get=profile.get('anonymous');
      get.onsuccess=()=>{
        const playerId=get.result??uuid();
        if (!get.result) profile.put(playerId,'anonymous');
        const check=events.index('byId').getKey(row.eventId);
        check.onsuccess=()=>{if(check.result===undefined)events.add({...row,scope,playerId});};
      };
    });
  }
  function queue(row) {
    if (pending.has(row.eventId)) return;
    pending.set(row.eventId,row);
    tail=tail.then(async ()=>{
      try {await persist(row);pending.delete(row.eventId);}
      catch(error){lastError=error;}
    });
  }
  function record(type, params={}, session=null, key=null) {
    if (muted) return false;
    try {
      const data=eventData(type,params,session);
      if(key!==null && (typeof key!=='string'||!/^[\w:-]{1,180}$/.test(key)))throw Error('行为去重标识无效');
      const eventId=key===null?uuid():[type,data.sessionId??'-',key].join(':');
      queue({...data,eventId,gameVersion:version,pageId,time:new Date(now()).toISOString()});
      return true;
    } catch(error){lastError=error;return false;}
  }
  function saveJournal(){
    if(!storage||muted||!pending.size)return;
    try{storage.setItem(pageJournal,JSON.stringify([...pending.values()]));}catch(error){lastError=error;}
  }
  // pagehide can terminate pending IDB writes. Replay our own bounded-format
  // journal idempotently on the next visit; do not clear another live tab's update.
  function recoverJournals() {
    if(!storage)return;
    try {
      const keys=[];
      for(let i=0;i<storage.length;i++){
        const key=storage.key(i);
        if(key?.startsWith(journalPrefix))keys.push(key);
      }
      for(const key of keys){
        const snapshot=storage.getItem(key);
        if(!snapshot)continue;
        let rows;
        try{rows=JSON.parse(snapshot);if(!Array.isArray(rows))continue;}catch{continue;}
        const ids=[];
        for(const row of rows){
          if(typeof row?.eventId!=='string'||!/^[\w:-]{1,340}$/.test(row.eventId)||!Number.isFinite(Date.parse(row.time)))continue;
          try{
            const data=eventData(row.type,row.params,row);
            queue({...data,eventId:row.eventId,pageId:row.pageId??null,gameVersion:row.gameVersion??null,time:new Date(row.time).toISOString()});ids.push(row.eventId);
          }catch{/* Ignore malformed records in this journal. */}
        }
        tail=tail.then(()=>{
          if(ids.every(eventId=>!pending.has(eventId))&&storage.getItem(key)===snapshot)storage.removeItem(key);
        }).catch(error=>{lastError=error;});
      }
    }catch(error){lastError=error;}
  }
  recoverJournals();
  async function rows(){
    await tail;
    // Retry transient storage failures when the user asks for an export.
    for (const row of [...pending.values()]) {await persist(row);pending.delete(row.eventId);}
    if(eventStore)return eventStore.rows();
    const db=await database();
    return transaction(db,['events'],'readonly',(tx,set)=>{
      const request=tx.objectStore('events').getAll();request.onsuccess=()=>set(request.result);
    });
  }
  async function exportData(format='json'){
    const events=await rows();
    if(format==='csv')return encodeCSV(events);
    if(format!=='json')throw Error('导出格式无效');
    return {format:'animal-catcher-local-events',version:1,scope,exportedAt:new Date(now()).toISOString(),events};
  }
  async function reset(){
    if(scope!=='internal')throw Error('仅内部测试空间可重置');
    if(eventStore){await tail;await eventStore.clear();pending.clear();return;}
    muted=true; // prevent the outgoing page from recreating the profile on pagehide.
    try{
      await tail;
      const db=await database();
      await transaction(db,['events','profile'],'readwrite',tx=>{tx.objectStore('events').clear();tx.objectStore('profile').clear();});
      pending.clear();
      if(storage)for(let i=storage.length-1;i>=0;i--){const k=storage.key(i);if(k?.startsWith(journalPrefix))storage.removeItem(k);}
    }catch(error){muted=false;throw error;}
  }
  async function download(format) {
    const data=await exportData(format);
    const blob=new Blob([format==='csv'?data:JSON.stringify(data,null,2)],{type:format==='csv'?'text/csv;charset=utf-8':'application/json'});
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download='animal-catcher-events-'+scope+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function settled(s){
    if(s && Number.isSafeInteger(s.settledAt)&&Number.isSafeInteger(s.createdAt))
      record('challenge_settled',{result:s.status,elapsedMs:Math.max(0,s.settledAt-s.createdAt)},s,'final');
  }
  return {record,settled,exportData,download,reset,saveJournal,scope,pageId,get lastError(){return lastError;}};
}
