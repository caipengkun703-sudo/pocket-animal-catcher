import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {createAdService} from '../../packages/economy/ad-service.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {observe} from './observe.mjs';
import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const out=process.argv[2],json=async(f)=>JSON.parse(await readFile(f));
const levels=(await json('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const proofs=(await json(join(out,'proofs/final-levels.json'))).rows;
const largest=levels.reduce((a,b)=>a.level.board.cells.filter(c=>c>=0).length>b.level.board.cells.filter(c=>c>=0).length?a:b);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const multi=(await json(join(out,'screens/after/record.json'))).movies.find(m=>m.name==='multi-capture');
const report={environment:'Desktop Chrome, isolated wx host, actual production Canvas paints. Offline simulated revive applied only when seeding six-slot board.',errors:[],touches:[],cases:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--disable-background-timer-throttling']});
const h=await openHost(browser,{output:out,report,beforeGame:observe});
const route=await rescueInputs();
async function prepare(entry,spec){
 const copy=new Map();copy.set('animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{completed:levels.map(l=>l.levelId),collected:levels.map(l=>l.animalId),inventory:DEFAULT_CONFIG.initialTools}}));
 const g=new OperationsSession(levels,copy,{catalogAnimals:levels,config:{...DEFAULT_CONFIG,simulatedAds:true}});
 assert(g.start(entry.levelId).ok);
 for(const c of spec.prefix??[])assert(g.pick(c).ok);
 if(spec.rescue){
  assert.equal(g.rescuePending,true);
  const r=await createAdService(g.adStore,{kind:'simulated',async play({onState}){await onState('playing');return 'completed';}}).show('revive',g.challenge);
  assert.equal(r.status,'rewarded');
  assert(g.tool('extra').ok);assert.equal(g.runtime.slots.length,6);assert.equal(g.runtime.rescueSlots.filter(Boolean).length,2);
  for(const c of route.path.slice(0,-1))assert(g.pick(c).ok);
 }
 await h.page.evaluate(rows=>{localStorage.clear();for(const [k,v] of rows)localStorage.setItem(k,v);},[...copy]);
 await h.page.reload();await h.tap('继续上次挑战');await h.label('捕捉进度');await h.page.waitForTimeout(650);
}
async function trace(entry,spec,cols,title){
 await prepare(entry,spec);
 const before=await h.session();
 await h.page.evaluate(()=>{s4.frames=[];particleFrames=[];s4.start=performance.now();});
 let accepted=0;
 for(const c of cols){
  const first=(await h.session()).runtime.queue[c][0]?.id;
  for(let attempt=0;attempt<20;attempt++){
   await h.pick(c,0,{delay:45});
   if((await h.session()).runtime.queue[c][0]?.id!==first){accepted++;break;}
  }
 }
 assert.equal(accepted,cols.length);
 await h.page.waitForTimeout(1400);
 const sample=await h.page.evaluate(()=>{
  const duration=performance.now()-s4.start,gaps=s4.frames.slice(1).map((v,i)=>v-s4.frames[i]).sort((a,b)=>a-b);
  const pf=particleFrames.filter(f=>f.points.length),dt=pf.at(-1)?.at-pf[0]?.at;
  return {duration,draws:s4.frames.length,paintHz:s4.frames.length*1000/duration,gapP95:gaps[Math.floor(gaps.length*.95)],gaps100:gaps.filter(v=>v>100).length,
   particlePaints:pf.length,multiColorFrames:pf.filter(f=>f.colors.length>=2).length,particleHz:dt>0?(pf.length-1)*1000/dt:null,cache:s4.sample()};
 });
 assert(sample.particlePaints>0);
 if(title==='parallel'||spec.rescue)assert(sample.multiColorFrames>0);
 report.cases.push({title,entry:entry.levelId,board:[entry.level.board.width,entry.level.board.height],pixels:entry.level.board.cells.filter(x=>x>=0).length,cols,accepted,slots:before.runtime.slots.length,rescueBalls:before.runtime.rescueSlots.filter(Boolean).length,...sample});
}
try{
 for(const e of [largest,levels[109],levels[119]]){
  const proof=proofs.find(p=>p.levelId===e.levelId);
  await trace(e,{},proof.fullPath.slice(0,8),'formal-'+(levels.indexOf(e)+1));
 }
 const obs=multi.observations??multi;
 await trace(levels[0],{prefix:obs.path},[obs.a,obs.b],'parallel');
 await trace(levels[0],{prefix:route.prefix,rescue:true},route.path.slice(-1),'six-plus-rescue');
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(out,'battle-perf.json'),JSON.stringify(report,null,2));await h.close();await browser.close();}
