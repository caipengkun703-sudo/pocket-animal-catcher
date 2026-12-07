import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {canonical,context,fingerprint,replayPath} from '../../packages/analysis/index.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import {canActivateDiagonal} from '../../packages/visible-bonds/policy.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {indexQueueBonds} from '../../packages/runtime-rescue/queue-bonds.mjs';
import {readDiagonalEntries} from '../diagonal-bonds/release-entries.mjs';
import {activationTrace} from '../visible-bonds/activation-trace.mjs';
import {sampleBondStates} from './difficulty-audit-walks.mjs';
import {importTypeScript} from './difficulty-audit-save.mjs';
import {openStage,packStage} from '../../wechat-minigame/packed-level.mjs';

const [phase,...ids]=process.argv.slice(2);
assert(['baseline','batch','final'].includes(phase));
const out=process.env.ZOO_AUDIT_OUT??'docs/v0300-stage2/audit';
mkdirSync(out,{recursive:true});
const read=path=>JSON.parse(readFileSync(path));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const formal=await readDiagonalEntries();
const roster=read('campaign/v0300/stage1/roster.json');
const oldZoo=roster.samples.map(s=>read('campaign/v0300/difficulty-v2/selected/'+s.animalId+'.json'));
const oldEntries=[...formal,...oldZoo];
const selected=new Set(oldZoo.map(e=>e.animalId));
const policyOrder=[50,55,55,60,65,50,55,60,60,70,50,55,60,65,65,50,55,60,65,70,55,60,60,65,70];
let entries,slots;
if(phase==='baseline'){
  entries=oldEntries;
}else{
  slots=read('campaign/v0300/stage2/roster.json').animals;
  assert.deepEqual(slots.slice().sort((a,b)=>a.order-b.order).map(a=>a.target),policyOrder);
  if(phase==='batch'){
    const chosen=slots.filter(a=>ids.includes(a.animalId));
    assert.equal(chosen.length,ids.length);
    entries=chosen.map(a=>read('campaign/v0300/stage2/levels/'+a.animalId+'.json'));
  }else{
    const {readOfficialEntries}=await import('./stage2-content.mjs');
    entries=await readOfficialEntries();
    assert.equal(entries.length,125);
    assert.deepEqual(entries.map(e=>e.sortOrder),Array.from({length:125},(_,i)=>i+1));
    for(const s of slots)assert.equal(entries[s.order-1].animalId,s.animalId);
  }
}
const sampleRecords=new Map(oldEntries.map(e=>[e.levelId,e]));
assert.equal(new Set(entries.map(e=>e.levelId)).size,entries.length);
assert.equal(new Set(entries.map(e=>e.animalId)).size,entries.length);
const {GameSession}=await importTypeScript('wechat-minigame/src/session.ts');
const {CaptureTimeline,drawCaptureMotion}=await importTypeScript('wechat-minigame/src/capture-timeline.ts');

function verifyFlightGeometry(draw,level,pixel){
  const {width,height}=level.board,cell=7,x0=11,y0=41;
  let fill=null,move=null,firstArc=null;
  const canvas=new Proxy({},{
    get(target,key){
      if(key==='moveTo')return (x,y)=>{move={x,y};firstArc=null;};
      if(key==='arcTo')return (x,y)=>{firstArc??={x,y};};
      if(key==='fill')return ()=>{fill={color:target.fillStyle,center:{x:firstArc.x-cell/2,y:move.y+cell/2}};};
      return (...args)=>{};
    }
  });
  const geom={board:{x:x0,y:y0,w:width*cell,h:height*cell},slots:[{x:2,y:9}],rescueSlots:[],width,height,queue:[]};
  draw(canvas,{flights:[{pixel,color:level.board.cells[pixel],zone:'normal',slot:0,ballId:17,t:0}],arrivals:[]},geom,level.palette,()=>{});
  assert.equal(fill.color,level.palette[level.board.cells[pixel]]);
  assert.equal(fill.center.x,x0+((pixel%width)+.5)*cell);
  assert.equal(fill.center.y,y0+(Math.floor(pixel/width)+.5)*cell);
}

