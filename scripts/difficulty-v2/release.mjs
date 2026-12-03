import assert from 'node:assert/strict';
import {copyFileSync,readdirSync} from 'node:fs';
import {context,fingerprint} from '../../packages/analysis/index.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {backupArchivedPackage,readArchivedPackage,verifyProof} from '../../packages/operations/model.mjs';
import {validateLevel} from '../../packages/level-format/index.js';
import {verifyParallel} from '../expert/verify.mjs';
import {misses} from '../expert/measure.mjs';
import {num,root,read,write,exists} from '../expert/art.mjs';
import {dest,original,oldReport} from './review.mjs';
import {trialDir,improvements} from './optimize.mjs';
const legacy=read('public/expert100/release.json'),library=structuredClone(legacy.payload);
const selection=read(dest+'selection-policy.json'),rows=[], rounds=readdirSync(new URL(trialDir+'rounds/',root)).sort();
for(let n=1;n<=100;n++){
  const stem=num(n),hist=oldReport(n),before=original(n),entry=library.entries[n-1],ref=read(dest+'baseline-v1/'+stem+'.json'),initial=read(dest+'baseline-v2/'+stem+'.json');
  const changed=exists(trialDir+'best/'+stem+'.json'),best=changed?read(trialDir+'best/'+stem+'.json'):null;
  if(selection[n-1].selected&&!rounds.some(f=>f.startsWith(stem+'-')))throw Error('Missing search checkpoint for '+stem);
  if(changed)assert.ok(selection[n-1].selected);
  const level=best?.level??before,review=best?.review??ref,result=best?.result??initial;
  assert.ok(validateLevel(level).valid);assert.equal(level.id,before.id);assert.equal(level.order,n);
  assert.deepEqual(level.board,before.board);assert.deepEqual(level.palette,before.palette);
  assert.deepEqual(level.queue.flat().sort((a,b)=>a.id-b.id),before.queue.flat().sort((a,b)=>a.id-b.id));
  assert.deepEqual(result.score,scoreV2(result.evidence));assert.deepEqual(initial.score,scoreV2(initial.evidence));
  assert.equal(result.evidence.lookahead.runs,1000);
  const ctx=context(level),sol=ctx.rules.solveLevel(ctx.initial,{total:ctx.total,capacity:5,budget:5000});
  assert.ok(sol.verified);assert.deepEqual(review.proof.path,sol.path);assert.equal(review.proof.fingerprint,await fingerprint(level));
  assert.deepEqual(review.parallel,verifyParallel(level,sol.path));assert.equal(review.parallel.dynamicEvents.length,level.rules.bondMilestones.length);
  const changes=improvements(initial,result);
  if(changed){assert.ok(changes.length>=2&&result.score.unrounded>=initial.score.unrounded+1.5);assert.notDeepEqual(level.queue,before.queue);}
  for(const witness of Object.values(result.evidence.lookahead.witnesses??{})){
    const replay=ctx.rules.validateSolution(ctx.initial,witness.path,{capacity:5,total:ctx.total});
    assert.ok(['lose','win'].includes(ctx.rules.outcome(replay.state,5)));
  }
  const otherMisses=misses(review.analysis,review.simulations).filter(x=>x!=='score-below-expert');
  assert.deepEqual(otherMisses,[]);
  entry.level=level;entry.proof=review.proof;if(changed)entry.version++;
  entry.analysisSummary={fingerprint:review.proof.fingerprint,score:result.score.value,coverage:result.score.coverage,
    version:result.score.version,rating:result.score.rating,v1:review.analysis.score.value};
  await verifyProof(entry);
  const trace=rounds.filter(f=>f.startsWith(stem+'-')).map(f=>read(trialDir+'rounds/'+f));
  const row={number:n,id:level.id,name:hist.name,animalId:hist.animalId,changed,version:entry.version,
    historicalV1:hist.analysis.score.value,baselineV1:ref.analysis.score.value,finalV1:review.analysis.score.value,
    baselineV2:initial.score.value,finalV2:result.score.value,rawBefore:initial.score.unrounded,rawAfter:result.score.unrounded,rating:result.score.rating,interval:result.score.range,
    historicalCoverage:hist.analysis.branches.coverage,baselineCoverage:ref.analysis.branches.coverage,finalCoverage:review.analysis.branches.coverage,
    historicalUnknown:hist.analysis.branches.unknownOperations,baselineUnknown:ref.analysis.branches.unknownOperations,finalUnknown:review.analysis.branches.unknownOperations,
    lookaheadBefore:initial.evidence.lookahead.winRate,lookaheadAfter:result.evidence.lookahead.winRate,strategies:review.simulations,
    stepsBefore:ref.proof.path.length,stepsAfter:sol.path.length,balls:level.queue.flat().length,highPressure:review.analysis.pressure.highPressureRatio,
    unique:review.analysis.branches.uniqueCorrectNodes,staticPairs:level.queue.flat().filter(b=>b.bond).length/2,dynamic:sol.bondEvents.length,
    gains:changes,selection:selection[n-1].reason,signals:selection[n-1].signals,attempts:trace.reduce((s,r)=>s+r.attempts,0),
    notMet:[...(result.score.rating==='专家'?[]:['v2-expert']),...(review.analysis.branches.coverage===1?[]:['full-path-branch-coverage']),...otherMisses]};
  write(dest+'levels/'+stem+'.json',level);write(dest+'proofs/'+stem+'.json',review.proof);
  write(dest+'reports/'+stem+'.json',{summary:row,review,result,search:trace,winningSearchRound:best?.round??null});
  rows.push(row);
}
const rank=(row,k)=>1+rows.filter(r=>r[k]>row[k]).length;
for(const r of rows){r.differenceFinalV2MinusV1=r.finalV2-r.finalV1;r.optimizationDeltaV2=r.finalV2-r.baselineV2;r.rankBefore=rank(r,'rawBefore');r.rankAfter=rank(r,'rawAfter');r.roundedRank=rank(r,'finalV2');}
write(dest+'comparison.json',rows);
const pack=await backupArchivedPackage(library);
const reimport=await readArchivedPackage(pack);assert.deepEqual(reimport,library);
write('public/expert100-v2/release.json',pack);
console.log(JSON.stringify({levels:rows.length,changed:rows.filter(r=>r.changed).length,rank100:rows[99].rankAfter,score100:rows[99].finalV2}));
