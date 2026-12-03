import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {canonical} from '../../packages/analysis/index.mjs';
import {checkReceipt} from '../verify-preview.mjs';
import {artPackage,prepareContent,prepareReleaseContent,makeProjectConfig} from '../build.mjs';

const fromRoot=path=>new URL('../../'+path,import.meta.url);
const json=async path=>JSON.parse(await readFile(fromRoot(path),'utf8'));
const result=await prepareContent(); // also replays the three actual five-slot proofs
const release=await prepareReleaseContent();

test('the preview receipt gate rejects a subpackage containing only its JS entry point',()=>{
  const expected=new Map([['main',100],['gallery01',2000]]);
  const receipt=s=>({size:{total:101+s,packages:[{name:'TOTAL',size:101+s},{name:'main',size:101},{name:'/gallery01/',size:s}]}});
  assert.throws(()=>checkReceipt(receipt(14),expected),/gallery01/);
  assert.equal(checkReceipt(receipt(2014),expected).total,2115);
});

test('100 release boards match the selected sources by content and stable identity',async()=>{
  const original=(await json('public/expert100-v2/release.json')).payload.entries.sort((a,b)=>a.sortOrder-b.sortOrder);
  assert.equal(release.entries.length,100);
  assert.equal(new Set(release.entries.map(s=>s.animalId)).size,100);
  assert.equal(new Set(release.entries.map(s=>s.levelId)).size,100);
  for(const [i,stage] of release.entries.entries()){
    const filename=String(i+1).padStart(3,'0')+'.json';
    const entry=i<3 ? await json('campaign/v0251/stage1/levels/00'+(i+1)+'.json') : await json('campaign/v0262.1-diagonal/entries/'+filename);
    if(i>=3){
      const previous=await json('campaign/v0262.1-visible/entries/'+filename);
      assert.equal(previous.previousFingerprint,original[i].proof.fingerprint);
      assert.equal(entry.previousFingerprint,previous.proof.fingerprint);
      assert.equal(entry.level.rules.bondPolicy,'visible-diagonal-v1');
      assert.deepEqual(entry.level.board,original[i].level.board);
      assert.deepEqual(entry.level.palette,original[i].level.palette);
      const sorted=q=>q.flat().sort((a,b)=>a.id-b.id);
      assert.deepEqual(sorted(entry.level.queue),sorted(original[i].level.queue));
    }
    assert.deepEqual(stage.level,entry.level);assert.equal(stage.level.order,i+1);
    assert.equal(stage.animalId,original[i].animalId);assert.equal(stage.levelId,original[i].levelId);
    assert.equal(stage.fingerprint,entry.proof.fingerprint);assert.equal(stage.version,entry.version);
    assert.equal(stage.proof,undefined);assert.equal(stage.level.referenceSolution,undefined);
  }
  assert.deepEqual(await json('wechat-minigame/generated/campaign.json'),release.entries);
});

test('every animal uses both shipped, distinct lossless gallery files and resolvable package paths',async()=>{
  const art=(await json('assets/cartoon-gallery/catalog.json')).animals;
  const paths=new Set();
  for(const stage of release.entries){
    const animal=art.find(a=>a.animalId===stage.animalId);
    assert.equal(stage.displayNumber,animal.displayNumber);assert.equal(stage.name,animal.name);
    for(const role of ['collection','silhouette']){
      const path=stage[role],bytes=release.images.get(path);
      assert.equal(path.split('/')[0],artPackage(stage.level.order,stage.animalId));assert.ok(bytes);
      assert.equal(path.endsWith('.png'),true);
      assert.deepEqual(bytes,await readFile(fromRoot('assets/cartoon-gallery/'+animal.animalId+'/'+role+'.png')));
      paths.add(path);
    }
  }
  assert.equal(paths.size,200);assert.equal(release.images.size,200);
});

test('the mini-game uses the current three reordered boards and gallery IDs, in production order',async()=>{
  assert.equal(result.entries.length,3);
  const selected=(await json('campaign/v0251/stage1/selection.json')).selected;
  const art=(await json('assets/cartoon-gallery/catalog.json')).animals;
  for(const [index,stage] of result.entries.entries()){
    const slot=String(index+1).padStart(3,'0');
    const entry=await json('campaign/v0251/stage1/levels/'+slot+'.json');
    assert.deepEqual(stage.level,entry.level);
    const fingerprint=createHash('sha256').update(canonical(stage.level)).digest('hex');
    assert.equal(fingerprint,selected[index].fingerprint);
    assert.equal(stage.fingerprint,entry.proof.fingerprint);
    assert.equal(stage.version,entry.version);
    assert.equal(stage.levelId,entry.levelId);
    const item=art.find(row=>row.animalId===entry.animalId);
    assert.equal(stage.animalId,item.animalId);
    assert.equal(stage.name,item.name);
    assert.equal(stage.displayNumber,item.displayNumber);
  }
});

test('six original PNGs are packaged without resampling and without source art or answers',async()=>{
  assert.equal(result.images.size,6);
  for(const stage of result.entries){
    assert.equal(stage.proof,undefined);
    assert.equal(stage.level.referenceSolution,undefined);
    for(const role of ['collection','silhouette']){
      const expected=await readFile(fromRoot('assets/cartoon-gallery/'+stage.animalId+'/'+role+'.png'));
      assert.deepEqual(result.images.get(stage[role]),expected);
    }
  }
  assert.deepEqual(await json('wechat-minigame/generated/catalog.json'),result.entries);
});

test('shared project template carries no account and malformed local AppIDs are rejected',async()=>{
  const template=await json('wechat-minigame/templates/project.config.json');
  assert.equal(template.compileType,'game');
  assert.equal('appid' in makeProjectConfig(template,null),false);
  for(const value of ['','touristappid','undefined','apartment','wx!!']){
    assert.throws(()=>makeProjectConfig(template,value),/AppID/);
  }
});
