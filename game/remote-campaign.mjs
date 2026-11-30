import { openOperations } from '../packages/operations/store.mjs';
import { EXPERT_DATABASE } from './expert-content.mjs';
import { openRemoteCache, releaseCatalogKey } from './remote-cache.mjs';
import { createRemoteProvider } from './remote-provider.mjs';

export async function openOnlineCampaign() {
  const cache = await openRemoteCache(indexedDB, EXPERT_DATABASE);
  let store;
  const urls = [];
  try {
    const provider = createRemoteProvider(cache);
    const pinned = await cache.activeRelease();
    const snapshot = pinned ? await provider.pinned(pinned) : await provider.current();
    const { library, pointer, images } = snapshot;
    const catalogKey = releaseCatalogKey(pointer.releaseId);
    store = await openOperations({name:EXPERT_DATABASE, catalogKey});
    for (const animal of library.animals) {
      for (const digest of [animal.image,animal.silhouette.assetId]) {
        if (library.assets[digest]) continue;
        const dataUrl = URL.createObjectURL(new Blob([images.get(digest)],{type:'image/png'}));
        library.assets[digest] = { dataUrl };
        urls.push(dataUrl);
      }
    }
    const notice = document.createElement('p');
    notice.id = 'onlineReleaseStatus';
    notice.dataset.releaseId = String(pointer.releaseId);
    notice.setAttribute('role','status');
    notice.textContent = snapshot.warning || (pinned ? '未结束挑战使用发布版本 ' : '在线目录 · 发布版本 ') + pointer.releaseId;
    document.getElementById('frontStart').before(notice);
    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'front-button';
    check.textContent = '检查关卡更新';
    document.querySelector('#settingsPage .front-panel').append(check);
    const refresh = async (target, fromSettings = false) => {
      if (fromSettings && await cache.activeRelease()) {
        notice.textContent = check.textContent = '挑战仍在进行，结束后可更新目录';
        return true;
      }
      const update = await provider.current(pointer);
      if (update.unchanged) {
        notice.textContent = update.warning || '在线目录 · 发布版本 ' + pointer.releaseId;
        if (fromSettings) check.textContent = update.warning || '当前已是最新版本 ' + pointer.releaseId;
        return true;
      }
      const url = new URL(location.href);
      if (target) url.searchParams.set('startLevel',target);
      location.replace(url);
      return false;
    };
    check.onclick = async () => {
      check.disabled = true;
      try { await refresh(null,true); }
      catch (e) { check.textContent = '更新失败：' + e.message; }
      finally { check.disabled = false; }
    };
    return { store,library,catalogKey,databaseName:EXPERT_DATABASE,otherCatalogKey:'expert100-v2',
      expert:true,internalTest:false,remote:{pointer,refresh},
      release:() => {cache.close();for(const url of urls)URL.revokeObjectURL(url);} };
  } catch (error) {
    store?.close();cache.close();for(const url of urls)URL.revokeObjectURL(url);
    throw error;
  }
}
