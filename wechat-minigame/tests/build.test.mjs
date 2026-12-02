import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {canonical} from '../../packages/analysis/index.mjs';
import {prepareContent,makeProjectConfig} from '../build.mjs';

const fromRoot=path=>new URL('../../'+path,import.meta.url);
const json=async path=>JSON.parse(await readFile(fromRoot(path),'utf8'));
const result=await prepareContent(); // also replays the three actual five-slot proofs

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
