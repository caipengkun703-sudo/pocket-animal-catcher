import assert from 'node:assert/strict';
import {base,digest,read,write,stem,simulatePolicies,SEEDS,derived} from './common.mjs';
import {measureEvidence,simulateLookahead} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
const n=Number(process.argv[2]),entry=base[n-1],level=entry.level;
assert.ok(await verifyProof(entry));const history=read('campaign/expert100-v2/reports/'+stem(n)+'.json').review;
assert.deepEqual(history.proof,entry.proof);
const samples={},runs=1000;
for(const [group,start] of Object.entries(SEEDS)){
 const seed=derived(start,n),policies=simulatePolicies(level,seed,runs);
 let evidence;
 if(group==='search')evidence=measureEvidence(level,entry.proof,history.analysis,policies,{seed,runs,depth:3});
 else evidence={...samples.search.evidence,simulations:policies,lookahead:simulateLookahead(level,{seed,runs,depth:3})};
 samples[group]={seed,evidence,score:scoreV2(evidence)};
}
write('campaign/v0251/baseline/metrics/'+stem(n)+'.json',{n,id:entry.levelId,fingerprint:digest(level),proof:entry.proof,samples});
