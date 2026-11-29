import {openOperations,DATABASE} from '../packages/operations/store.mjs';
import {importPackage} from '../packages/operations/model.mjs';

export const EXPERT_DATABASE=DATABASE+'-expert100';
export async function openCampaignContent(expert,loadPack=async()=>{
  const response=await fetch('/expert100/release.json');
  if(!response.ok)throw Error('100关内容包加载失败（'+response.status+'）');
  return response.json();
}){
  const databaseName=expert?EXPERT_DATABASE:DATABASE;
  const store=await openOperations({name:databaseName});
  try{
    async function initialize(){
      const published=await store.readPublished();
      if(!expert||published.revision)return published;
      const workspace=await store.readWorkspace();
      // A previous tab may have stopped after staging the verified package.
      if(workspace.revision)return store.publish(workspace.revision);
      const payload=await importPackage(await loadPack());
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
    return {store,databaseName,library,expert};
  }catch(error){store.close();throw error;}
}
