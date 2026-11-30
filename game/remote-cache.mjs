import { openPlayerDB } from '../packages/operations/player-store.mjs';

export const releaseCatalogKey = id => 'online:catalog:' + id;
export const manifestKey = id => 'online:manifest:' + id;
export const levelKey = digest => 'online:level:' + digest;
export const assetKey = digest => 'online:asset:' + digest;
export const latestKey = 'online:current';
export const onlineKeys = {manifest:p=>manifestKey(p.releaseId),catalog:p=>releaseCatalogKey(p.releaseId),current:latestKey};
export const bundledKeys = {manifest:p=>'bundled:manifest:'+p.sha256,catalog:p=>'bundled:catalog:'+p.sha256,current:'bundled:current'};

// Shares the player's records. All online keys live outside the local publisher's keys.
export async function openRemoteCache(indexedDB, name) {
  const db = await openPlayerDB(indexedDB,name);
  function readMany(keys, store = 'published') {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store);
      const values = [];
      keys.forEach((key, i) => {
        const read = tx.objectStore(store).get(key);
        read.onsuccess = () => { values[i] = read.result; };
      });
      tx.oncomplete = () => resolve(values);
      tx.onabort = () => reject(tx.error ?? Error('读取在线目录缓存失败'));
    });
  }
  return {
    readMany,
    async read(key, store) { return (await readMany([key], store))[0]; },
    async activeRelease() {
      const [state] = await readMany(['current'], 'economy');
      return state?.sessions[state.activeSessionId]?.onlineRelease;
    },
    async commit(writes) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('published', 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error ?? Error('在线目录缓存写入失败'));
        try { for (const [key, value] of writes) tx.objectStore('published').put(value, key); }
        catch (error) { tx.abort(); reject(error); }
      });
    },
    close: () => db.close()
  };
}
