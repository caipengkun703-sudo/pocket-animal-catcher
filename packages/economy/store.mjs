import {DEFAULT_CONFIG,assertConfig,copy,ensure} from './config.mjs';
import {INTERNAL_DATABASE,PROFILE_KEY,readProfile,internalAdmin} from '../playtest/profile.mjs';
import {reduceEconomy} from './model.mjs';
import {SAVE_EPOCH,SAVE_METADATA,recordIssue,validateRecords} from '../player-save/model.mjs';
import {commitGameplay} from '../player-save/browser.mjs';
import {DATABASE} from '../operations/store.mjs';
import {emptyLibrary,emptyPlayer} from '../operations/model.mjs';

// Older saved operator configs used the original twenty-minute default.
function currentConfig(stored){
  if(!stored)return copy(DEFAULT_CONFIG);
  const config=copy(stored);
  if(!config.energyTimingVersion && config.energy.intervalMinutes===20)
    config.energy.intervalMinutes=DEFAULT_CONFIG.energy.intervalMinutes;
  return config;
}

export function openEconomy({indexedDB=globalThis.indexedDB,name=DATABASE,catalogKey='current',otherCatalogKey,onlineRelease,bundledRelease,now=()=>Date.now(),legacy=null,onCommit}={}){
  return new Promise((resolve,reject)=>{
    if(!indexedDB){reject(Error('IndexedDB不可用，无法保存玩家运营数据'));return;}
    const request=indexedDB.open(name,2);let rejected=false;
    request.onupgradeneeded=()=>{for(const key of ['workspace','published','player','economy','economyConfig'])if(!request.result.objectStoreNames.contains(key))request.result.createObjectStore(key);};
    request.onerror=()=>{rejected=true;reject(request.error);};request.onblocked=()=>{rejected=true;reject(Error('请关闭旧版编辑器/游戏标签页后重试存档升级'));};
    request.onsuccess=()=>{
      const db=request.result;if(rejected){db.close();return;}db.onversionchange=()=>db.close();
      let loadedGeneration;
      function transact(action){return new Promise((ok,no)=>{
        const tx=db.transaction(['economy','economyConfig','published','player'],'readwrite'),values={};
        const reads=[['economy','current'],['economyConfig','current'],['player','current'],['published',catalogKey]];
        if(name!==INTERNAL_DATABASE)reads.push(['economy',SAVE_EPOCH,'saveGeneration'],['economy',SAVE_METADATA,'meta']);
        if(name===INTERNAL_DATABASE)reads.push(['economyConfig',PROFILE_KEY,'playtest']);
        // A resumed challenge uses its frozen board. Complete it against the
        // edition that certified that board, even after switching edition URLs.
        if(otherCatalogKey&&(action.type==='finish'||action.type==='fail'))reads.push(['published',otherCatalogKey,'otherPublished']);
        let result,failure,remaining=reads.length;
        const fail=e=>{failure=e;tx.abort();};tx.onabort=()=>no(failure??tx.error??Error('运营数据写入失败，操作已回滚'));tx.onerror=()=>{};tx.oncomplete=()=>{
          ok(result);
          try{onCommit?.(action,values.economy,result);}catch{/* Analytics cannot roll back a committed challenge. */}
        };
        for(const [store,key,alias=store] of reads){const r=tx.objectStore(store).get(key);r.onsuccess=()=>{values[alias]=r.result;if(--remaining)return;
          try{
            if(name!==INTERNAL_DATABASE){
              // Check inside the modifying transaction too: another tab or storage fault can intervene after startup.
              const issue=recordIssue(values);if(issue)throw Error(issue);
              if(values.player!==undefined)validateRecords({player:values.player,economy:null});
            }
            const generation=values.saveGeneration??0;
            if(loadedGeneration!==undefined&&generation!==loadedGeneration)throw Error('玩家存档已在其他页面恢复，请刷新游戏再操作');
            loadedGeneration=generation;
            const config=currentConfig(values.economyConfig);
            const playtest=name===INTERNAL_DATABASE?readProfile(values.playtest):null;
            if(playtest){config.energy.enabled=!playtest.unlimitedEnergy;config.simulatedAds=playtest.simulatedAds;}
            assertConfig(config);
            let legacyValue=null;
            if(values.economy===undefined)try{legacyValue=typeof legacy==='function'?legacy():legacy;}catch(e){throw Error('旧版正式道具库存无法解析，请备份后修复：'+e.message);}
            let library=values.published??emptyLibrary();
            if(values.otherPublished){
              const session=values.economy?.sessions?.[action.sessionId];
              const matches=entry=>entry.levelId===session?.levelId&&entry.animalId===session.animalId&&entry.version===session.version;
              if(!library.entries.some(matches)&&values.otherPublished.entries.some(matches))library=values.otherPublished;
            }
            const apply=selected=>{
              const update=reduceEconomy(values.economy,action,{config,library:selected,player:values.player??emptyPlayer(),now:now(),legacy:legacyValue,playtest});
              if((onlineRelease||bundledRelease) && action.type==='begin' && !update.result.resumed){
                const name = onlineRelease ? 'onlineRelease' : 'bundledRelease';
                update.result.session[name]=copy(onlineRelease??bundledRelease);
                update.state.sessions[update.result.session.id][name]=copy(onlineRelease??bundledRelease);
              }
              commitGameplay(tx,values,update,name!==INTERNAL_DATABASE && action.type!=='read');
              result={...update,config:copy(config)};
            };
            // An online finish must use the exact original ordering and animal even if another tab has updated the catalog.
            const session=values.economy?.sessions?.[action.sessionId];
            const pinned=session?.onlineRelease ? 'online:catalog:'+session.onlineRelease.releaseId
                        : session?.bundledRelease ? 'bundled:catalog:'+session.bundledRelease.sha256 : null;
            if(pinned && (action.type==='finish'||action.type==='fail') && catalogKey!==pinned){
              const original=tx.objectStore('published').get(pinned);
              original.onsuccess=()=>{try{ensure(original.result,'缺少开局时校验过的关卡目录');apply(original.result);}catch(e){fail(e);}};
            }else apply(library);
          }catch(e){fail(e);}
        };}
      });}
      // Configuration editing must never initialize a player or grant rewards.
      function configuration(patch){return new Promise((ok,no)=>{
        const tx=db.transaction('economyConfig',patch?'readwrite':'readonly');let result,failure;
        tx.onabort=()=>no(failure??tx.error??Error('运营配置保存失败'));tx.onerror=()=>{};tx.oncomplete=()=>ok(result);
        const q=tx.objectStore('economyConfig').get('current');q.onsuccess=()=>{
          try{
            const previous=currentConfig(q.result);assertConfig(previous);
            if(!patch){result={config:copy(previous)};return;}
            ensure(previous.revision===patch.expectedRevision,'运营配置已在其他页面更新');
            const config=copy(assertConfig(patch.value));config.energyTimingVersion=1;config.revision=previous.revision+1;assertConfig(config);
            tx.objectStore('economyConfig').put(config,'current');result={config:copy(config)};
          }catch(e){failure=e;tx.abort();}
        };
      });}
      resolve({...(name===INTERNAL_DATABASE?{playtest:internalAdmin(db)}:{}),dispatch:transact,read:()=>transact({type:'read'}),readConfig:()=>configuration(),saveConfig:(value,expectedRevision)=>configuration({value,expectedRevision}),close:()=>db.close()});
    };
  });
}
