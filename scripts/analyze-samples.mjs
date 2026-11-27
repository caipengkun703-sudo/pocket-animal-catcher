import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {analyzeLevel,context,canonical,transition} from '../packages/analysis/index.mjs';
import {fixture,fixtureState} from '../tests/analysis-fixtures.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const out=new URL('examples/analysis/',root);mkdirSync(out,{recursive:true});
const samples=[...Array.from({length:30},(_,i)=>({key:`level-${String(i+1).padStart(2,'0')}`,file:`levels/level-${String(i+1).padStart(2,'0')}.json`,mode:'quick'})),{key:'manual-31',file:'examples/level-31-manual-final/level.level.json',proof:'examples/level-31-manual-final/browser-solver.json',mode:'deep'},...['A','B','C'].map(k=>({key:'bond-'+k,file:`examples/v0234-${k}/level.level.json`,proof:`examples/v0234-${k}/engine-proof.json`,mode:'deep'}))];
const results=[];
for(const s of samples){
 const level=read(s.file),before=canonical(level),ctx=context(level),proof=s.proof?read(s.proof):ctx.rules.solveLevel(ctx.initial,{budget:5000,total:ctx.total,capacity:5});const path=proof.path??proof.result?.path;assert.ok(path);
 const report=await analyzeLevel(level,{mode:s.mode},{path});assert.equal(canonical(level),before);
 for(const f of report.replay.frames){const expected=ctx.rules.validateSolution(ctx.initial,path.slice(0,f.step),{total:ctx.total,capacity:5});assert.deepEqual(f.state,expected.state);}
 for(const d of report.decisions)for(const op of d.operations)for(const v of op.variants)if(v.status==='solvable'){const next=transition(ctx,report.replay.frames[d.step].state,v.column);assert.equal(ctx.rules.validateSolution(next.state,v.path??[],{total:ctx.total,capacity:5}).valid,true);}
 // Deep acceptance runs twice: exact output, including seeded simulations.
 if(s.mode==='deep')assert.deepEqual(await analyzeLevel(level,{mode:s.mode},{path}),report);
 const bytes=JSON.stringify(report,null,2)+'\n',file=s.key+'.analysis.json';writeFileSync(new URL(file,out),bytes);
 const row={sample:s.key,source:s.file,mode:s.mode,file,sha256:createHash('sha256').update(bytes).digest('hex'),frames:report.replay.frames.length,coverage:report.branches.coverage,score:report.score.value,rating:report.score.rating,steps:path.length,unique:report.branches.uniqueCorrectNodes,strategies:report.simulations.map(x=>({strategy:x.strategy,completed:x.completed,winRate:x.winRate})),allFramesVerified:true,repeatable:s.mode==='deep'?true:'covered by deterministic unit tests'};results.push(row);console.log(JSON.stringify(row));
}
writeFileSync(new URL('index.json',out),JSON.stringify({analysisVersion:'1.0.0',scoreVersion:'1.0.0',results},null,2)+'\n');
mkdirSync(new URL('fixtures/',out),{recursive:true});writeFileSync(new URL('fixtures/branch-fixture.level.json',out),JSON.stringify(fixture(),null,2)+'\n');
const {ctx,state}=fixtureState();writeFileSync(new URL('fixtures/reachable-states.json',out),JSON.stringify({source:'branch-fixture.level.json',uniqueChoice:{path:[0,0,0],state},certainDeadBranch:{path:[0,0,0,0],state:transition(ctx,state,0).state},multipleChoices:{path:[],state:ctx.initial},budgetUnknown:{path:[0,0,0],branchBudget:1}},null,2)+'\n');
