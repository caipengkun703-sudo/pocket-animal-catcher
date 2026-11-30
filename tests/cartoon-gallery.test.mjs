import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {stageContentFiles} from '../scripts/v0251/player-content.mjs';
import {galleryContentFiles} from '../scripts/cartoon-gallery/content.mjs';
import {assetPath,levelPath,manifestPath,pointerPath} from '../packages/offline-content/layout.mjs';
import {checkGalleryWebp,checkManifest} from '../game/content-reader.mjs';

const root=new URL('../assets/cartoon-gallery/',import.meta.url);
const art=JSON.parse(await readFile(new URL('manifest.json',root)));
const digest=b=>createHash('sha256').update(b).digest('hex');
const extract=files=>JSON.parse(files.get(manifestPath(JSON.parse(files.get(pointerPath)).releaseId))).manifest;
test('eight commissioned identities match the catalog; all 100 boards, versions, and animal links inherit stage one',async()=>{
  const old=await stageContentFiles(),fresh=await galleryContentFiles(),a=extract(old),b=extract(fresh);
  await checkManifest(b,JSON.parse(fresh.get(pointerPath)));
  assert.equal(a.levels.length,100);assert.deepEqual(a.levels,b.levels);
  for(const level of a.levels)assert.deepEqual(fresh.get(levelPath(level.sha256)),old.get(levelPath(level.sha256)));
  assert.deepEqual(a.categories,b.categories);
  assert.deepEqual(art.animals.map(a=>a.name),['小鸡','小猪','奶牛','赤狐','大熊猫','狮子','长颈鹿','海豚']);
  assert.equal(new Set(art.animals.map(a=>a.animalId)).size,8);
  assert.equal(b.animals.length,100);assert.equal(b.animals.filter(a=>a.galleryArt).length,8);
  const used=new Set(b.animals.flatMap(a=>Object.values(a.assets)));assert.equal(used.size,b.assets.length);
  assert.equal([...fresh.keys()].filter(k=>k.startsWith('content/assets/')).length,used.size);
  for(const animal of a.animals){
    const next=b.animals.find(row=>row.animalId===animal.animalId),artRow=art.animals.find(row=>row.animalId===animal.animalId);
    if(!artRow){assert.deepEqual(next,animal);continue;}
    const {galleryArt,galleryCaption,assets,...fields}=next,{assets:prior,...oldFields}=animal;
    assert.deepEqual(fields,oldFields);assert.ok(galleryCaption);assert.equal(galleryArt,'cartoon-v1');
    for(const key of Object.keys(prior)){assert.ok(!fresh.has(assetPath(prior[key])));assert.equal(assets[key],artRow.assets[key].sha256);}
  }
});
for(const animal of art.animals)test(animal.name+' has valid 512px lossless WebP hashes and transparent source art',async()=>{
  assert.equal(digest(await readFile(new URL(animal.animalId+'/original.png',root))),animal.originalSha256);
  for(const role of ['collection','silhouette']){
    const row=animal.assets[role],bytes=await readFile(new URL(row.path,root));
    assert.equal(row.width,512);assert.equal(row.height,512);assert.equal(bytes[20],47);assert.ok(bytes[24]&16);
    const buffer=Uint8Array.from(bytes).buffer;await checkGalleryWebp(buffer,row);
    await assert.rejects(checkGalleryWebp(buffer,{...row,sha256:'0'.repeat(64)}));
    await assert.rejects(checkGalleryWebp(buffer,{...row,height:510}));
  }
});