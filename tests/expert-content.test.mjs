import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {read,num} from '../scripts/expert/art.mjs';
import {validateItem} from '../scripts/expert/verify.mjs';
import {emptyLibrary,emptyPlayer,completeLevel,levelAccess} from '../packages/operations/model.mjs';
import {openOperations,DATABASE} from '../packages/operations/store.mjs';
import {openCampaignContent,EXPERT_DATABASE} from '../game/expert-content.mjs';
const root='campaign/expert100/';
for(let n=1;n<=100;n++)test('campaign '+num(n)+' original pixels, compact queue, five-slot solver, parallel capture ownership and replay',async()=>{
  const row=await validateItem(n);assert.equal(row.parallel.uniquePixels,row.pixels);assert.equal(row.steps,row.parallel.steps);
});
test('catalog maps every animal exactly once and preserves stable IDs and access order',()=>{
  const pack=read('public/expert100/release.json').payload,r=read(root+'management.json'),ids=new Set();
  let p=emptyPlayer();
  for(const [i,e] of pack.entries.entries()){
    assert.equal(e.levelId,r[i].id);assert.equal(e.animalId,r[i].animalId);assert.deepEqual(e.level,read(root+'levels/'+num(i+1)+'.json'));
    assert.equal(ids.has(e.animalId),false);ids.add(e.animalId);
    assert.equal(levelAccess(pack,p).filter(a=>a.accessible&&!a.completed).length,1);
    const win=completeLevel(pack,p,e,{result:'win',usedTools:false});p=win.player;assert.ok(win.newAnimal);
    assert.equal(completeLevel(pack,p,e,{result:'win'}).newAnimal,false);
  }
  assert.equal(ids.size,100);assert.equal(Object.keys(p.unlocked).length,100);
  const enabled=pack.animals.filter(a=>a.enabled);for(const a of enabled)assert.ok(pack.assets[a.image]&&pack.assets[a.silhouette.assetId]);
  assert.equal(new Set(r.map(x=>x.category)).size,4);
  assert.ok(r.filter(x=>Number(x.number)>=61&&Number(x.number)<=70||Number(x.number)===100).every(x=>x.dynamicPairs>=1));
});
test('expert install rejects corrupt payload and isolates the standard published catalog and player',async()=>{
  const ordinary=await openOperations({name:DATABASE});
  const original=emptyLibrary();original.animals[0].description='local operator customization';
  const saved=await ordinary.saveWorkspace(original,0);await ordinary.publish(saved.revision);
  const pkg=read('public/expert100/release.json');
  const invalid=structuredClone(pkg);invalid.payload.entries[0].level.queue[0][0].n++;
  await assert.rejects(openCampaignContent(true,async()=>invalid),/完整性/);
  const expert=await openOperations({name:EXPERT_DATABASE});assert.equal((await expert.readPublished()).revision,0);expert.close();
  const first=await openCampaignContent(true,async()=>pkg);const e=first.library.entries[0];
  await first.store.recordResult(e,{result:'win',scope:'official'});first.store.close();
  const second=await openCampaignContent(true,async()=>{throw Error('unexpected reinstall');});
  assert.equal(Object.keys((await second.store.readPlayer()).unlocked).length,1);second.store.close();
  const old=await openCampaignContent(false);assert.equal(old.library.entries.length,0);
  assert.equal(old.library.animals[0].description,'local operator customization');assert.deepEqual(await ordinary.readPlayer(),emptyPlayer());
  old.store.close();ordinary.close();
});
