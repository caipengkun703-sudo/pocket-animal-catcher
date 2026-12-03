import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {readReleaseEntries} from '../../wechat-minigame/build.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createAdService} from '../../packages/economy/ad-service.mjs';
const phase=process.argv[2],baseline='973d269b92b0b7b461e7ae7eda7a07fdc6aa0cb5';
const plugins=phase==='before'?[{name:'baseline',setup(build){
 build.onLoad({filter:/\.(?:ts|mjs|js)$/},args=>{
   const file=relative(process.cwd(),args.path).replaceAll('\\','/');
   return {contents:execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'}),loader:file.endsWith('.ts')?'ts':'js'};
 });
}}]:[];
const {outputFiles}=await build({entryPoints:['wechat-minigame/src/operations-session.ts'],plugins,bundle:true,write:false,platform:'node',format:'esm'});
const {OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const entries=await readReleaseEntries(),prior=entries.slice(0,5),stage=entries[5];
assert(['before','after'].includes(phase));
const traces=[];
const dir='docs/v0263.1/ios-energy';await mkdir(dir,{recursive:true});
for(const scenario of ['abandon','exhausted','revive-and-lose','free-replay']){
 const limit=scenario==='exhausted'?0:1;
 const progress=scenario==='free-replay'?entries.slice(0,6):prior;
 const store=new Map([['animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{completed:progress.map(e=>e.levelId),collected:progress.map(e=>e.animalId),inventory:{...DEFAULT_CONFIG.initialTools}}})]]);
 const opts={makeId:()=>'qa-006-'+limit,now:()=>1800000000000,config:{...DEFAULT_CONFIG,reviveLimit:limit},presentFailureAfterMotion:true};
 let session=new OperationsSession(entries,store,opts);
 const record=event=>traces.push({scenario,event,level:stage.levelId,config:opts.config.energy,reviveLimit:limit,challengeId:'qa-006-'+limit,session:session.challenge?.status??null,chargeable:session.challenge?.chargeable,storedEnergy:session.economy.energy.value,displayEnergy:session.presentation().energy.value,ledger:session.economy.ledger.filter(x=>x.kind==='settlement')});
 assert(session.start(stage.levelId).ok);record('start');
 for(const c of [2,2,2,3,1,0,0])assert(session.pick(c).ok);
 assert.equal(session.outcome,'lose');record('terminal board, no rendering callback');
 if(scenario==='revive-and-lose'){
   if(phase==='before')assert(session.settlePresentedFailure().ok);
   assert(session.rescuePending);
   const ad=createAdService(session.adStore,{kind:'simulated',async play({onState}){await onState('playing');return 'completed';}});
   const revived=await ad.show('revive',session.challenge);assert.equal(revived.status,'rewarded');record('test-ad rescue completed');
   let count=0;while(session.outcome==='play' && count++<100){
     const c=session.runtime.queue.findIndex((v,i)=>session.canSelect(i,0));
     assert(c>=0);assert(session.pick(c).ok);
   }
   assert.equal(session.outcome,'lose');record('second terminal board, no rendering callback');
   if(phase==='before')await writeFile(dir+'/legacy-rescued-fixture.json',JSON.stringify([...store]));
   if(phase==='after'){
     const legacy=new Map(JSON.parse(await readFile(dir+'/legacy-rescued-fixture.json','utf8')));
     for(let boot=0;boot<2;boot++){
       const recovered=new OperationsSession(entries,legacy,opts);
       assert.equal(recovered.getEnergy().value,4);assert.equal(recovered.challenge,null);
       assert.equal(recovered.economy.ledger.filter(e=>e.kind==='settlement').length,1);
     }
   }
 }
 session=new OperationsSession(entries,store,opts);record('immediate close and reopen on home');
 if(session.challenge){assert(session.resume().ok);record('resume');}
 if(session.rescuePending){assert(session.abandonRescue().ok);record('abandon rescue');}
 session=new OperationsSession(entries,store,opts);record('reopen home after settlement');
 assert.equal(session.getEnergy().value,scenario==='free-replay'?5:4);
}
await writeFile(dir+'/'+phase+'.json',JSON.stringify({environment:'Node, production OperationsSession, deterministic clock, isolated storage; no physical device',phase,traces},null,2)+'\n');
