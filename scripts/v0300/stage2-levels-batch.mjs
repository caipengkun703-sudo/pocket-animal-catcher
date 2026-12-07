// Run one of four batches in the documented design order; keep each CPU-heavy
// search or simulation in its own process so it can be resumed after a failure.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {newAnimals,read,write,entryPath,proofPath,reports,suffix,boardFor} from './stage2-levels-common.mjs';
import {loadBatchResources} from './stage2-levels-assets.mjs';

const batch=Number(process.argv[2]);
assert(Number.isInteger(batch)&&batch>=1&&batch<=4,'Pass a batch number from 1 to 4');
const ids=newAnimals().slice((batch-1)*5,batch*5);
assert.equal(ids.length,5);
const manifest=n=>join(reports,'batches','batch-'+n+'.json');
if(batch>1){assert(existsSync(manifest(batch-1))&&read(manifest(batch-1)).passed,'Previous batch needs review');}
function run(script,id){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['scripts/v0300/'+script,id],{stdio:'inherit',windowsHide:true});
    child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error(script+' '+id+' exited '+code)));
  });
}
for(const a of ids)boardFor(a);
const loadedResources=await loadBatchResources(ids);
// Each level is selected independently from its own training seed. Running its
// verification immediately lets a short search overlap a longer sibling search.
const failures=await Promise.allSettled(ids.map(async a=>{
    await run('stage2-levels-search.mjs',a.animalId);
    if(existsSync(proofPath(a.animalId))&&read(proofPath(a.animalId)).simulationInput==='frozen-native-grid'){
      const r=read(proofPath(a.animalId));assert.equal(r.fingerprint,read(entryPath(a.animalId)).proof.fingerprint);
      assert.equal(r.groups.B.policies.reduce((n,p)=>n+p.runs,0),4000);
      return;
    }
    await run('stage2-levels-verify.mjs',a.animalId);
}));
for(const result of failures)if(result.status==='rejected')throw result.reason;
const rows=ids.map(a=>read(proofPath(a.animalId)));
assert.equal(new Set(rows.map(r=>r.levelId)).size,5);assert.equal(new Set(rows.map(r=>r.animalId)).size,5);
const results=rows.map(r=>{
  const actual=r.groups.B.policies,likeness={releaseDifference:actual[1].winRate-r.reference.release,
    lookaheadDifference:actual[3].winRate-r.reference.lookahead,
    uniqueRatioDifference:r.metrics.uniqueRatio-r.reference.uniqueRatio,fourSlotFractionDifference:r.fourRatio-r.reference.fourRatio,
    originalScoreDifference:r.originalScoreV1.value-r.reference.score};
  return {animalId:r.animalId,name:r.name,order:r.order,target:r.target,fingerprint:r.fingerprint,scoreV1:r.originalScoreV1.value,
    verified:r.independent.verified,bonds:r.bonds.activations.length,resources:r.resources,pixels:r.pixels,likeness,
    completedGames:Object.values(r.groups).flatMap(g=>g.policies).reduce((n,p)=>n+p.runs,0)};
});
assert(results.every(r=>r.completedGames===8000&&r.verified&&r.bonds===2));
// A coarse warning detects a radically different profile. Keep detailed signed
// differences even when this screen passes; this is not a new difficulty score.
const majorDifferences=results.filter(({likeness:d})=>Math.abs(d.releaseDifference)>.14 ||
  Math.abs(d.lookaheadDifference)>.40 || Math.abs(d.fourSlotFractionDifference)>.28 ||
  Math.abs(d.uniqueRatioDifference)>.36);
const passed=majorDifferences.length===0;
write(manifest(batch),{batch,passed,technicalPassed:true,loadedResources,majorDifferences:majorDifferences.map(r=>r.animalId),
  completedGames:results.reduce((s,r)=>s+r.completedGames,0),results});
console.table(results.map(({name,target,scoreV1,pixels,completedGames})=>({name,target,scoreV1,pixels,completedGames})));
assert(passed,'Pause subsequent batches and review the stated experience differences');
