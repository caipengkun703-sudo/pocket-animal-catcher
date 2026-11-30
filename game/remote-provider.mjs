import { canonical } from '../packages/analysis/index.mjs';
import { sha } from '../packages/operations/model.mjs';
import { assertLevel } from '../packages/level-format/index.js';
import { assetKey, latestKey, levelKey, manifestKey, releaseCatalogKey } from './remote-cache.mjs';

const assert = (condition, message) => { if (!condition) throw Error(message); };
const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const positive = v => Number.isSafeInteger(v) && v > 0;
const id = v => typeof v === 'string' && /^[\w-]{1,80}$/.test(v) && !['__proto__','constructor','prototype'].includes(v);
const text = v => typeof v === 'string' && !!v.trim();
const variants = ['small', 'medium', 'large', 'collection', 'silhouette'];

function ticket(value) {
  assert(positive(value?.releaseId) && hash(value.sha256), '发布指针无效');
  return { releaseId: value.releaseId, sha256: value.sha256 };
}
function list(values, key, check) {
  assert(Array.isArray(values), '发布清单缺少列表 ' + key);
  const unique = new Set();
  for (const row of values) {
    assert(row && check(row) && !unique.has(row[key]), '发布清单记录无效或重复：' + key);
    unique.add(row[key]);
  }
  return unique;
}
async function checkManifest(manifest, pointer) {
  assert(manifest?.releaseId === pointer.releaseId && await sha(canonical(manifest)) === pointer.sha256, '发布清单完整性校验失败');
  const categories = list(manifest.categories,'categoryId',c => id(c.categoryId) && text(c.name));
  const assets = list(manifest.assets,'sha256',a => hash(a.sha256) && positive(a.bytes) && positive(a.width) && positive(a.height));
  const animals = list(manifest.animals,'animalId',a => id(a.animalId) && positive(a.version) && categories.has(a.categoryId) && positive(a.displayNumber) && text(a.name) && typeof a.enabled === 'boolean' && variants.every(v => assets.has(a.assets?.[v])));
  list(manifest.levels,'levelId',l => id(l.levelId) && animals.has(l.animalId) && positive(l.version) && text(l.name) && Number.isSafeInteger(l.sortOrder) && hash(l.sha256));
}
async function checkBoard(level, row) {
  assert(level?.id === row.levelId && !('referenceSolution' in level) && !('proof' in level) && !('analysis' in level), '关卡ID或公开字段无效：' + row.levelId);
  assert(await sha(canonical(level)) === row.sha256, '关卡完整性校验失败：' + row.levelId);
  assertLevel(level);
}
async function checkPng(buffer, row) {
  assert(buffer instanceof ArrayBuffer && buffer.byteLength === row.bytes && buffer.byteLength >= 24, '素材字节数不符');
  const view = new DataView(buffer);
  assert(view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && view.getUint32(12) === 0x49484452 &&
    view.getUint32(16) === row.width && view.getUint32(20) === row.height && await sha(buffer) === row.sha256, '素材完整性校验失败：' + row.sha256);
}
export const sameRelease = (a,b) => !!a && !!b && a.releaseId === b.releaseId && a.sha256 === b.sha256;

export function createRemoteProvider(cache, request = globalThis.fetch) {
  async function get(path, binary = false) {
    const response = await request('/api/public' + path, { cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('在线目录请求失败（HTTP ' + response.status + '）');
    if (binary) return response.arrayBuffer();
    const body = await response.json();
    assert(body.ok && body.data, '在线目录响应无效');
    return body.data;
  }
  async function materialize(pointer, network, makeCurrent) {
    const prefix = '/releases/' + pointer.releaseId;
    let manifest = await cache.read(manifestKey(pointer.releaseId));
    try { await checkManifest(manifest, pointer); }
    catch (error) {
      if (!network) throw error;
      const result = await get(prefix);
      assert(sameRelease(result,pointer), '发布清单与当前指针不一致');
      manifest = result.manifest;
      await checkManifest(manifest, pointer);
    }
    const jobs = [
      ...manifest.levels.map(row => ({ row, key:levelKey(row.sha256), board:true })),
      ...manifest.assets.map(row => ({ row, key:assetKey(row.sha256), board:false }))
    ];
    const values = await cache.readMany(jobs.map(j => j.key));
    const writes = [];
    let next = 0, failed;
    async function worker() {
      while (!failed && next < jobs.length) {
        const i = next++;
        const { row, key, board } = jobs[i];
        const validate = board ? checkBoard : checkPng;
        try {
          try { await validate(values[i], row); }
          catch (error) {
            if (!network) throw error;
            if (board) {
              const r = await get(prefix + '/levels/' + encodeURIComponent(row.levelId) + '/' + row.version);
              assert(r.version === row.version && r.levelId === row.levelId && r.sha256 === row.sha256, '关卡版本不匹配：' + row.levelId);
              values[i] = r.level;
            } else values[i] = await get(prefix + '/assets/' + row.sha256, true);
            await validate(values[i], row);
            writes.push([key,values[i]]);
          }
        } catch (e) { failed = e; }
      }
    }
    await Promise.all(Array.from({length:Math.min(8,jobs.length)}, worker));
    if (failed) throw failed;
    const animals = manifest.animals.map(a => ({...a, image:a.assets.collection, silhouette:{mode:'asset',assetId:a.assets.silhouette}}));
    const entries = manifest.levels.map((row,i) => ({...row, enabled:true, archived:false, level:values[i]}));
    const library = {format:'animal-catcher-library',version:1,revision:pointer.releaseId,categories:manifest.categories,animals,entries,assets:{},retiredLevelIds:[]};
    if (network) {
      writes.push([manifestKey(pointer.releaseId),manifest],[releaseCatalogKey(pointer.releaseId),library]);
      if (makeCurrent) writes.push([latestKey,pointer]);
      await cache.commit(writes);
    } else {
      // The economy reads this materialized catalog on begin/finish. Keep it in sync with verified cache bytes.
      const key = releaseCatalogKey(pointer.releaseId);
      const stored = await cache.read(key);
      if (!stored || canonical(stored) !== canonical(library)) await cache.commit([[key, library]]);
    }
    const images = new Map(manifest.assets.map((a,i) => [a.sha256,values[entries.length+i]]));
    return {pointer, library, images};
  }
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
