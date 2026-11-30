import {clone,completeLevel,emptyLibrary,emptyPlayer} from './model.mjs';
export const DATABASE='animal-catcher-operations-v1';
export const EXPERT_DATABASE=DATABASE+'-expert100';

export function openPlayerDB(indexedDB,name) {
  return new Promise((resolve,reject)=>{
    if(!indexedDB){reject(Error('IndexedDB不可用，无法读取本地存档'));return;}
    const request=indexedDB.open(name,2);
    let blocked=false;
    request.onupgradeneeded=()=>{
      for(const key of ['workspace','published','player','economy','economyConfig'])
        if(!request.result.objectStoreNames.contains(key))request.result.createObjectStore(key);
    };
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{blocked=true;reject(Error('资料库被旧标签页占用，请关闭后重试'));};
    request.onsuccess=()=>{
      const db=request.result;
      if(blocked){db.close();return;}
      db.onversionchange=()=>db.close();
      resolve(db);
    };
  });
}

export function playerDatabaseView(db,catalogKey) {
  function read(store) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store);
      const request=tx.objectStore(store).get(store==='player'?'current':catalogKey);
      request.onsuccess=()=>resolve(request.result??(store==='player'?emptyPlayer():emptyLibrary()));
      request.onerror=()=>reject(request.error);
    });
  }
  function transaction(stores,action) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(stores,'readwrite');
      let result,error;
      const fail=reason=>{error=reason;tx.abort();};
      tx.oncomplete=()=>resolve(clone(result));
      tx.onabort=()=>reject(error??tx.error??Error('存储事务已回滚'));
      tx.onerror=()=>{};
      try{action(tx,value=>{result=value;},fail);}catch(reason){fail(reason);}
    });
  }
  function recordResult(session,outcome) {
    return transaction(['published','player'],(tx,set,fail)=>{
      const catalog=tx.objectStore('published').get(catalogKey);
      const playerStore=tx.objectStore('player');
      const player=playerStore.get('current');
      // Requests are queued on this transaction; the catalog read completes first.
      player.onsuccess=()=>{
        try{
          const updated=completeLevel(catalog.result??emptyLibrary(),player.result??emptyPlayer(),session,outcome);
          if(updated.recorded)playerStore.put(updated.player,'current');
          set(updated);
        }catch(reason){fail(reason);}
      };
    });
  }
  return {read,transaction,records:{close:()=>db.close(),readPlayer:()=>read('player'),recordResult}};
}

export async function openPlayerRecords({indexedDB=globalThis.indexedDB,name=EXPERT_DATABASE,catalogKey}) {
  return playerDatabaseView(await openPlayerDB(indexedDB,name),catalogKey).records;
}
