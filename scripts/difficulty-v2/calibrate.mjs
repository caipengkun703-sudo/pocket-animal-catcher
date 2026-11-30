import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {context,SCORE_VERSION as V1} from '../../packages/analysis/index.mjs';
import {analyze,simulate} from '../expert/measure.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {SCORE_VERSION,scoreV2} from '../../packages/difficulty-v2/score.mjs';

const root=new URL('../../',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL(file,root),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
// These ordinal anchors were specified before running the 100 campaign levels.
// Six horizontal bands and the exact same inventory isolate queue dependency.
function fixture(id,columns){
  const level=read('levels/level-01.json');
  level.id=id; level.order=9000; level.name=id;
  level.rules.legacyLevelIndex=3;level.rules.bondMilestones=[];
  level.board={width:12,height:12,cells:Array.from({length:144},(_,k)=>Math.floor(k/24))};
  level.queue=columns.map(col=>col.map(c=>({c,n:12})));
  let nextId=1;for(const col of level.queue)for(const ball of col)ball.id=nextId++;
  delete level.referenceSolution;
  return level;
}
function layeredGate(waiting,color=0){
  const colors=Array.from({length:48},(_,i)=>5-Math.floor(i/8));
  const lane=Array(waiting).fill(color);
  let reserved=waiting,decoyCount=0;
  for(const c of colors){
    if(c===color&&reserved){reserved--;continue;}
    if(c===0){decoyCount++;continue;}
    lane.push(c);
  }
  const decoys=Array.from({length:3},()=>[]);
  for(let i=0;i<decoyCount;i++)decoys[i%3].push(0);
  const l=fixture('cal-gate-'+waiting+'-color-'+color,waiting===0?[colors,[],[],[]]:[lane,...decoys]);
  l.board={width:24,height:24,cells:Array.from({length:576},(_,k)=>Math.floor(k/96))};
  return l;
}
const designs=[
  ['gate-0','未设置门槛，按外层颜色顺序选取',layeredGate(0)],
  ['gate-2','主列入口有两颗末层球，另三列可提前占位',layeredGate(2)],
  ['gate-mid','开局四球等待中层色，前两层清除后释放',layeredGate(4,3)],
  ['gate-4','主列入口有四颗末层球，另三列的错误选取可以立刻占满槽位',layeredGate(4)],
  ['unopposed','顺序供应，每步一项可选',fixture('cal-unopposed',[[5,5,4,4,3,3,2,2,1,1,0,0],[],[],[]])],
  ['fork','分叉供应，玩家可提前选中未暴露的颜色',fixture('cal-fork',[[5,3,1],[5,2,0],[4,4,2],[3,1,0]])],
  ['trap','关键外层颜色在三颗等待球后面，其他列提前占槽',fixture('cal-trap',[[1,3,4,5,5],[0,2,4],[0,1],[3,2]])],
  ['archive-01','独立历史关 01',read('levels/level-01.json')],
  ['archive-manual','独立历史手动编排样例',read('examples/level-31-manual-final/level.level.json')],
];
const seed=0x43a1ba7,runs=200,depth=3,samples=[];
for(const [label,purpose,level] of designs){
  const ctx=context(level),proof=ctx.rules.solveLevel(ctx.initial,{budget:50000,total:ctx.total,capacity:5});
  assert.ok(proof.verified);
  const analysis=await analyze({level,path:proof.path},seed);
  const trials=simulate(level,seed,runs);
  const evidence=measureEvidence(level,proof.path,analysis,trials,{seed,runs,depth});
  const score=scoreV2(evidence);
  samples.push({label,purpose,id:level.id,levelHash:sha(JSON.stringify(level)),path:proof.path,coverage:score.coverage,
    v1:analysis.score.value,v2:score.value,range:score.range,rating:score.rating,score,evidence});
  console.log(label,'V1',analysis.score.value,'V2',score.value,'choice nodes',evidence.decisions.choiceNodes,'lookahead',evidence.lookahead.wins+'/'+runs);
}
assert.ok(samples[0].score.unrounded<samples[1].score.unrounded);
assert.ok(samples[1].score.unrounded<samples[2].score.unrounded);
assert.ok(samples[2].score.unrounded<samples[3].score.unrounded);
assert.deepEqual(samples.slice(0,4).map(s=>s.path.length),[48,48,48,48]);
const source=readFileSync(new URL('packages/difficulty-v2/score.mjs',root));
mkdirSync(new URL('docs/difficulty-v2/',root),{recursive:true});
writeFileSync(new URL('docs/difficulty-v2/calibration.json',root),JSON.stringify({
  format:'animal-catcher-difficulty-calibration',v1Version:V1,v2Version:SCORE_VERSION,
  scoreSourceSha256:sha(source),threshold:81,seed,runsPerStrategy:runs,depth,
  method:'Fixed ordinal anchors + independent historical controls; no campaign ID, fitted weight, player estimate or fitted expert cutoff.',
  samples
},null,2)+'\n');
