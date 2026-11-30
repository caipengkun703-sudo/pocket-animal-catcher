import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {context,fingerprint,replayPath} from '../../packages/analysis/index.mjs';

const root=new URL('../../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root)));
const level=read('campaign/expert100/levels/001.json');
const input=read('campaign/expert100/reports/001.json');
const ctx=context(level),path=input.proof.path;
assert.equal(await fingerprint(level),input.proof.fingerprint);
assert.equal(level.rules.bondMilestones.length,0);assert.ok(level.queue.flat().every(b=>b.bond===undefined));
const frames=replayPath(level,path).frames;
// Frozen worklist from the 120,000-visit baseline refinement. Read the immutable
// pre-V2 level/report so incorporating witnesses cannot empty the recheck on rerun.
const targets=[[0,2],[1,2],[2,2],[3,1],[3,2],[4,1],[10,2],[11,2],[12,2],[13,2],[14,2]]
  .map(([step,column])=>({step,column}));
for(const {step,column} of targets)assert.ok(input.analysis.decisions[step].operations.some(op=>
  op.variants.some(v=>v.column===column&&v.status==='unknown')));
const budget=1900000,perRoot=330000,dead=new Set(),wins=new Map(),audit=createHash('sha256');
const width=level.board.width;
// On THIS unbound, tool-free level each column of the grid is an immutable top
// prefix: the engine removes only its bottommost occupied cell. Remaining heights
// therefore encode the grid exactly. Queue lengths determine the queue suffixes.
// The core solver also keys occupied balls by (color,remaining) in serial order;
// absolute serial/ball IDs cannot influence a capture or a future unbound selection.
function key(s){
  const heights=Array(width).fill(0);
  for(let i=0;i<s.a.length;i++)if(s.a[i]>=0)heights[i%width]++;
  const slots=s.ss.map(b=>b.c*16+b.n+1);
  return String.fromCharCode(...heights,...s.q.map(c=>c.length),...slots);
}
const priority=new Map(frames.slice(1).flatMap(f=>f.selected.map(b=>[b.id,f.step])));
for(let i=0;i<path.length;i++)wins.set(key(frames[i].state),path.slice(i));
let expanded=0,cacheHits=0,edges=0;
const cutoff=Symbol('budget');
function search(state,stop){
  const end=ctx.rules.outcome(state,5);
  if(end==='win')return [];
  if(end==='lose')return null;
  const k=key(state);
  if(wins.has(k)){cacheHits++;return wins.get(k);}
  if(dead.has(k)){cacheHits++;return null;}
  if(expanded>=stop)return cutoff;
  expanded++;
  const choices=[];
  for(let c=0;c<4;c++){
    if(!ctx.rules.topPairColumns(state,c,5))continue;
    choices.push({c,id:state.q[c][0].id});
  }
  choices.sort((a,b)=>priority.get(a.id)-priority.get(b.id)||a.c-b.c);
  for(const {c} of choices){
    const next=ctx.rules.advanceRuntime(state,c,5);
    edges++;assert.ok(next);
    const tail=search(next,stop);
    if(tail===cutoff)return cutoff;
    if(tail){const result=[c,...tail];wins.set(k,result);return result;}
  }
  dead.add(k);
  // Length prefix prevents ambiguity between variable-length slot encodings.
  const packed=Buffer.from(k,'latin1');audit.update(Buffer.from([packed.length]));audit.update(packed);
  return null;
}
const rows=[];
for(const t of targets.reverse()){
  const before=frames[t.step].state,next=ctx.rules.advanceRuntime(before,t.column,5);
  assert.ok(next);const old=expanded;
  const result=search(next,Math.min(budget,old+perRoot));
  const row={...t,status:result===cutoff?'unknown':result?'solvable':'unsolvable',expanded:expanded-old};
  if(Array.isArray(result)){
    const proof=ctx.rules.validateSolution(before,[t.column,...result],{capacity:5,total:ctx.total});
    assert.ok(proof.valid,'Witness rejected');row.tail=result;
    assert.ok(ctx.rules.validateSolution(ctx.initial,[...path.slice(0,t.step),t.column,...result],{capacity:5,total:ctx.total}).valid);
  }
  if(row.status==='unsolvable'){
    // Independent original solver corroboration; a cutoff never proves loss.
    const budget=2000000;
    const certified=ctx.rules.solveLevel(next,{capacity:5,total:ctx.total,budget});
    row.originalSolver={budget,visits:certified.visits,status:certified.status};
    assert.equal(certified.status,'unsolved','Shared solver must exhaust the branch within budget');
  }
  rows.push(row);
  console.log('001',row.step,row.column,row.status,'expanded',row.expanded);
}
writeFileSync(new URL('docs/difficulty-v2/coverage-witness.json',root),JSON.stringify({
  format:'animal-catcher-001-branch-witnesses',fingerprint:input.proof.fingerprint,originalVerifiedPath:path,
  capacity:5,tools:false,rescue:false,method:'public advanceRuntime/outcome; acyclic complete DFS with shared exact canonical dead-state table; replay every positive from the initial level',budget,perRoot,
  expanded,edges,cacheHits,verifiedDeadStates:dead.size,deadStatePostorderSha256:audit.digest('hex'),rows:rows.reverse(),
},null,2)+'\n');
