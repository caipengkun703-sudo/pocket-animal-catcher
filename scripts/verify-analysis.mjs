import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {context,transition,replayPath,pressureMetrics,branchMetrics,scoreDifficulty,fingerprint} from '../packages/analysis/index.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const index=read('examples/analysis/index.json');assert.equal(index.results.length,34);
let frames=0,branches=0,trials=0;
for(const item of index.results){
 const file='examples/analysis/'+item.file,bytes=readFileSync(new URL(file,root)),r=JSON.parse(bytes),level=read(item.source),ctx=context(level);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
 assert.equal(r.level.dataFingerprint,await fingerprint(level));
 assert.deepEqual(replayPath(level,r.replay.path),r.replay);
 for(const frame of r.replay.frames){assert.deepEqual(ctx.rules.validateSolution(ctx.initial,r.replay.path.slice(0,frame.step),{total:ctx.total,capacity:5}).state,frame.state);frames++;}
 assert.deepEqual(pressureMetrics(r.replay.frames),r.pressure);assert.deepEqual(branchMetrics(r.decisions),r.branches);assert.deepEqual(scoreDifficulty(r.pressure,r.branches,r.config.weights),r.score);
 for(const d of r.decisions)for(const op of d.operations)for(const v of op.variants)if(v.status==='solvable'){const next=transition(ctx,r.replay.frames[d.step].state,v.column);assert.equal(ctx.rules.validateSolution(next.state,v.path??[],{total:ctx.total,capacity:5}).valid,true);branches++;}
 for(const s of r.simulations)for(const t of s.trials){const state=ctx.rules.validateSolution(ctx.initial,t.path,{total:ctx.total,capacity:5}).state;assert.equal(ctx.rules.outcome(state,5),t.status==='unknown'?'play':t.status);trials++;}
 console.log(`PASS ${item.sample}: ${r.replay.frames.length} frames, coverage ${r.branches.coverage}, score ${r.score.value??'unrated'}`);
}
console.log(JSON.stringify({reports:34,verifiedFrames:frames,verifiedSolvableVariants:branches,verifiedTrialPaths:trials}));
