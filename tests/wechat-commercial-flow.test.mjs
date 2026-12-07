import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {eventData} from '../packages/analytics/events.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';
import {videoAnalytics,wechatAdContext} from '../wechat-minigame/src/ad-analytics.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const units=read('../wechat-minigame/ad-units.production.json');
const {outputFiles}=await build({stdin:{contents:"export {OperationsSession} from './wechat-minigame/src/operations-session.ts'; export {GameAudio} from './wechat-minigame/src/player-audio.ts';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {OperationsSession,GameAudio}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const level=read('../examples/v0236-acceptance/loss.json');
const entry={levelId:level.id,animalId:'animal-domestic-001',version:1,level};
const config={...DEFAULT_CONFIG,energy:{...DEFAULT_CONFIG.energy,initial:1},simulatedAds:false};
const now=()=>Date.UTC(2026,11,7,1);
const account=env=>({getAccountInfoSync:()=>({miniProgram:{envVersion:env}})});
const trial=wechatAdContext(account('trial'),false,units);
const ids=['revive','energy','undo','extra','grab','net'];

test('all six scenes have per-placement local telemetry and share only the configured tool slot',async()=>{
  const store=new Map();let seq=0;
  const log=videoAnalytics(store,false,()=>String(++seq),'0.30.1',trial);
  for(const scene of ids){
    const id='ad-local-'+scene;
    for(const phase of ['click','request','loaded','playing','completed','rewarded','rewarded'])log.record(phase,scene,id,null);
  }
  const data=await log.exportData(),csv=await log.exportData('csv');
  assert.equal(data.events.length,36);
  assert.equal(new Set(data.events.map(e=>e.params.adUnitId)).size,3);
  for(const e of data.events){
    assert.equal(e.params.adUnitId,units[e.params.scene]);
    assert.equal(e.params.environment,'trial');
    assert.equal(e.params.provider,'platform');assert.equal(e.params.requestId,'ad-local-'+e.params.scene);
    assert.equal(e.params.revenue,undefined);
  }
  assert.match(csv,/adUnitId/);
  for(const e of ['develop','release'])assert.equal(wechatAdContext(account(e),false,units)('energy').environment,e);
  for(const host of [{},account('unrecognised'),{getAccountInfoSync(){throw Error('unavailable');}}]){
    assert.equal(wechatAdContext(host,false,units)('energy').environment,'unknown');
  }
  assert.deepEqual(wechatAdContext(account('release'),true,units)('net'),{environment:'simulated'});
  const fields={phase:'error',scene:'undo',provider:'platform',requestId:'id',adUnitId:units.undo,environment:'trial',errorKind:'no-fill',errorCode:1004,errorPhase:'load'};
  assert.deepEqual(eventData('reward_video',{...fields,sdkErrorText:'private',revenue:50}).params,fields);
});

test('confirmed but interrupted transaction restores one reward with original placement after restart',async()=>{
  const data=new Map();const session=new OperationsSession([entry],data,{config,now});
  assert(session.start(entry.levelId).ok);
  const id='ad-energy-interrupted',challenge=session.challenge;
  await session.adStore.dispatch({type:'ad-begin',scene:'energy',id,provider:'platform',sessionId:challenge.id,...trial('energy')});
  await session.adStore.dispatch({type:'ad-state',id,state:'playing'});
  await session.adStore.dispatch({type:'ad-state',id,state:'completed'});
  assert.equal(session.getEnergy().value,1);
  const recovered=[];
  const open=()=>new OperationsSession([entry],data,{config,now,onAdRecovery:(phase,ad,related)=>recovered.push([phase,ad,related.id])});
  assert.equal(open().getEnergy().value,3);const again=open();
  assert.equal(again.getEnergy().value,3);assert.equal(recovered.length,1);
  assert.equal(recovered[0][0],'rewarded');assert.equal(recovered[0][1].adUnitId,units.energy);
  assert.equal(recovered[0][1].environment,'trial');assert.equal(recovered[0][2],challenge.id);
  assert.equal(again.economy.ledger.filter(e=>e.id===id).length,1);
  assert.equal(again.economy.ads[id].claimed,true);
});

test('commercial upgrade retains earned inventory but never grants a pending simulated reward',async()=>{
  const data=new Map(),dev={...config,simulatedAds:true};
  const before=new OperationsSession([entry],data,{config:dev,now});
  for(const id of ['ad-completed-before-upgrade','ad-pending-before-upgrade']){
    await before.adStore.dispatch({type:'ad-begin',scene:'net',id,provider:'simulated',environment:'simulated'});
    await before.adStore.dispatch({type:'ad-state',id,state:'playing'});
    await before.adStore.dispatch({type:'ad-state',id,state:'completed'});
    if(id==='ad-completed-before-upgrade')await before.adStore.dispatch({type:'ad-claim',id});
  }
  const after=new OperationsSession([entry],data,{config,now});
  assert.equal(after.stats.inventory.net,4);
  assert.equal(after.economy.ads['ad-pending-before-upgrade'].claimed,false);
  assert.equal(after.economy.ads['ad-completed-before-upgrade'].claimed,true);
  assert(after.start(entry.levelId).ok);
});

test('caller request ID is the same in the SDK and durable ledger and cannot grant twice or cross scenes',async()=>{
  const data=new Map(),session=new OperationsSession([entry],data,{config,now});
  let plays=0;
  const service=createAdService(session.adStore,{kind:'platform',async play({rewardId,onState}){
    assert.equal(rewardId,'ad-tapped');plays++;await onState('playing');return 'completed';
  }});
  assert.equal((await service.show('undo',null,'ad-tapped')).status,'rewarded');
  await assert.rejects(service.show('net',null,'ad-tapped'));
  assert.equal(plays,1);assert.equal(session.stats.inventory.undo,4);assert.equal(session.stats.inventory.net,3);
  assert.equal(session.economy.ads['ad-tapped'].scene,'undo');
});

test('cancelling after SDK completion while its playing write finishes preserves that confirmed reward',async()=>{
  let finishWrite,notifySdk;
  const callbackSent=new Promise(done=>notifySdk=done);
  const commands=[];
  const store={async dispatch(action){commands.push(action);if(action.state==='playing')await new Promise(done=>finishWrite=done);}};
  const adapter={kind:'platform',async play({onState}){void onState('playing');notifySdk();return 'completed';}};
  const service=createAdService(store,adapter);
  const result=service.show('grab',null,'ad-confirmed');
  await callbackSent;await new Promise(done=>setImmediate(done));service.cancel();finishWrite();
  assert.equal((await result).status,'rewarded');
  assert.equal(commands.filter(a=>a.type==='ad-claim').length,1);
});

test('native player retries a silent first music resume after ad close and preserves effect controls',async()=>{
  let ignore=false,paused=true,track;
  const audio=new GameAudio({createInnerAudioContext(){
    const player={src:'',volume:1,loop:false,paused:true,
      play(){if(ignore){ignore=false;return;}this.paused=false;this.started?.();if(this.loop)paused=false;},
      pause(){this.paused=true;if(this.loop)paused=true;},destroy(){},onPlay(fn){this.started=fn;}};
    track??=player;
    return player;
  }});
  try{
    audio.unlock();assert.equal(paused,false);
    audio.setAdvertActive(true);assert(track.paused);audio.setEnabled(false);
    ignore=true;audio.setAdvertActive(false);assert(track.paused);
    await new Promise(done=>setTimeout(done,500));
    assert.equal(paused,false);assert.equal(audio.enabled,false);
  }finally{audio.hide();}
});