function auditFlight(entry,frames){
  const session=new GameSession([entry],new Map());
  assert(session.start(entry.levelId).ok);
  const timeline=new CaptureTimeline(),captured=new Map(),airborne=new Set();
  let now=0,maxConcurrent=0,occupiedTurns=0;
  for(const [i,column] of entry.proof.path.entries()){
    const before=structuredClone(session.runtime);
    const action=session.pick(column);
    assert(action.ok,action.message);
    const after=session.runtime;
    assert.deepEqual(after.grid,frames[i+1].state.a);
    assert.deepEqual(after.queue,frames[i+1].state.q);
    assert.equal(after.slots.length,5);
    assert(after.rescueSlots.every(b=>!b));
    for(const event of action.events){
      assert.equal(captured.has(event.pixel),false);
      assert.equal(entry.level.board.cells[event.pixel],event.color);
      captured.set(event.pixel,event.ballId);
      verifyFlightGeometry(drawCaptureMotion,entry.level,event.pixel);
    }
    assert(timeline.pick(before,after,action.events,now));
    let peak=0;
    while(timeline.active(now)){
      const f=timeline.frame(after,now);
      for(const p of f.flights){
        assert.equal(captured.get(p.pixel),p.ballId);
        assert.equal(p.color,entry.level.board.cells[p.pixel]);
        airborne.add(p.pixel);
      }
      peak=Math.max(peak,new Set(f.flights.map(p=>p.ballId)).size);
      now+=20;
    }
    assert.deepEqual(timeline.frame(after,now).grid,after.grid);
    maxConcurrent=Math.max(peak,maxConcurrent);
    if(peak>1)occupiedTurns++;
  }
  const pixels=entry.level.board.cells.filter(c=>c>=0).length;
  assert.equal(session.outcome,'win');
  assert.equal(pixels,captured.size);
  assert.equal(pixels,airborne.size);
  return {pixels,originsChecked:pixels,distinctCaptured:captured.size,seenInFlight:airborne.size,maxConcurrent,turnsWithParallelFlights:occupiedTurns};
}

async function inspect(entry){
  const level=assertLevel(entry.level);
  assert.equal(level.id,entry.levelId);
  const previous=sampleRecords.get(entry.levelId);
  if(previous){
    assert.equal(entry.animalId,previous.animalId);
    assert.equal(entry.version,previous.version);
    assert.deepEqual(level,previous.level);
    assert.deepEqual(entry.proof,previous.proof);
  }
  assert.equal(entry.proof.capacity,5);
  assert.equal(entry.proof.usesTools,false);
  assert.equal(entry.proof.fingerprint,await fingerprint(level));
  assert(await verifyProof(entry));
  assert.deepEqual(openStage(packStage({level})).level,level);
  const {cells,width,height}=level.board;
  assert.equal(cells.length,width*height);
  const pixels=Array(6).fill(0),capacity=Array(6).fill(0);
  for(const color of cells)if(color>=0)pixels[color]++;
  for(const b of level.queue.flat())capacity[b.c]+=b.n;
  assert(pixels.every(n=>n>0));assert.deepEqual(pixels,capacity);
  indexQueueBonds(level.queue);
  const {frames}=replayPath(level,entry.proof.path);
  assert.equal(frames.at(-1).status,'win');
  const trace=activationTrace(level,entry.proof.path,canActivateDiagonal);
  const ctx=context(level);
  let joint=0,checkedSingleSlot=0;
  for(const [i,column] of entry.proof.path.entries()){
    const state=frames[i].state;
    const picked=ctx.rules.topPairColumns(state,column,5);
    assert(picked);
    if(picked.length!==2)continue;
    joint++;
    for(const c of picked){
      assert.equal(ctx.rules.topPairColumns(state,c,state.ss.length+1),null);
      checkedSingleSlot++;
    }
  }
  const source=entry.animalId.startsWith('animal-zoo-')?'zoo':'formal';
  const motion=source==='zoo'?auditFlight(entry,frames):undefined;
  const walks=source==='zoo'?sampleBondStates(level,48):undefined;
  const sorted=slots?.find(s=>s.animalId===entry.animalId);
  return {order:sorted?.order??entry.sortOrder,levelId:entry.levelId,animalId:entry.animalId,version:entry.version,
    existing100:source==='formal',acceptedSample:selected.has(entry.animalId),width,height,pixels,capacity,balls:level.queue.flat().length,
    fingerprint:entry.proof.fingerprint,proofSha256:sha(canonical(entry.proof)),fullPath:entry.proof.path,
    proofPassed:true,pathLength:entry.proof.path.length,slots:5,tools:false,rescues:0,
    staticActivations:trace.staticActivated,dynamicActivations:trace.dynamicActivated,
    activeDiagonalPositions:trace.activations,jointPicks:joint,refusalsWithOneFreeSlot:checkedSingleSlot,motion,randomWalks:walks};
}
const rows=[];
for(const entry of entries)rows.push(await inspect(entry));
const report={phase,commitBefore:'447f2d84a7703c3d8304528badb28680c3d3ebd5',count:rows.length,
  proofsPassed:rows.filter(r=>r.proofPassed).length,capacityPass:rows.length,rows};
if(phase==='final'){
  const pre=read(join(out,'baseline-levels.json'));
  for(const old of pre.rows){
    const next=rows.find(r=>r.levelId===old.levelId);
    assert.equal(old.fingerprint,next.fingerprint);assert.equal(old.proofSha256,next.proofSha256);
  }
  assert.equal(pre.rows.length,105);
}
const name=phase==='batch'?'batch-'+ids.map(id=>id.slice(-3)).join('-'):phase;
writeFileSync(join(out,name+'-levels.json'),JSON.stringify(report,null,2)+'\n');
console.log(name,rows.length,'validated original/checksummed proofs, diagonal activations and capacity checks;',
  rows.map(r=>r.motion?.originsChecked??0).reduce((a,b)=>a+b,0),'zoo flight origins verified');
