import {INTERNAL_DATABASE} from '../packages/playtest/profile.mjs';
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
    image: (_pointer,row) => read(assetPath(row.sha256,row.mime),true)
  };
}

export async function openBundledSnapshot(cache,source,progressive) {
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
    const firstInstall=progressive && !(await cache.read(bundledKeys.current));
    return {...await reader(pointer,true,true,firstInstall?progressive:undefined),catalogKey:bundledKeys.catalog(pointer),historical:false};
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

function galleryBlob(bytes) {
  const type = new Uint8Array(bytes)[0] === 0x52 ? 'image/webp' : 'image/png';
  return new Blob([bytes], {type});
}

export async function openBundledCampaign(){
  const internalTest=new URLSearchParams(location.search).get('campaign')==='internal';
  const databaseName=internalTest?INTERNAL_DATABASE:EXPERT_DATABASE;
  const cache=await openRemoteCache(indexedDB,databaseName);
  let store;
  const urls=[];
  try{
    const source=bundleFileSource(new URL('./',document.baseURI));
    let present;
    const playable=new Promise(resolve=>{present=resolve;});
    const pendingImages=new Map();
    let released=false;
    function supply(id,bytes){
      const entry=pendingImages.get(id);
      if(!entry||entry.dataUrl||released)return;
      const url=URL.createObjectURL(galleryBlob(bytes));
      urls.push(url);entry.dataUrl=url;entry.resolve(url);
    }
    const transfer=openBundledSnapshot(cache,source,{
      boards:snapshot=>{
        const assets={};
        for(const animal of snapshot.library.animals)for(const id of [animal.image,animal.silhouette.assetId]){
          if(assets[id])continue;
          let resolve;
          const ready=new Promise(done=>{resolve=done;});
          assets[id]={ready,resolve};pendingImages.set(id,assets[id]);
        }
        present({...snapshot,library:{...snapshot.library,assets}});
      },image:supply
    });
    const snapshot=await Promise.race([playable,transfer]);
    const {pointer,library,catalogKey,historical}=snapshot;
    store=await openPlayerRecords({name:databaseName,catalogKey});
    if(snapshot.images){
      for(const animal of library.animals)for(const id of [animal.image,animal.silhouette.assetId]){
        if(library.assets[id])continue;
        const url=URL.createObjectURL(galleryBlob(snapshot.images.get(id)));
        library.assets[id]={dataUrl:url};urls.push(url);
      }
    }
    const panel=document.querySelector('#settingsPage .front-panel');
    const status=document.createElement('p');status.id='bundledContentStatus';status.className='rule';
    status.dataset.sha256=pointer.sha256;panel.append(status);
    status.textContent='关卡已就绪，正在保存离线素材。';
    transfer.then(async()=>{
      if(historical && !await stageNextPack(cache,source)){status.textContent='可继续原挑战，请联网安装完整资源。';return;}
      status.dataset.contentReady='true';
      if(!('serviceWorker' in navigator)){status.textContent='此浏览器支持在线挑战，离线重开不可用。';return;}
      const registration=await navigator.serviceWorker.getRegistration(new URL('./',document.baseURI)) || await window.playerWorkerRegistration;
      if(!registration){status.textContent='离线缓存未启用，可继续在线挑战。';return;}
      if(!registration.active){
        const worker=registration.installing || registration.waiting;
        if(!worker || !await new Promise(resolve=>{
          const observe=()=>{
            if(!['activated','redundant'].includes(worker.state))return;
            worker.removeEventListener('statechange',observe);resolve(worker.state==='activated');
          };
          worker.addEventListener('statechange',observe);observe();
        })){status.textContent='离线启动页未安装成功，联网刷新可重试。';return;}
      }
      await navigator.serviceWorker.ready;
      status.dataset.offlineReady='true';status.textContent='单机资源已就绪，可断网继续游戏。';
    }).catch(()=>{
      for(const entry of pendingImages.values())if(!entry.dataUrl)entry.resolve('');
      status.textContent='离线素材未完整安装，可继续当前挑战。联网后回到首页刷新重试。';
    });
    return {store,library,databaseName,catalogKey,otherCatalogKey:'expert100-v2',
      expert:true,internalTest,bundled:{pointer,requiresSwitch:historical?()=>requiresContentSwitch(cache,source,pointer,catalogKey):null},
      release:()=>{released=true;cache.close();for(const url of urls) URL.revokeObjectURL(url);}};
  }catch(error){store?.close();cache.close();for(const url of urls)URL.revokeObjectURL(url);throw error;}
}
