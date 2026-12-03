import {openOperations,DATABASE} from '../packages/operations/store.mjs';
import {INTERNAL_DATABASE} from '../packages/playtest/profile.mjs';
import {importPackage,readArchivedPackage} from '../packages/operations/model.mjs';

import {EXPERT_DATABASE} from '../packages/operations/player-store.mjs';
export {EXPERT_DATABASE};
const V2='expert100-v2';
export async function openCampaignContent(edition,loadPack=async(name)=>{
  const response=await fetch('/'+name+'/release.json');
  if(!response.ok)throw Error('100关内容包加载失败（'+response.status+'）');
  return response.json();
}){
  const internalTest=edition==='internal';
  const visible=edition==='visible-bonds';
  const diagonal=edition==='diagonal-bonds'||internalTest;
  const v2=edition===V2;
  const expert=diagonal||visible||v2||edition==='expert100'||edition===true;
  const databaseName=internalTest?INTERNAL_DATABASE:expert?EXPERT_DATABASE:DATABASE;
  const catalogKey=diagonal?'diagonal-bonds':visible?'visible-bonds':v2?V2:'current';
  const otherCatalogKey=expert?(v2?'current':V2):undefined;
  const store=await openOperations({name:databaseName,catalogKey});
  try{
    async function initialize(){
      const published=await store.readPublished();
      if(!expert||published.revision)return published;
      const workspace=await store.readWorkspace();
      // A previous tab may have stopped after staging the verified package.
      if(workspace.revision)return store.publish(workspace.revision);
      const payload=await (diagonal?importPackage:readArchivedPackage)(await loadPack(diagonal?'diagonal-bonds':visible?'visible-bonds':v2?V2:'expert100'));
      let saved;
      try{saved=await store.saveWorkspace(payload,0);}catch(error){
        // On browsers without Web Locks another tab may have staged the same pack.
        saved=await store.readWorkspace();
        if(!saved.revision)throw error;
        const existing=await store.readPublished();
        if(existing.revision)return existing;
      }
      return store.publish(saved.revision);
    }
    const library=expert&&globalThis.navigator?.locks?
      await navigator.locks.request(databaseName+'-install',initialize):await initialize();
    return {store,databaseName,catalogKey,otherCatalogKey,library,expert,internalTest};
  }catch(error){store.close();throw error;}
}
