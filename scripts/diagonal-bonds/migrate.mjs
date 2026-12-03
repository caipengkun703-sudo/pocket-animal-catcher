import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {existsSync} from 'node:fs';
import {context} from '../../packages/analysis/index.mjs';
import {createProof,verifyProof} from '../../packages/operations/model.mjs';
import {readVisibleEntries,stem,releaseDigest} from '../visible-bonds/release-entries.mjs';
import {read,write} from '../v0251/common.mjs';
import {proposals,alternatePlacements} from './rearrange.mjs';

const {values}=parseArgs({options:{start:{type:'string',default:'4'},end:{type:'string',default:'100'},stride:{type:'string',default:'1'},force:{type:'boolean'},candidate:{type:'string'}}});
const old=await readVisibleEntries();
for(let n=+values.start;n<=+values.end;n+=+values.stride){
  if(n<4)continue;
  const parent=old[n-1],target='campaign/v0262.1-diagonal/entries/'+stem(n)+'.json';
  const log='reports/v0262.1/diagonal/migration/'+stem(n)+'.json';
  if(existsSync(target)&&!values.force&&values.candidate===undefined){await verifyProof(read(target));continue;}
  await verifyProof(parent);
  const candidates=proposals(parent.level.queue),attempts=[];
  let chosen;
  for(const [round,budget] of [800,8000,50000,3000,25000].entries()){
    if(round===3)candidates.push(...alternatePlacements(parent.level.queue,candidates));
    for(const [idx,p] of candidates.entries()){
      if(values.candidate!==undefined&&idx!==Number(values.candidate))continue;
      const level={...parent.level,rules:{...parent.level.rules,bondPolicy:'visible-diagonal-v1'},queue:p.queue};
      const ctx=context(level),opts={capacity:5,total:ctx.total,budget};
      let path=parent.proof.path,method='previous proof verified';
      if(!ctx.rules.validateSolution(ctx.initial,path,opts).valid){
        const result=ctx.rules.solveLevel(ctx.initial,opts);
        attempts.push({idx,budget,status:result.status,visits:result.visits});
        if(!result.verified)continue;
        method='shared solver';path=result.path;
      }
      const proof=await createProof(level,path);
      assert.equal(proof.fingerprint,releaseDigest(level));
      const entry={...parent,level,proof,version:parent.version+1,previousFingerprint:parent.proof.fingerprint,analysisSummary:null};
      await verifyProof(entry);
      write(target,entry);write(log,{levelId:entry.levelId,previousFingerprint:entry.previousFingerprint,fingerprint:proof.fingerprint,method,index:idx,
        candidates:candidates.length,moves:p.moves,changedPositions:p.changed,attempts});
      chosen=entry;break;
    }
    if(chosen)break;
  }
  if(!chosen)throw Error('No verified placement for '+n+' candidates='+candidates.length);
  console.log(n,chosen.proof.path.length,candidates.length);
}
