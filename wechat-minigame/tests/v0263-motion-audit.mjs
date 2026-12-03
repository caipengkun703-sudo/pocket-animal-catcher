// Independently account for every confirmed pixel while sampling the actual production timeline.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {build} from 'esbuild';
import {readReleaseEntries} from '../build.mjs';
import {initialRuntime,runtimeFor} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';

const {outputFiles}=await build({entryPoints:['wechat-minigame/src/capture-timeline.ts'],bundle:true,format:'esm',write:false});
const {CaptureTimeline,MOTION}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const rows=[],all=await readReleaseEntries(),frameMs=16,inputMs=96;
for(const order of [1,6,10,25,50,75,100]){
  const entry=all[order-1],level=entry.level,rules=runtimeFor(level),timeline=new CaptureTimeline();
  const balls=new Map(level.queue.flat().map(b=>[b.id,b]));
  const total=level.board.cells.filter(x=>x>=0).length;
  let state=initialRuntime(level),t=0,previous=new Map();
  const expected=new Map(),arrived=new Set(),landedCounts=new Map(),targets=new Map();
  const stats={order,levelId:entry.levelId,fingerprint:entry.proof.fingerprint,frames:0,parallel:0,sameColor:0,distinctColors:0,maxFlying:0,maxLanes:0,boundPicks:0};
  function observe(now){
    const frame=timeline.frame(state,now);
    const flying=new Map(frame.flights.map(f=>[f.pixel,f.ballId]));
    assert.equal(flying.size,frame.flights.length);assert(flying.size<=MOTION.pool);
    for(const [pixel,owner] of previous)if(!flying.has(pixel)){
      assert(!arrived.has(pixel));arrived.add(pixel);landedCounts.set(owner,(landedCounts.get(owner)??0)+1);
    }
    for(const f of frame.flights){
      assert.equal(f.zone,'normal');assert.equal(expected.get(f.pixel),f.ballId);assert(!arrived.has(f.pixel));
      assert.equal(frame.grid[f.pixel],-1);assert.equal(frame.slots[f.slot]?.id,f.ballId);
      assert.equal(balls.get(f.ballId).c,f.color);
      if(targets.has(f.pixel))assert.equal(targets.get(f.pixel),f.slot);else targets.set(f.pixel,f.slot);
    }
    for(const b of frame.slots)if(b){
      assert.equal(b.remaining,balls.get(b.id).n-(landedCounts.get(b.id)??0),'capacity must decrease at arrival');
    }
    assert.equal(frame.remaining,total-arrived.size);assert.equal(frame.remaining,frame.grid.filter(x=>x>=0).length+flying.size);
    const lanes=new Set(flying.values()),colors=new Set([...lanes].map(id=>balls.get(id).c));
    if(lanes.size>1)stats.parallel++;
    if(lanes.size>colors.size)stats.sameColor++;
    if(colors.size>1)stats.distinctColors++;
    stats.maxFlying=Math.max(stats.maxFlying,flying.size);stats.maxLanes=Math.max(stats.maxLanes,lanes.size);
    stats.frames++;previous=flying;return frame;
  }
  for(const col of entry.proof.path){
    const before=structuredClone(state),pick=rules.selection(state.queue,state.slots,col);assert(pick);
    while(timeline.freeNormalSlots(before,t)<pick.length){observe(t);t+=frameMs;assert(t<180000);}
    if(pick.length===2)stats.boundPicks++;
    for(const pos of pick){
      const [ball]=state.queue[pos.c].splice(pos.row,1);
      state.slots[state.slots.indexOf(null)]={...ball,display:ball.n,ready:false,running:false,serial:++state.serial};
    }
    const turn=confirmSelection(rules,state,total);state=turn.state;
    for(const e of turn.events){assert(!expected.has(e.pixel));expected.set(e.pixel,e.ballId);}
    assert.equal(timeline.pick(before,state,turn.events,t),true);
    const end=t+inputMs;
    for(;t<end;t+=frameMs)observe(t);
  }
  while(timeline.active(t)){observe(t);t+=frameMs;assert(t<180000);}
  const last=observe(t);assert.equal(last.remaining,0);assert.equal(arrived.size,total);
  assert.equal(expected.size,total);assert.equal(previous.size,0);assert(last.slots.every(b=>!b));
  rows.push({...stats,pixels:total,proofSteps:entry.proof.path.length,passed:true});
}
for(const k of ['parallel','sameColor','distinctColors','boundPicks'])assert(rows.some(r=>r[k]>0));
const out=resolve(process.env.AC_QA_OUTPUT??'docs/v0263/final');await mkdir(out,{recursive:true});
await writeFile(join(out,'motion-audit.json'),JSON.stringify({frameMs,inputMs,environment:'Shipped timeline driven by confirmed shared-engine events at controlled logical time; excludes device FPS.',rows},null,2)+'\n');
console.log(rows.map(r=>[r.order,r.pixels,r.frames,r.maxLanes]));
