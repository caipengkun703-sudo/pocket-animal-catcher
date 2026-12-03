// Replay existing official proofs with rapid contacts while sampling the shipping Canvas timeline.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
import {readReleaseEntries} from '../build.mjs';
import {runtimeFor,initialRuntime} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';

const {outputFiles}=await build({entryPoints:['wechat-minigame/src/capture-timeline.ts'],bundle:true,write:false,format:'esm'});
const {CaptureTimeline}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const content=await readReleaseEntries(),rows=[];
for(const [idx,entry] of content.entries()){
  const level=entry.level, rules=runtimeFor(level),v=new CaptureTimeline(),original=level.board.cells;
  let state=initialRuntime(level),peak=0,maxBalls=0,expected=0,concurrentSameColor=false,now=0;
  const seen=new Set(),started=new Map();
  const sample=()=>{
    const f=v.frame(state,now);peak=Math.max(peak,f.flights.length);
    const balls=new Map(f.flights.map(q=>[q.ballId,q.color]));maxBalls=Math.max(balls.size,maxBalls);
    if(new Set(balls.values()).size<balls.size)concurrentSameColor=true;
    for(const p of f.flights){
      assert.equal(original[p.pixel],p.color);const old=started.get(p.pixel);
      if(old!==undefined)assert.equal(old,p.ballId);else started.set(p.pixel,p.ballId);
      const slot=(p.zone==='normal'?f.slots:f.rescueSlots)[p.slot];assert.equal(slot?.id,p.ballId);
      seen.add(p.pixel);
    }
    assert.ok(f.flights.length<=12);
    assert.equal(f.remaining,f.grid.filter(n=>n>=0).length+f.flights.length);
  };
  const pixels=original.filter(n=>n>=0).length;
  for(const col of entry.proof.path){
    const before=state,proposed=structuredClone(state),picks=rules.selection(proposed.queue,proposed.slots,col);
    assert.ok(picks?.length);
    while(v.freeNormalSlots(before,now)<picks.length){sample();now+=25;assert(now<300000);}
    for(const {c,row} of picks){
      const slot=proposed.slots.indexOf(null),[b]=proposed.queue[c].splice(row,1);
      proposed.slots[slot]={...b,display:b.n,ready:false,running:false,serial:++proposed.serial};
    }
    const turn=confirmSelection(rules,proposed,pixels);
    state=turn.state;expected+=turn.events.length;assert.equal(v.pick(before,state,turn.events,now),true);
    for(let i=0;i<3;i++){sample();now+=25;}
  }
  while(v.active(now)){sample();now+=25;assert.ok(now<180000);}
  const last=v.frame(state,now);assert.deepEqual(last.grid,state.grid);
  assert.ok(last.slots.every(b=>!b));assert.equal(seen.size,pixels);assert.equal(expected,pixels);
  rows.push({stage:idx+1,pixels,drawnUnique:seen.size,peakParticles:peak,peakBalls:maxBalls,concurrentSameColor,inputIntervalMs:75,totalPresentationMs:now});
}
const out=new URL('../../'+(process.env.AC_QA_OUTPUT??'docs/v0261.1/motion')+'/',import.meta.url);await mkdir(out,{recursive:true});
await writeFile(new URL('hundred-timelines.json',out),JSON.stringify({environment:'Shared engine with deterministic sampled Canvas presentation clock, no physical device',rows},null,2)+'\n');
console.log('Verified '+rows.length+' proofs, '+rows.reduce((s,r)=>s+r.drawnUnique,0)+' rendered pixel trajectories, maximum '+Math.max(...rows.map(r=>r.peakParticles))+' airborne particles.');
