import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fullGalleryContentFiles} from '../scripts/cartoon-gallery/content.mjs';
import {stageContentFiles} from '../scripts/v0251/player-content.mjs';
import {playerContentFiles} from '../scripts/v0243/player-content.mjs';
import {assetPath,manifestPath,pointerPath,levelPath} from '../packages/offline-content/layout.mjs';
import {checkGalleryWebp,checkManifest} from '../game/content-reader.mjs';

const root=new URL('../assets/cartoon-gallery/',import.meta.url);
const {animals}=JSON.parse(await readFile(new URL('catalog.json',root)));
const approved=JSON.parse(await readFile(new URL('manifest.json',root))).animals;
const release=(files)=>JSON.parse(files.get(manifestPath(JSON.parse(files.get(pointerPath)).releaseId))).manifest;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
test('art catalog contains all stable identities, four equal categories, and the eight approved masters',async()=>{
  const original=JSON.parse(await readFile(new URL('../public/expert100-v2/release.json',import.meta.url))).payload.animals;
  const identity=rows=>rows.map(({animalId,displayNumber,name,categoryId})=>({animalId,displayNumber,name,categoryId})).sort((a,b)=>a.displayNumber-b.displayNumber);
  assert.deepEqual(identity(animals),identity(original));
  assert.equal(animals.length,100);
  for(const c of ['domestic','forest','grassland','ocean'])assert.equal(animals.filter(a=>a.categoryId===c).length,25);
  for(const row of approved)assert.deepEqual(animals.find(a=>a.animalId===row.animalId),row);
  assert.equal(new Set(animals.map(a=>a.originalSha256)).size,100);
});
for(const animal of animals)test('可用立绘与剪影 '+animal.displayNumber+' '+animal.name,async()=>{
  assert.equal(sha(await readFile(new URL(animal.animalId+'/original.png',root))),animal.originalSha256);
  assert.ok(animal.caption);
  for(const role of ['collection','silhouette']){
    const row=animal.assets[role];
    assert.equal(row.path,animal.animalId+'/'+role+'.webp');
    assert.deepEqual([row.width,row.height,row.mime],[512,512,'image/webp']);
    const bytes=await readFile(new URL(row.path,root));await checkGalleryWebp(Uint8Array.from(bytes).buffer,row);
    assert.ok(bytes[24]&16,'alpha flag');
  }
});
for(const [name,source] of [['standard',playerContentFiles],['queue-stage',stageContentFiles]])test(name+' player contains only the 200 gallery files and identical boards',async()=>{
  const parent=await source(),files=await fullGalleryContentFiles(source),old=release(parent),current=release(files);
  await checkManifest(current,JSON.parse(files.get(pointerPath)));
  assert.deepEqual(current.categories,old.categories);assert.deepEqual(current.levels,old.levels);
  assert.equal(current.animals.length,100);assert.equal(current.assets.length,200);
  assert.equal([...files.keys()].filter(path=>path.startsWith('content/assets/')).length,200);
  for(const row of old.levels)assert.deepEqual(files.get(levelPath(row.sha256)),parent.get(levelPath(row.sha256)));
  for(const row of old.animals){
    const {galleryArt,galleryCaption,assets,...next}=current.animals.find(a=>a.animalId===row.animalId);
    const {assets:oldImages,...prior}=row;assert.deepEqual(prior,next);assert.equal(galleryArt,'cartoon-v1');assert.ok(galleryCaption);
    for(const role of ['collection','silhouette']){
      assert.equal(files.has(assetPath(oldImages[role])),false);
      assert.ok(files.has(assetPath(assets[role],'image/webp')));
    }
  }
});