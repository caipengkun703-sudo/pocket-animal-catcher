import {emptyPlayer} from '../operations/model.mjs';
import {openPlayerDB} from '../operations/player-store.mjs';
import {AUTO_RECOVERY,PREF_KEYS,SAVE_EPOCH,SAVE_METADATA,VERSION,recordIssue,validatePreferences,validateRecords} from './model.mjs';

const PENDING = 'player-save:pending-preferences';
const UNDO_IMPORT = 'player-save:before-import';
const equal = (left,right) => JSON.stringify(left) === JSON.stringify(right);
export function readPreferences(storage) {
  return Object.fromEntries(Object.entries(PREF_KEYS).map(([name,key])=>[name,storage?.getItem(key) ?? null]));
}
// Write within the same transaction that authorizes the player's action. This also covers
// a crash after the engine has committed a move but before its animation finishes.
export function commitGameplay(tx, before, next, checkpoint) {
  const store=tx.objectStore('economy');
  if(checkpoint && before.economy) {
    let storage;
    try { storage=globalThis.localStorage; } catch { /* IndexedDB remains usable in this browser. */ }
    const previous={player:before.player??emptyPlayer(),economy:before.economy,preferences:readPreferences(storage)};
    validateRecords(previous);
    validatePreferences(previous.preferences);
    store.put(previous,AUTO_RECOVERY);
  }
  store.put(next.state,'current');
  const playerChanged=!equal(next.player,before.player??emptyPlayer());
  if(playerChanged){
    validateRecords({player:next.player,economy:null});
    for(const [animalId,unlock] of Object.entries(next.player.unlocked)){
      if(!Object.hasOwn(before.player?.unlocked??{},animalId)&&!Object.hasOwn(next.player.completed,unlock.levelId))
        throw Error('本次动物解锁缺少对应的通关记录');
    }
    tx.objectStore('player').put(next.player,'current');
  }
  store.put({version:VERSION,hasPlayer:before.player!==undefined || playerChanged,hasEconomy:true},SAVE_METADATA);
}
function current(records,storage) {
  // IndexedDB returns undefined for an absent value; explicit null in an existing record is corruption.
  const issue=recordIssue(records);
  return {player:records.player === undefined ? emptyPlayer() : records.player,issue,
    economy:records.economy === undefined ? null : records.economy,
    preferences:readPreferences(storage),generation:records.generation ?? 0,invalidEconomy:records.economy===null};
}
const currentKeys = {player:['player','current'],economy:['economy','current'],generation:['economy',SAVE_EPOCH],meta:['economy',SAVE_METADATA]};
function transact(db, mode, stores, keys, work) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode), records={};
    let count=Object.keys(keys).length,result,failure;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(failure ?? tx.error ?? Error('存档事务已回滚'));
    tx.onerror=()=>{};
    const fail=error=>{failure=error;tx.abort();};
    for(const [name,[store,key]] of Object.entries(keys)) {
      const read=tx.objectStore(store).get(key);
      read.onsuccess=()=>{
        records[name]=read.result;
        if (--count) return;
        try { result=work(records,tx,fail); } catch(error){fail(error);}
      };
    }
  });
}
function verifyActiveCatalog(data, dbtx, catalogKeys, bundled, fail, apply) {
  const session=data.economy?.sessions[data.economy.activeSessionId];
  if(!session) return apply();
  const pinned=session.bundledRelease ?? session.onlineRelease;
  if(pinned && (!Number.isSafeInteger(pinned.releaseId) || pinned.releaseId<1 || !/^[a-f0-9]{64}$/.test(pinned.sha256))) {
    throw Error('活动挑战的关卡目录版本无效');
  }
  const keys=session.bundledRelease ? ['bundled:catalog:'+pinned.sha256] :
    session.onlineRelease ? ['online:catalog:'+pinned.releaseId] : [...catalogKeys];
  if(bundled && (!pinned || (pinned.releaseId===bundled.releaseId && pinned.sha256===bundled.sha256)))keys.push('bundled:catalog:'+bundled.sha256);
  function find(index) {
    if(index>=keys.length) return fail(Error('活动挑战的开局资源版本尚未安装。请先安装同版单机包或在原设备结束挑战后重新备份。当前存档已保留。'));
    const q=dbtx.objectStore('published').get(keys[index]);
    q.onsuccess=()=>{
      try {
        const entry=q.result?.entries?.find(e=>e.levelId===session.levelId && e.version===session.version && e.animalId===session.animalId);
        if(entry) {
          // File exports from the editor can retain their optional internal reference solution.
          const board=({...level})=>{delete level.referenceSolution;return level;};
          const identical=(a,b)=>{
            if(a===b)return true;
            if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
            const aKeys=Object.keys(a),bKeys=Object.keys(b);
            return aKeys.length===bKeys.length && aKeys.every(k=>Object.hasOwn(b,k)&&identical(a[k],b[k]));
          };
          if(identical(board(entry.level),board(session.level))) {apply();return;}
        }
        find(index+1);
      } catch(error){fail(error);}
    };
  }
  find(0);
}

