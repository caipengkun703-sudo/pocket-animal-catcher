import { pointerPath, manifestPath, levelPath, assetPath } from '../packages/offline-content/layout.mjs';
import { EXPERT_DATABASE, openPlayerRecords } from '../packages/operations/player-store.mjs';
import { contentReader, ticket, sameRelease } from './content-reader.mjs';
import { openRemoteCache, onlineKeys, bundledKeys } from './remote-cache.mjs';

// The only input to this adapter is the distribution's static content directory.
export function bundleFileSource(base, request=globalThis.fetch) {
  async function read(path, png=false) {
    const response=await request(new URL(path,base),{credentials:'omit',cache:'no-cache'});
    if (!response.ok) throw Error('单机资源读取失败：'+path+'（'+response.status+'）');
    return png ? response.arrayBuffer() : response.json();
  }
  return {
    current: () => read(pointerPath),
    manifest: pointer => read(manifestPath(pointer.releaseId)),
    async board(_pointer,row) { return {...row,level:await read(levelPath(row.sha256))}; },
    image: (_pointer,row) => read(assetPath(row.sha256),true)
  };
}

export async function openBundledSnapshot(cache,source) {
  const reader=contentReader(cache,source,bundledKeys);
  const [state]=await cache.readMany(['current'],'economy');
  const session=state?.sessions?.[state.activeSessionId];
  const pinned=session?.onlineRelease??session?.bundledRelease;
  if(pinned){
    // The prior online release may even have a different level order and set of animals.
    // Never request an API to upgrade an existing save.
    const pointer=ticket(pinned), keys=session.onlineRelease?onlineKeys:bundledKeys;
    const readPinned=contentReader(cache,source,keys);
    let result;
    try {result=await readPinned(pointer,false,false);}
    catch(error) {
      // A matching bundled edition can repair missing blobs in an interrupted old installation.
      if (!sameRelease(ticket(await source.current()),pointer)) throw Error('缺少未结束挑战的原版资源，请使用原设备或恢复匹配的资源包。');
      result=await readPinned(pointer,true,false);
    }
    return {...result,catalogKey:keys.catalog(pointer),historical:true};
  }
  try{
    const pointer=ticket(await source.current());
    return {...await reader(pointer,true,true),catalogKey:bundledKeys.catalog(pointer),historical:false};
  }catch(error){
    const saved=await cache.read(bundledKeys.current);
    if(!saved)throw Error('单机资源未完整安装，请打开包含 content 目录的完整游戏包。'+error.message);
    const pointer=ticket(saved);
    return {...await reader(pointer,false,false),catalogKey:bundledKeys.catalog(pointer),historical:false,fromCache:true};
  }
}

// On a first upgrade from the online player, install the static pack independently
// of the active challenge. The pinned board is never redirected by this operation.
export async function stageNextPack(cache,source) {
  const installed=await cache.read(bundledKeys.current);
  try {
    const pointer=ticket(await source.current());
    if(!sameRelease(installed,pointer))await contentReader(cache,source,bundledKeys)(pointer,true,true);
    return true;
  }catch{return !!installed;}
}

// A resumed board stays pinned through settlement. For the next challenge, a reload
// is only needed when the installed content actually differs from that board.
export async function requiresContentSwitch(cache,source,pointer,catalogKey) {
  let current;
  try {current=ticket(await source.current());}
  catch(error) {
    current=await cache.read(bundledKeys.current);
    if(!current)throw Error('尚未安装完整单机包，请重新打开完整静态资源。');
  }
  if(!sameRelease(current,pointer))return true;
  if(catalogKey!==bundledKeys.catalog(pointer) && !sameRelease(await cache.read(bundledKeys.current),pointer)) {
    // Migrating from the previous online player: certify the corresponding bundled
    // catalog before any new session records the bundled pointer.
    await contentReader(cache,source,bundledKeys)(pointer,true,true);
  }
  return false;
}

export async function openBundledCampaign(){
  const cache=await openRemoteCache(indexedDB,EXPERT_DATABASE);
  let store;
  const urls=[];
  try{
    const source=bundleFileSource(new URL('./',document.baseURI));
    const {pointer,library,images,catalogKey,historical,fromCache}=await openBundledSnapshot(cache,source);
    const complete=!historical||await stageNextPack(cache,source);
    store=await openPlayerRecords({name:EXPERT_DATABASE,catalogKey});
    for(const animal of library.animals)for(const digest of [animal.image,animal.silhouette.assetId]){
      if(library.assets[digest])continue;
      const url=URL.createObjectURL(new Blob([images.get(digest)],{type:'image/png'}));
      library.assets[digest]={dataUrl:url};urls.push(url);
    }
    const panel=document.querySelector('#settingsPage .front-panel');
    const status=document.createElement('p');status.id='bundledContentStatus';status.className='rule';
    status.dataset.sha256=pointer.sha256;
    status.textContent=!complete?'可继续原挑战，载入完整单机包后可开始下一局。':fromCache?'正在使用已安装的单机资源。':'已载入单机关卡与动物素材。';
    panel.append(status);
    if (complete && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(()=>{
        status.dataset.offlineReady='true';
        status.textContent='单机资源已就绪，可断网继续游戏。';
      }).catch(()=>{});
    }
    return {store,library,databaseName:EXPERT_DATABASE,catalogKey,otherCatalogKey:'expert100-v2',
      expert:true,internalTest:false,bundled:{pointer,requiresSwitch:historical?()=>requiresContentSwitch(cache,source,pointer,catalogKey):null},
      release:()=>{cache.close();for(const url of urls) URL.revokeObjectURL(url);}};
  }catch(error){store?.close();cache.close();for(const url of urls)URL.revokeObjectURL(url);throw error;}
}
