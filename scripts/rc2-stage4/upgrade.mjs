// Reopen isolated copies with the old and candidate readers at the same clock.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {createAdService} from '../../packages/economy/ad-service.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
const [oldRoot,out]=process.argv.slice(2);
const source='wechat-minigame/src/operations-session.ts';
const Old=(await importTypeScript(join(oldRoot,source))).OperationsSession;
const New=(await importTypeScript(source)).OperationsSession;
const levels=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const sha=b=>createHash('sha256').update(b).digest('hex');
const historical=async file=>new Map(JSON.parse(gunzipSync(await readFile(file))));
const now=()=>Date.UTC(2026,11,7,4),practice='animal-catcher.wechat.capture-practice.v1';
const preferences=['music','sound'].map(key=>'animal-catcher.wechat.preferences.'+key+'.v1');
const fixtures=[];
function snapshot(game,storage){
 const {inventory,collected,completed}=game.stats;
 return {completed,collected,portraits:collected.map(id=>{const item=levels.find(l=>l.animalId===id);assert(item);return [id,item.levelId];}),
 next:levels.find(l=>!completed.includes(l.levelId))?.levelId??null,active:game.challenge?.id??null,
 resume:game.resumeLevelId??null,board:game.challenge?sha(JSON.stringify(game.challenge.runtime)):null,
 energy:game.getEnergy().value,inventory,adDays:game.economy.adDays,practice:storage.get(practice)??null,
 settings:preferences.map(k=>storage.get(k)??null),rewards:game.economy.ledger.filter(r=>r.kind.startsWith('ad-')).length};
}
for(const profile of ['new','practice-complete','first-five','first-hundred','mid-121','all-125','zero-energy','zero-tools','audio-off']){
 let storage=new Map(),cfg=structuredClone(DEFAULT_CONFIG);
 const count={'first-five':5,'all-125':125}[profile];
 if(count)storage.set('animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{completed:levels.slice(0,count).map(l=>l.levelId),collected:levels.slice(0,count).map(l=>l.animalId),inventory:cfg.initialTools}}));
 if(profile==='first-hundred')storage=await historical('docs/v0300-stage2/audit/legacy-after-100.json.gz');
 if(profile==='mid-121')storage=await historical('docs/v0301/qa/v0300-mid-zoo-121.json.gz');
 if(profile==='zero-energy')cfg.energy.initial=0;
 if(profile==='zero-tools')cfg.initialTools={undo:0,extra:0,grab:0,net:0};
 if(profile==='audio-off'){cfg.energy.initial=2;for(const key of preferences)storage.set(key,'off');}
 if(profile==='practice-complete')storage.set(practice,'completed');
 const old=new Old(levels,storage,{now,config:cfg,catalogAnimals:levels});
 if(profile==='audio-off'){
  const grant=await createAdService(old.adStore,{kind:'platform',async play({onState}){await onState('playing');return 'completed';}}).show('energy',null);
  assert.equal(grant.status,'rewarded');assert.deepEqual(Object.values(old.economy.adDays),[1]);
 }
 const before=snapshot(old,storage);assert.equal(before.completed.length,count??({'first-hundred':100,'mid-121':120}[profile]??0));
 if(profile==='zero-tools')assert(Object.values(before.inventory).every(v=>v===0));
 if(profile==='zero-energy')assert.equal(before.energy,0);
 const frozen=[...storage],copy=new Map(frozen),candidate=new New(levels,copy,{now,catalogAnimals:levels});
 assert.deepEqual(snapshot(candidate,copy),before);
 if(profile==='mid-121'){assert(candidate.resume().ok);assert.equal(candidate.challenge.levelId,levels[120].levelId);}
 if(profile==='first-hundred'){assert(candidate.start(levels[100].levelId).ok);assert.equal(candidate.challenge.levelId,levels[100].levelId);}
 if(profile==='all-125'){assert.equal(before.next,null);assert.equal(candidate.start('no-such-level-126').ok,false);}
 fixtures.push({profile,items:frozen.length,sourceCopySha256:sha(JSON.stringify(frozen)),expected:before,equal:true});
}
await writeFile(join(out,'upgrade-profiles.json'),JSON.stringify({previousReader:oldRoot,clock:now(),fixtures},null,2));console.log(fixtures.length+' independent save profiles verified');
