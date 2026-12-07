import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {levelAccess,emptyPlayer,completeLevel,collection} from '../packages/operations/model.mjs';
import {openStage,packStage} from '../wechat-minigame/packed-level.mjs';
import {readOfficialEntries,readZooRelease,officialPlayerFiles} from '../scripts/v0300/stage2-content.mjs';
import {checkBoard,checkManifest,checkPng,checkGalleryWebp} from '../game/content-reader.mjs';
import {pointerPath,manifestPath,levelPath,assetPath} from '../packages/offline-content/layout.mjs';
import {prepareOfficialContent} from '../wechat-minigame/build.mjs';

const source=await readOfficialEntries(),zoo=await readZooRelease(),byId=new Map(source.map(e=>[e.levelId,e]));
const expected=[50,55,55,60,65,50,55,60,60,70,50,55,60,65,65,50,55,60,65,70,55,60,60,65,70];
const json=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url)));
test('the 125-level catalog separates zoo display order from the signed boards',async()=>{
  assert.equal(source.length,125);assert.equal(byId.size,source.length);
  assert.equal(new Set(source.map(e=>e.animalId)).size,source.length);
  assert.deepEqual(zoo.map(z=>z.animal.target),expected);
  assert.deepEqual(source.map(e=>e.sortOrder),source.map((_,i)=>i+1));
  for(const {entry,animal} of zoo.filter(z=>z.animal.sample)){
    const accepted=await json('campaign/v0300/difficulty-v2/selected/'+animal.animalId+'.json');
    assert.deepEqual(byId.get(entry.levelId).level,accepted.level);assert.deepEqual(entry.proof,accepted.proof);
    assert.equal(byId.get(entry.levelId).sortOrder,animal.order);
  }
});
test('formal WeChat and web ship the same signed levels, only player fields, and both gallery roles',async()=>{
  const [mini,files]=await Promise.all([prepareOfficialContent(),officialPlayerFiles()]);
  const pointer=JSON.parse(files.get(pointerPath)),{manifest}=JSON.parse(files.get(manifestPath(pointer.releaseId)));
  await checkManifest(manifest,pointer);
  assert.deepEqual(manifest.levels.map(row=>row.levelId),source.map(e=>e.levelId));
  assert.deepEqual(manifest.categories.map(c=>manifest.animals.filter(a=>a.categoryId===c.categoryId).length),[25,25,25,25,25]);
  assert.equal(mini.images.size,250);assert.equal(mini.entries.length,source.length);
  for(const [i,stage] of mini.entries.entries()){
    const row=manifest.levels[i],level=JSON.parse(files.get(levelPath(row.sha256)));
    assert.equal(stage.animalId,row.animalId);assert.equal(stage.fingerprint,row.sha256);
    assert.deepEqual(level,source[i].level);await checkBoard(level,row);
    assert.deepEqual(openStage(packStage(stage)).level,level);
    assert(!('proof' in stage)&&!('analysisSummary' in stage));
    assert(mini.images.has(stage.collection)&&mini.images.has(stage.silhouette));
  }
  for(const row of manifest.assets){
    const b=files.get(assetPath(row.sha256,row.mime)),buf=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
    await (row.mime==='image/webp'?checkGalleryWebp:checkPng)(buf,row);
  }
  const lib={entries:source,categories:manifest.categories,animals:manifest.animals};
  let player=emptyPlayer();
  for(const [index,entry] of source.entries()){
    const scope={levelId:entry.levelId,version:entry.version,animalId:entry.animalId};
    const access=levelAccess(lib,player);
    assert(access[index].accessible);
    if(index+1<source.length)assert(!access[index+1].accessible);
    const win=completeLevel(lib,player,scope,{result:'win'});assert(win.newAnimal);player=win.player;
    assert.equal(completeLevel(lib,player,scope,{result:'win'}).newAnimal,false);
  }
  assert.equal(collection(lib,player).total.collected,125);
});
