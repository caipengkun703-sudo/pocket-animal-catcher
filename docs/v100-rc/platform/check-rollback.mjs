// Run from the RC engine root. Both journals and all ad lifecycle inputs are offline fixtures.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {importTypeScript} from '../../../scripts/v0300/difficulty-audit-save.mjs';
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs';
import {DEFAULT_CONFIG} from '../../../packages/economy/config.mjs';

const previous=process.argv[2];
assert(previous,'Pass the previous 3c647e9 checkout path.');
const base=execFileSync('git',['-C',previous,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(base,'3c647e9a483120a1ccead21cc253faeec64bd706');
const previousSession=(await importTypeScript(resolve(previous,'wechat-minigame/src/operations-session.ts'))).OperationsSession;
const rcSession=(await importTypeScript(resolve('wechat-minigame/src/operations-session.ts'))).OperationsSession;
const roster=await readOfficialEntries(),units=JSON.parse(await readFile('wechat-minigame/ad-units.production.json'));
const stages=roster.map(e=>({...e,name:e.level.name,displayNumber:e.sortOrder,caption:''}));
const now=()=>Date.UTC(2026,11,7,4);
const ok=result=>assert(result.ok,result.message);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const summarize=x=>({energy:x.getEnergy().value,inventory:x.stats.inventory,collection:x.stats.collected.length,completed:x.stats.completed.length,levelId:x.challenge?.levelId,id:x.challenge?.id,runtimeHash:hash(x.runtime)});
const evidence={baseline:base,environment:'Windows Node, offline fixture, no live SDK or live player',officialLevels:stages.length,scenarios:{}};
assert.equal(stages.length,125);
const saved=new Map(JSON.parse(gunzipSync(await readFile('docs/v0301/qa/v0300-mid-zoo-121.json.gz'))));
const cfg={now,catalogAnimals:stages};
const oldOpen=new previousSession(stages,saved,cfg);ok(oldOpen.resume());
const initial=summarize(oldOpen);assert.equal(initial.collection,120);assert.equal(initial.levelId,stages[120].levelId);
const upgraded=new rcSession(stages,saved,cfg);ok(upgraded.resume());assert.deepEqual(summarize(upgraded),initial);
ok(upgraded.tool('extra'));const changed=summarize(upgraded);
assert.equal(changed.inventory.extra,initial.inventory.extra-1);
const back=new previousSession(stages,saved,cfg);ok(back.resume());assert.deepEqual(summarize(back),changed);
evidence.scenarios.oldProgressExtendedThenRestored={initial,afterUsingExtra:changed,rollback:summarize(back)};

for(const interrupted of [true,false]){
 const storage=new Map(),config={...DEFAULT_CONFIG,initialTools:{undo:0,extra:0,net:0,grab:0},simulatedAds:false};
 const options={now,catalogAnimals:stages,config,makeId:()=>'rc-offline-downgrade'};
 const player=new rcSession(stages,storage,options);ok(player.start(stages[0].levelId));
 assert.equal(player.stats.inventory.extra,0);assert.equal(player.canOfferToolAd('extra',5),true);
 const id='rollback-controlled-'+(interrupted?'confirmed':'used');
 await player.adStore.dispatch({type:'ad-begin',scene:'extra',id,sessionId:player.challenge.id,provider:'platform',adUnitId:units.extra,environment:'develop'});
 await player.adStore.dispatch({type:'ad-state',id,state:'playing'});
 await player.adStore.dispatch({type:'ad-state',id,state:'completed'});
 if(!interrupted){await player.adStore.dispatch({type:'ad-claim',id});ok(player.tool('extra'));assert.equal(player.stats.inventory.extra,0);}
 const restored=new previousSession(stages,storage,options);ok(restored.resume());
 assert.equal(restored.economy.ads[id].claimed,true);
 assert.equal(restored.stats.inventory.extra,interrupted?1:0);
 assert.deepEqual(restored.runtime,player.runtime);
 const restarted=new rcSession(stages,storage,options);ok(restarted.resume());
 assert.equal(restarted.economy.ads[id].claimed,true);
 assert.equal(restarted.stats.inventory.extra,interrupted?1:0);
 assert.deepEqual(restored.runtime,restarted.runtime);
 evidence.scenarios[interrupted?'confirmedBeforeClaim':'claimedAndConsumed']={receiptClaimedOnce:true,inventoryAfterRollback:restored.stats.inventory.extra,inventoryAfterRestart:restarted.stats.inventory.extra,boardPreserved:true};
}
await writeFile(new URL('./rollback-offline.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
console.log('PASS: three local upgrade/downgrade paths; 120 collections / active level 121 / granted and unclaimed receipts / used extra slot.');
