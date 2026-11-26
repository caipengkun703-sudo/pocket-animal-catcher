import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {assertLevel} from '../packages/level-format/index.js';
import {assertDraft,pixelStats} from '../packages/editor-model/index.js';
import {createRules} from '../packages/core/index.js';
const root=new URL('../',import.meta.url);
const original=JSON.parse(readFileSync(new URL('examples/level-31-manual-final/level.level.json',root)));
for(const key of ['A','B','C']){
 const dir=new URL(`examples/v0234-${key}/`,root),read=f=>JSON.parse(readFileSync(new URL(f,dir)));
 const l=assertLevel(read('level.level.json')),d=assertDraft(read('level.draft.json')),stored=read('engine-proof.json');
 assert.deepEqual(d.level,l);assert.deepEqual(l.board,original.board);assert.deepEqual(l.palette,original.palette);
 const stats=pixelStats(l),pairs=l.queue.flat().filter(b=>b.bond!==undefined).length/2;
 assert.ok(stats.total>=500&&stats.total<=600&&stats.balanced);assert.equal(l.rules.slotCapacity,5);
 assert.equal(pairs,key==='A'?0:2);assert.equal(l.rules.bondMilestones.length,key==='C'?3:0);
 const rules=createRules({size:l.board.width,levelIndex:l.rules.legacyLevelIndex,seed:l.generation.seed,bondMilestones:l.rules.bondMilestones});
 const initial={a:l.board.cells,q:l.queue,ss:[]},opts={capacity:5,total:stats.total,budget:5000};
 const proof=rules.solveLevel(initial,opts);assert.equal(proof.status,'solved');assert.equal(proof.verified,true);
 const replay=rules.validateSolution(initial,stored.path,opts);assert.equal(replay.valid,true);assert.equal(replay.reason,'win');
 assert.deepEqual(replay.events,stored.replay.events);
 const staticIds=new Set(l.queue.flat().filter(b=>b.bond!==undefined).map(b=>b.id)),staticSelections=[];
 for(let i=0;i<stored.path.length;i++){
  const pre=rules.validateSolution(initial,stored.path.slice(0,i),opts).state;
  const cols=rules.topPairColumns(pre,stored.path[i],5);assert.ok(cols);
  const ids=cols.map(c=>pre.q[c][0].id);if(ids.length===2&&ids.every(id=>staticIds.has(id)))staticSelections.push({step:i+1,ids,freeSlots:5-pre.ss.length});
 }
 assert.equal(staticSelections.length,pairs);if(key==='C')assert.equal(replay.events.length,3);
 console.log(JSON.stringify({sample:key,stats,pairs,thresholds:l.rules.bondMilestones,steps:stored.path.length,solverStatus:proof.status,replay:replay.reason,staticSelections,dynamicEvents:replay.events,verifiedBrowser:false}));
}
