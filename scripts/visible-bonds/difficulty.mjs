import {parseArgs} from 'node:util';
import {existsSync} from 'node:fs';
import {analyze} from '../expert/measure.mjs';
import {simulatePolicies,write,read} from '../v0251/common.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {readVisibleEntries,readAcceptedEntries,stem,entryDir} from './content.mjs';

const {values}=parseArgs({options:{start:{type:'string',default:'1'},end:{type:'string',default:'100'},stride:{type:'string',default:'1'},runs:{type:'string',default:'100'},force:{type:'boolean'}}});
const before=await readAcceptedEntries(),after=await readVisibleEntries();
const dir='reports/v0262.1/visibility/difficulty/',runs=+values.runs;

async function measure(entry,seed){
  const {level,proof}=entry;
  const analysis=await analyze({level,path:proof.path},seed);
  const simulations=simulatePolicies(level,seed,runs);
  const evidence=measureEvidence(level,proof,analysis,simulations,{seed,runs,depth:3});
  const {value,rating,range,coverage,confidence}=scoreV2(evidence);
  return {fingerprint:proof.fingerprint,seed,runsPerStrategy:runs,pathLength:proof.path.length,
    v1:{value:analysis.score.value,range:analysis.score.range,confidence:analysis.score.confidence,coverage:analysis.score.coverage},
    v2:{value,rating,range,confidence,coverage},pressure:analysis.pressure,uniqueDecisions:evidence.decisions.uniqueCorrect,
    searchBudget:analysis.config,policyResults:[...simulations,evidence.lookahead].map(({strategy,wins,runs,winRate})=>({strategy,wins,runs,winRate}))};
}
for(let n=+values.start;n<=+values.end;n+=+values.stride){
  const old=before[n-1],revised=after[n-1],file=dir+stem(n)+'.json',seed=(26201000+65537*n)>>>0;
  let report=existsSync(file)?read(file):null;
  if(!report||values.force||report.after.fingerprint!==revised.proof.fingerprint||report.after.runsPerStrategy!==runs){
    const prior=await measure(old,seed);
    const post=old.proof.fingerprint===revised.proof.fingerprint?prior:await measure(revised,seed);
    report={order:n,levelId:old.levelId,animalId:old.animalId,before:prior,after:post};
    write(file,report);
  }
  if(n>3){
    const v=report.after.v2;
    revised.analysisSummary={fingerprint:revised.proof.fingerprint,version:'2.0.0',score:v.value,rating:v.rating,
        coverage:v.coverage,v1:report.after.v1.value,range:v.range};
    write(entryDir+stem(n)+'.json',revised);
  }
  console.log('difficulty',n,report.before.v2.value,report.after.v2.value);
}
