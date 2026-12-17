import {OPERATIONS_KEY,SaveJournal,type OperationsSave} from './operations-save';
import {SAVE_KEY,type GameEntry,type SaveStorage} from './session';
import {saveDigest} from './save-digest';

// Match the version-pinned build serializer without linking editor/analysis code.
export function canonicalBoard(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonicalBoard).join(',')+']';
  if(!value||typeof value!=='object')return JSON.stringify(value);
  const row=value as Record<string,unknown>;
  return '{'+Object.keys(row).sort().filter(k=>row[k]!==undefined)
    .map(k=>JSON.stringify(k)+':'+canonicalBoard(row[k])).join(',')+'}';
}

export const CONTENT_PREFIX='v120:';
export const CONTENT_READY=CONTENT_PREFIX+OPERATIONS_KEY+'.ready';

export function contentJournal(storage:SaveStorage){
  // Do not alias any of the three banks owned by the V1.1.0 client.
  return new SaveJournal({
    get:key=>storage.get(CONTENT_PREFIX+key),
    set:(key,value)=>storage.set(CONTENT_PREFIX+key,value),
    remove:key=>storage.remove?.(CONTENT_PREFIX+key)
  },true);
}

// The legacy table pins V1.1.0. Only the chick has an intervening board revision.
// A saved run keeps its own complete board, runtime and undo history until settlement.
export function challengeFingerprint(entry:GameEntry,version:number,old:Record<string,string>){
  if(version===entry.version)return entry.fingerprint;
  if(entry.levelId==='expert-animal-domestic-001'&&entry.animalId==='animal-domestic-001'&&entry.version===4){
    if(version===3)return 'dcce6db623fede9f0779c58688b5cc772f6f58302b0488bd53663034fdd35cb3';
    return version===2?old[entry.levelId]:undefined;
  }
  return version===entry.version-1?old[entry.levelId]:undefined;
}

function checkPairs(s:OperationsSave,entries:readonly GameEntry[],old:Record<string,string>){
  const byLevel=new Map(entries.map(e=>[e.levelId,e]));
  const byAnimal=new Map(entries.map(e=>[e.animalId,e]));
  const check=(id:string,animal:string)=>{
    if((byLevel.has(id)||byAnimal.has(animal))&&byLevel.get(id)?.animalId!==animal)throw Error('关卡与动物标识不一致');
  };
  for(const table of [s.player.completed,s.player.unlocked,s.settlements,s.reviveAds]){
    if(typeof table!=='object'||Array.isArray(table))throw Error('进度记录格式不完整');
  }
  for(const [id,row] of Object.entries(s.player.completed))check(id,row.animalId);
  for(const [animal,row] of Object.entries(s.player.unlocked))check(row.levelId,animal);
  for(const row of Object.values(s.settlements))check(row.levelId,row.animalId);
  const id=s.economy.activeSessionId;
  if(!id)return;
  const v=s.economy.sessions[id],entry=byLevel.get(v.levelId);
  if(!entry||entry.animalId!==v.animalId)throw Error('旧挑战身份无法核实');
  const expected=challengeFingerprint(entry,v.version,old);
  if(!expected||saveDigest(canonicalBoard(v.level))!==expected)throw Error('旧挑战版本无法核实');
}

/**
 * Only the new journal is writable. The original journal and both legacy generations
 * are the rollback copy. Never import them a second time over published progress.
 */
export function importContentSave(storage:SaveStorage,journal:SaveJournal,entries:readonly GameEntry[],
  old:Record<string,string>,readV1:()=>OperationsSave){
  const published=storage.get(CONTENT_READY);
  const current=journal.read();
  if(!current&&published!==undefined)throw Error('新版存档缺失，请先恢复备份');
  const source=new SaveJournal(storage,true),original=source.read();
  // A rollback may have continued play in the older client. Never silently discard
  // one branch or try to merge independent inventory/settlement ledgers.
  const token=original?'v2-'+saveDigest(JSON.stringify(original)):
    'v1-'+saveDigest(JSON.stringify([storage.get(SAVE_KEY),storage.get(SAVE_KEY+'.previous')]));
  if((current&&current.source210!==token)||(published!==undefined&&published!==token))
    throw Error('存档来源发生变化，请核对两版进度');
  const save=current??original??readV1();
  checkPairs(save,entries,old);
  if(published===undefined){
    save.source210=token;
    journal.write(save,true);
    journal.mirrorSettlement(save);
    // The marker is published only after both independent generations round-trip.
    storage.set(CONTENT_READY,token);
    if(storage.get(CONTENT_READY)!==token)throw Error('迁移标识回读失败');
  }
  return {save,recovered:journal.recovered||(!current&&source.recovered)};
}
