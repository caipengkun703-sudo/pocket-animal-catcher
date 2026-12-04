import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {context,transition,simulateTrial,replayPath,legalOperations,fingerprint} from '../../packages/analysis/index.mjs';
const level=JSON.parse(await readFile(new URL('../../wechat-minigame/content/Tutorial-00.json',import.meta.url)));
const ctx=context(level), memo=new Map();
let maxStableSlots=0;
function visit(state){
  const key=JSON.stringify(state);
  if(memo.has(key))return memo.get(key);
  maxStableSlots=Math.max(maxStableSlots,state.ss.length);
  const outcome=ctx.rules.outcome(state,5), paths={wins:Number(outcome==='win'),losses:Number(outcome==='lose')};
  if(outcome==='play'){
    const ops=legalOperations(ctx.rules,state);assert(ops.length);
    for(const op of ops)for(const col of op.initiators){
      const next=visit(transition(ctx,state,col).state);paths.wins+=next.wins;paths.losses+=next.losses;
    }
  }
  memo.set(key,paths);return paths;
}
const exhaustive=visit(ctx.initial);
const solved=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget:50000});
assert.equal(solved.status,'solved');
const {frames}=replayPath(level,solved.path);
const first=Array.from({length:4},(_,col)=>transition(ctx,ctx.initial,col).removed);
const runs=[];
for(const base of [281000,78281000])for(const strategy of ['random','release-slots']){
  let wins=0,losses=0;
  for(let i=0;i<1000;i++){
    const {status}=simulateTrial(ctx,strategy,base+i);
    assert(['win','lose'].includes(status));if(status==='win')wins++;else losses++;
  }
  runs.push({strategy,firstSeed:base,lastSeed:base+999,wins,losses,runs:1000});
}
const report={levelId:level.id,pixels:ctx.total,colors:new Set(level.board.cells.filter(c=>c>=0)).size,balls:level.queue.flat().length,
  firstPickRemovals:first,exhaustive,uniqueStates:memo.size,maxStableSlots,runs};
const out=resolve(process.env.AC_QA_OUTPUT??'docs/v0281/release');await mkdir(out,{recursive:true});
await writeFile(resolve(out,'practice-analysis.json'),JSON.stringify(report,null,2));
await writeFile(resolve(out,'practice-proof.json'),JSON.stringify({id:level.id,fingerprint:await fingerprint(level),capacity:5,tools:0,rescues:0,path:solved.path,removed:frames.slice(1).map(f=>f.removed),status:frames.at(-1).status},null,2));
console.log(JSON.stringify(report));assert.equal(exhaustive.losses,0);assert(runs.every(r=>r.wins>=1000*(r.strategy==='random'?.95:1)));
