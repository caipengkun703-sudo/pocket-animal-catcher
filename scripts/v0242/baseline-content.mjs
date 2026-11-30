import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {canonical} from '../../packages/analysis/index.mjs';
import {contentFiles} from '../../packages/offline-content/pack.mjs';

const root = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, root));
const readJson = async path => JSON.parse(await read(path));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const jsonHash = value => digest(canonical(value));
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const assetKinds = ['small', 'medium', 'large', 'collection', 'silhouette'];
const initialPointer = {releaseId: 1, sha256: '1996db23e1d7f6933eeae29e9b5d8d7e3899bb248619aaa1132b8c867fdeec95'};

export async function baselineContentFiles() {
  const [base, library] = await Promise.all([readJson('public/expert100-v2/release.json'), readJson('assets/animal-library/manifest.json')]);
  assert.equal(base.integrity?.digest, '3ddee4494e3be4b6af2133163e0d5690c26eec7ae8a18c9766f9cfd796c78233');
  assert.equal(jsonHash(base.payload), base.integrity.digest, '百关输入完整性校验失败');
  const levelsById = new Map();
  const levels = base.payload.entries.filter(e => e.enabled && !e.archived).map(e => {
    const {referenceSolution, ...level} = e.level;
    levelsById.set(e.levelId, level);
    return {levelId:e.levelId, animalId:e.animalId, name:e.name, version:e.version, sortOrder:e.sortOrder, sha256:jsonHash(level)};
  }).sort((a,b) => a.sortOrder - b.sortOrder || compare(a.levelId,b.levelId));
  const artById = new Map(library.animals.map(a => [a.animalId,a]));
  const images = new Map(), descriptors = new Map(), animals = [];
  for (const a of base.payload.animals.filter(a => a.enabled)) {
    const art = artById.get(a.animalId);
    assert.ok(art && art.name === a.name && art.displayNumber === a.displayNumber && art.categoryId === a.categoryId, a.animalId);
    const assets = {};
    for (const kind of assetKinds) {
      const local = a.categoryId + '/' + a.animalId + '/' + kind + '.png';
      assert.equal(art.files[kind], local);
      const bytes = await read('assets/animal-library/' + local);
      const sha256 = digest(bytes);
      descriptors.set(sha256,{sha256,bytes:bytes.length,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)});
      images.set(sha256,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
      assets[kind] = sha256;
    }
    const {animalId,name,categoryId,displayNumber,description,sortOrder,enabled} = a;
    animals.push({animalId,name,categoryId,displayNumber,description,sortOrder,enabled,version:1,assets});
  }
  animals.sort((a,b) => a.sortOrder-b.sortOrder || a.displayNumber-b.displayNumber || compare(a.animalId,b.animalId));
  const categories = [...base.payload.categories].sort((a,b) => a.sortOrder-b.sortOrder || compare(a.categoryId,b.categoryId));
  const manifest = {releaseId:1,levels,animals,categories,assets:[...descriptors.values()].sort((a,b) => compare(a.sha256,b.sha256))};
  // This is the frozen V0.24.1 PUBLIC snapshot hash. Any change to IDs, order, artwork,
  // board projection, palette, queue, binding or profile must fail this baseline build.
  return contentFiles(initialPointer, {
    manifest: async () => ({...initialPointer,manifest}),
    board: async (_,row) => ({...row,level:levelsById.get(row.levelId)}),
    image: async (_,row) => images.get(row.sha256)
  });
}
