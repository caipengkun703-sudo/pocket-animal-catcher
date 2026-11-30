import { contentReader, ticket, sameRelease } from './content-reader.mjs';
import { onlineKeys, latestKey } from './remote-cache.mjs';
export {sameRelease};
const assert = (condition,message) => { if(!condition)throw Error(message); };
export function createRemoteProvider(cache, request = globalThis.fetch) {
  async function get(path, binary = false) {
    const response = await request('/api/public' + path, { cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('在线目录请求失败（HTTP ' + response.status + '）');
    if (binary) return response.arrayBuffer();
    const body = await response.json();
    assert(body.ok && body.data, '在线目录响应无效');
    return body.data;
  }
  const release = p => '/releases/' + p.releaseId;
  const materialize = contentReader(cache,{
    manifest: p => get(release(p)),
    board: (p,row) => get(release(p)+'/levels/'+encodeURIComponent(row.levelId)+'/'+row.version),
    image: (p,row) => get(release(p)+'/assets/'+row.sha256,true)
  },onlineKeys);
  async function current(displayed) {
    try {
      const live = ticket(await get('/current'));
      if (sameRelease(displayed,live)) return {pointer:live,unchanged:true};
      return await materialize(live,true,true);
    } catch (error) {
      const cached = await cache.read(latestKey);
      if (!cached) throw Error('无法载入在线目录，尚无完整缓存。' + error.message);
      const pointer = ticket(cached);
      const fallback = sameRelease(displayed,pointer) ? {pointer,unchanged:true} : await materialize(pointer,false,false);
      return {...fallback, warning:'在线更新失败，使用已验证的缓存版本 ' + pointer.releaseId + '。' + error.message};
    }
  }
  return {
    current(displayed) {
      return globalThis.navigator?.locks
        ? navigator.locks.request('animal-catcher-online-release-sync',() => current(displayed))
        : current(displayed);
    },
    async pinned(value) {
      const pointer = ticket(value);
      try { return await materialize(pointer,false,false); }
      catch { return materialize(pointer,true,false); }
    }
  };
}
