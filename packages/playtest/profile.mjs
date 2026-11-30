import { DATABASE } from '../operations/store.mjs';

export const INTERNAL_DATABASE = DATABASE + '-internal-playtest';
export const PROFILE_KEY = 'playtest-v1';
export const DEFAULT_PROFILE = Object.freeze({
  revision: 0, unlimitedEnergy: true, simulatedAds: true, tutorial: true, anyLevel: true
});
export function readProfile(value) {
  if (value === undefined) return {...DEFAULT_PROFILE};
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 ||
      Object.keys(DEFAULT_PROFILE).some(key => key !== 'revision' && typeof value[key] !== 'boolean')) {
    throw Error('内测配置损坏，请先备份测试数据');
  }
  return Object.fromEntries(Object.keys(DEFAULT_PROFILE).map(key => [key,value[key]]));
}
export function internalAdmin(db) {
  if (db.name !== INTERNAL_DATABASE) throw Error('只能操作独立内测存档');
  function transaction(stores, mode, run) {
    return new Promise((resolve,reject) => {
      const tx=db.transaction(stores,mode);
      let result,error;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(error??tx.error??Error('内测数据写入失败'));
      run(tx,value=>{result=value;},reason=>{error=reason;tx.abort();});
    });
  }
  function profile(changes) {
    return transaction(['economyConfig'],changes?'readwrite':'readonly',(tx,done,abort)=>{
      const store=tx.objectStore('economyConfig'),q=store.get(PROFILE_KEY);
      q.onsuccess=()=>{
        try {
          const existing=readProfile(q.result);
          if (!changes) {done(existing);return;}
          if (changes.revision!==existing.revision) throw Error('另一页面已更新内测选项，请刷新');
          const next=readProfile({...changes,revision:existing.revision+1});
          store.put(next,PROFILE_KEY);done(next);
        } catch (error) {abort(error);}
      };
    });
  }
  return {
    readProfile:()=>profile(), saveProfile:profile,
    resetPlayer:()=>transaction(['economy','player'],'readwrite',(tx)=>{
      tx.objectStore('economy').delete('current');tx.objectStore('player').delete('current');
    }),
    backup:()=>transaction(['economy','player','economyConfig'],'readonly',(tx,done)=>{
      const snapshot={format:'animal-catcher-internal-playtest',version:1,at:new Date().toISOString()};
      for(const [store,key,label] of [['economy','current','economy'],['player','current','player'],['economyConfig',PROFILE_KEY,'settings']]){
        const req=tx.objectStore(store).get(key);req.onsuccess=()=>{snapshot[label]=req.result??null;};
      }
      done(snapshot);
    })
  };
}
