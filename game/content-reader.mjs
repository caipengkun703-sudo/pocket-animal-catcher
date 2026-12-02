import { canonical } from '../packages/analysis/index.mjs';
import { sha } from '../packages/operations/model.mjs';
import { assertLevel } from '../packages/visible-bonds/protocol.mjs';
import { assetKey, levelKey } from './remote-cache.mjs';

const assert = (condition, message) => { if (!condition) throw Error(message); };
const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const positive = v => Number.isSafeInteger(v) && v > 0;
const id = v => typeof v === 'string' && /^[\w-]{1,80}$/.test(v) && !['__proto__','constructor','prototype'].includes(v);
const text = v => typeof v === 'string' && !!v.trim();
const variants = ['small', 'medium', 'large', 'collection', 'silhouette'];

export function ticket(value) {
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
export async function checkManifest(manifest, pointer) {
  assert(manifest?.releaseId === pointer.releaseId && await sha(canonical(manifest)) === pointer.sha256, '发布清单完整性校验失败');
  const categories = list(manifest.categories,'categoryId',c => id(c.categoryId) && text(c.name));
  const assets = list(manifest.assets,'sha256',a => hash(a.sha256) && positive(a.bytes) && positive(a.width) && positive(a.height));
  assert(manifest.assetProfile === undefined || manifest.assetProfile === 'player-gallery-v1', '不支持的素材清单版本');
  const required = manifest.assetProfile ? ['collection','silhouette'] : variants;
  const animals = list(manifest.animals,'animalId',a => id(a.animalId) && positive(a.version) && categories.has(a.categoryId) && positive(a.displayNumber) && text(a.name) && typeof a.enabled === 'boolean' && required.every(v => assets.has(a.assets?.[v])));
  list(manifest.levels,'levelId',l => id(l.levelId) && animals.has(l.animalId) && positive(l.version) && text(l.name) && Number.isSafeInteger(l.sortOrder) && hash(l.sha256));
}
export async function checkBoard(level, row) {
  assert(level?.id === row.levelId && !('referenceSolution' in level) && !('proof' in level) && !('analysis' in level), '关卡ID或公开字段无效：' + row.levelId);
  assert(await sha(canonical(level)) === row.sha256, '关卡完整性校验失败：' + row.levelId);
  assertLevel(level);
}
export async function checkPng(buffer, row) {
  assert(buffer instanceof ArrayBuffer && buffer.byteLength === row.bytes && buffer.byteLength >= 24, '素材字节数不符');
  const view = new DataView(buffer);
  assert(view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && view.getUint32(12) === 0x49484452 &&
    view.getUint32(16) === row.width && view.getUint32(20) === row.height && await sha(buffer) === row.sha256, '素材完整性校验失败：' + row.sha256);
}
// The gallery exporter writes lossless VP8L with an alpha channel.
export async function checkGalleryWebp(buffer, row) {
  assert(buffer instanceof ArrayBuffer && buffer.byteLength === row.bytes && buffer.byteLength >= 25, '图鉴 WebP 字节数不符');
  const v = new DataView(buffer);
  assert(v.getUint32(0) === 0x52494646 && v.getUint32(4,true) === buffer.byteLength-8 &&
    v.getUint32(8) === 0x57454250 && v.getUint32(12) === 0x5650384c && v.getUint8(20) === 0x2f,
    '图鉴 WebP 文件头无效');
  const size = v.getUint32(21,true);
  assert((size & 0x3fff)+1 === row.width && ((size >>> 14) & 0x3fff)+1 === row.height &&
    await sha(buffer) === row.sha256, '图鉴 WebP 完整性校验失败');
}
export const sameRelease = (a,b) => !!a && !!b && a.releaseId === b.releaseId && a.sha256 === b.sha256;

// A pointer is committed only after every referenced board and PNG has been verified.
export function contentReader(cache, source, keys) {
  async function materialize(pointer, network, makeCurrent, progressive) {
    let manifest = await cache.read(keys.manifest(pointer));
    try { await checkManifest(manifest, pointer); }
    catch (error) {
      if (!network) throw error;
      const result = await source.manifest(pointer);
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
    async function worker(limit) {
      while (!failed && next < limit) {
        const i = next++;
        const { row, key, board } = jobs[i];
        const validate = board ? checkBoard : row.mime === 'image/webp' ? checkGalleryWebp : checkPng;
        try {
          try { await validate(values[i], row); }
          catch (error) {
            if (!network) throw error;
            if (board) {
              const r = await source.board(pointer,row);
              assert(r.version === row.version && r.levelId === row.levelId && r.sha256 === row.sha256, '关卡版本不匹配：' + row.levelId);
              values[i] = r.level;
            } else values[i] = await source.image(pointer,row);
            await validate(values[i], row);
            writes.push([key,values[i]]);
          }
          if(!board)progressive?.image(row.sha256,values[i]);
        } catch (e) { failed = e; }
      }
    }
    async function through(limit){
      await Promise.all(Array.from({length:Math.min(8,limit-next)},()=>worker(limit)));
      if(failed)throw failed;
    }
    await through(progressive?manifest.levels.length:jobs.length);
    const animals = manifest.animals.map(a => ({...a, image:a.assets.collection, silhouette:{mode:'asset',assetId:a.assets.silhouette}}));
    const entries = manifest.levels.map((row,i) => ({...row, enabled:true, archived:false, level:values[i]}));
    const library = {format:'animal-catcher-library',version:1,revision:pointer.releaseId,categories:manifest.categories,animals,entries,assets:{},retiredLevelIds:[]};
    if(progressive){
      // A new session can pin these verified boards while gallery files install.
      // The current-release pointer is committed only by the final transaction.
      await cache.commit([...writes,[keys.manifest(pointer),manifest],[keys.catalog(pointer),library]]);
      writes.length=0;
      progressive.boards({pointer,library,catalogKey:keys.catalog(pointer),historical:false});
      await through(jobs.length);
    }
    if (network) {
      writes.push([keys.manifest(pointer),manifest],[keys.catalog(pointer),library]);
      if (makeCurrent) writes.push([keys.current,pointer]);
      await cache.commit(writes);
    } else {
      // The economy reads this materialized catalog on begin/finish. Keep it in sync with verified cache bytes.
      const key = keys.catalog(pointer);
      const stored = await cache.read(key);
      if (!stored || canonical(stored) !== canonical(library)) await cache.commit([[key, library]]);
    }
    const images = new Map(manifest.assets.map((a,i) => [a.sha256,values[entries.length+i]]));
    return {pointer, library, images};
  }
  return materialize;
}
