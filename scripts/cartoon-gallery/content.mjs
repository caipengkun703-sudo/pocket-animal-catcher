import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {stageContentFiles} from '../v0251/player-content.mjs';
import {canonical} from '../../packages/analysis/index.mjs';
import {assetPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';

const root=new URL('../../assets/cartoon-gallery/',import.meta.url);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const encode=value=>Buffer.from(canonical(value));
export async function galleryContentFiles(){
  const files=await stageContentFiles();
  const prior=JSON.parse(files.get(pointerPath)),priorPath=manifestPath(prior.releaseId);
  const {manifest}=JSON.parse(files.get(priorPath));
  const art=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  const seen=new Set();
  for(const row of art.animals){
    const animal=manifest.animals.find(a=>a.animalId===row.animalId);
    assert.ok(animal&&!seen.has(row.animalId));seen.add(row.animalId);
    for(const key of ['name','displayNumber','categoryId'])assert.equal(row[key],animal[key]);
    for(const role of ['collection','silhouette']){
      const {path,...meta}=row.assets[role],bytes=await readFile(new URL(path,root));
      assert.equal(meta.sha256,digest(bytes));assert.equal(meta.bytes,bytes.length);
      files.set(assetPath(meta.sha256,meta.mime),bytes);
      manifest.assets.push(meta);animal.assets[role]=meta.sha256;
    }
    animal.galleryArt=art.version;animal.galleryCaption=row.caption;
  }
  const used=new Set(manifest.animals.flatMap(a=>Object.values(a.assets)));
  for(const asset of manifest.assets)if(!used.has(asset.sha256))files.delete(assetPath(asset.sha256,asset.mime));
  manifest.assets=manifest.assets.filter(a=>used.has(a.sha256));
  manifest.releaseId=prior.releaseId+1;
  const pointer={releaseId:manifest.releaseId,sha256:digest(encode(manifest))};
  files.delete(priorPath);files.set(pointerPath,encode(pointer));
  files.set(manifestPath(pointer.releaseId),encode({...pointer,manifest}));
  return files;
}