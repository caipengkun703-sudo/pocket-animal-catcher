// Compares the projected Player GameSession with the web client's real stable-turn entry point.
// Proofs are read by this script only; its module is not imported by a shipping game.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {prepareReleaseContent,readReleaseEntries,releaseSource} from '../build.mjs';
import {runtimeFor,initialRuntime,runtimeOutcome} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';
import {playerRulesPlugin} from '../../scripts/v0250/web-rules.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const d=new URL('../../'+(process.env.AC_QA_OUTPUT??'docs/v0262.1/diagonal')+'/',import.meta.url);
const bundled=await build({configFile:false,root,logLevel:'error',plugins:[playerRulesPlugin()],
  build:{target:'es2018',write:false,minify:false,lib:{entry:fileURLToPath(new URL('../src/operations-session.ts',import.meta.url)),formats:['es']}}});
const compiled=[bundled].flat()[0].output.find(o=>o.type==='chunk');
const {OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'));
const {entries,images}=await prepareReleaseContent();
const source=await readReleaseEntries(),session=new OperationsSession(entries,new Map());
const rows=[];
for(const [index,stage] of entries.entries()){
  const {level}=stage,{proof}=source[index],pixels=level.board.cells.filter(v=>v!==-1).length;
  assert.ok(session.start(stage.levelId).ok);
  const rules=runtimeFor(level),seen=new Set(),trace=createHash('sha256');
  const activations=[],linked=[],multiple=[],sameColorParallel=[];
  let web=initialRuntime(level);
  for(const [i,col] of proof.path.entries()){
    const picks=rules.selection(web.queue,web.slots,col);
    assert.ok(picks?.length,'Invalid web input at '+stage.levelId+' step '+(i+1));
    if(picks.length===2)linked.push(i+1);
    for(const {c,row} of picks){
      const slot=web.slots.indexOf(null);
      assert.notEqual(slot,-1);
      const [ball]=web.queue[c].splice(row,1);
      web.slots[slot]={...ball,display:ball.n,ready:false,running:false,serial:++web.serial};
    }
    const turn=confirmSelection(rules,web,pixels);
    web=turn.state;
    const result=session.pick(col);
    assert.equal(result.ok,true,stage.levelId+' '+result.message);
    assert.deepEqual(session.runtime,web,'runtime diverged at '+stage.levelId+' step '+(i+1));
    assert.deepEqual(result.events,turn.events);
    assert.equal(session.outcome,runtimeOutcome(rules,web));
    assert.equal(web.slots.length,5);
    if(turn.freshBondIds.length)activations.push({step:i+1,ballIds:turn.freshBondIds});
    const lanes=new Set(result.events.map(e=>e.ballId));
    if(lanes.size>1)multiple.push(lanes.size);
    const laneColors=new Map(result.events.map(e=>[e.ballId,e.color]));
    if(lanes.size>new Set(laneColors.values()).size)sameColorParallel.push(i+1);
    for(const e of result.events){
      assert.equal(level.board.cells[e.pixel],e.color);
      assert.equal(seen.has(e.pixel),false,stage.levelId+' duplicate '+e.pixel);
      assert.equal(e.zone,'normal');seen.add(e.pixel);
    }
    trace.update(JSON.stringify([col,web,turn.events])+'\n');
  }
  assert.equal(session.outcome,'win');
  assert.equal(seen.size,pixels);
  assert.ok(session.stats.collected.includes(stage.animalId));
  const merged=Number(level.queue.flat().filter(b=>b.bond!=null).length)/2;
  rows.push({order:index+1,levelId:stage.levelId,animalId:stage.animalId,name:stage.name,version:stage.version,
    source:releaseSource(index+1),fingerprint:stage.fingerprint,protocol:true,capacityConserved:true,
    pixels,balls:level.queue.flat().length,steps:proof.path.length,slots:5,tools:0,rescues:0,
    verifiedCaptureEvents:seen.size,duplicatePixels:0,parallelTurns:multiple.length,sameColorParallelSteps:sameColorParallel,maxActiveCaptureLanes:Math.max(1,...multiple),
    staticPairs:merged,dynamicThresholds:level.rules.bondMilestones,dynamicActivations:activations,jointPicks:linked,
    win:true,collectionVerified:true,stepTraceSha256:trace.digest('hex')});
}
assert.equal(rows.length,100);assert.equal(session.stats.completed.length,100);
assert.equal(session.stats.collected.length,100);assert.equal(images.size,200);
await mkdir(d,{recursive:true});
await writeFile(new URL('campaign-replay.json',d),JSON.stringify({
  verification:'Production-projected mini-game session and web confirmSelection checked at each selection, including event ownership and dynamic bond activations.',
  totals:{levels:rows.length,steps:rows.reduce((n,r)=>n+r.steps,0),capturedPixels:rows.reduce((n,r)=>n+r.pixels,0),
    staticBonds:rows.reduce((n,r)=>n+r.staticPairs,0),dynamicActivations:rows.reduce((n,r)=>n+r.dynamicActivations.length,0),
    parallelTurns:rows.reduce((n,r)=>n+r.parallelTurns,0),sameColorParallelTurns:rows.reduce((n,r)=>n+r.sameColorParallelSteps.length,0),maxLanes:Math.max(...rows.map(r=>r.maxActiveCaptureLanes))},rows
},null,2)+'\n');
console.log('100/100 projected sessions match web turns, prove wins, and unlock the expected animals');