export async function openBrowserSave({name,storage,indexedDB=globalThis.indexedDB,catalogKeys=['expert100-v2','current']}){
  const db=await openPlayerDB(indexedDB,name);
  const read=()=>transact(db,'readonly',['player','economy'],currentKeys,r=>current(r,storage));
  return {
    read,
    initialize(){
      return transact(db,'readwrite',['economy','player'],currentKeys,(r,tx)=>{
        const data=current(r,storage);validateRecords(data);validatePreferences(data.preferences);
        if(r.meta===undefined)tx.objectStore('economy').add({version:VERSION,hasPlayer:r.player!==undefined,hasEconomy:r.economy!==undefined},SAVE_METADATA);
      });
    },
    async diagnostic(){
      const data=await transact(db,'readonly',['player','economy'],
        {...currentKeys,lastDamaged:['economy','player-save:last-damaged'],recovery:['economy',AUTO_RECOVERY],beforeImport:['economy',UNDO_IMPORT],pending:['economy',PENDING]},
        records=>({...records,preferences:readPreferences(storage)}));
      return {format:'animal-catcher-save-diagnostic',version:1,data};
    },
    checkpoint(kind){
      if(!['checkpoint','before-import'].includes(kind)) throw Error('未知的恢复来源');
      return transact(db,'readonly',['economy'],{copy:['economy',kind==='checkpoint'?AUTO_RECOVERY:UNDO_IMPORT]},r=>r.copy);
    },
    async replace(data,expected){
      await transact(db,'readwrite',['player','economy','published'],{...currentKeys,bundled:['published','bundled:current']},(r,tx,fail)=>{
        const before=current(r,storage);
        if(!equal(before,expected))throw Error('存档在确认期间发生变化，请重新选择文件');
        const store=tx.objectStore('economy');
        verifyActiveCatalog(data,tx,catalogKeys,r.bundled,fail,()=>{
          // Keep the previous usable rollback point when repairing a corrupt current save.
          let valid=true;
          try{validateRecords(before);validatePreferences(before.preferences);}catch{valid=false;}
          store.put(before,valid?UNDO_IMPORT:'player-save:last-damaged');
          tx.objectStore('player').put(data.player,'current');
          if(data.economy===null)store.delete('current');else store.put(data.economy,'current');
          // Commit the preferences with gameplay records, then replay the projection into legacy localStorage.
          store.put(data.preferences,PENDING);store.put(before.generation+1,SAVE_EPOCH);
          store.put({version:VERSION,hasPlayer:true,hasEconomy:data.economy!==null},SAVE_METADATA);
        });
      });
    },
    async finishPending(){
      await transact(db,'readwrite',['economy'],{prefs:['economy',PENDING]},(r,tx)=>{
        if(r.prefs===undefined)return;
        validatePreferences(r.prefs);
        for(const [name,key] of Object.entries(PREF_KEYS)){
          if(r.prefs[name]===null)storage.removeItem(key);else storage.setItem(key,r.prefs[name]);
        }
        tx.objectStore('economy').delete(PENDING);
      });
    },
    close:()=>db.close(),
  };
}
