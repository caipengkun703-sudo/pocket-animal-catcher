// Independent evidence for non-proof branches which reached analyzeLevel's
// configured per-branch cap. Do not overwrite V1/V2 scores or analysis logs.
import {parse,save} from './common.mjs';
import {context,replayPath,transition} from '../../../packages/analysis/index.mjs';
import assert from 'node:assert/strict';
for(const id of process.argv.slice(2)){
 const kind=process.env.V1220_KIND||'old';
 const level=parse('data/'+kind+'/'+id),proof=parse('data/'+kind+'/'+id+'.proof');
 const branch=parse('analysis/'+kind+'/'+id+'-branches');
 assert.equal(branch.fingerprint,proof.fingerprint);
 const ctx=context(level),witnesses=[];
 const budget=300000;
 for(const d of branch.decisions)for(const o of d.operations)if(o.status==='unknown'){
   for(const v of o.variants)if(v.status==='unknown'){
     const start=performance.now();
     const prefix=[...proof.path.slice(0,d.step),v.column];
     const s=transition(ctx,proof.frames[d.step].state,v.column);
     const answer=ctx.rules.solveLevel(s.state,{budget,capacity:5,total:ctx.total});
     const path=answer.verified?prefix.concat(answer.path):null;
     if(path){const {frames}=replayPath(level,path);assert.equal(frames.at(-1).status,'win');}
     const verdict=answer.verified?'solvable':answer.status==='unsolved'?'exhausted-unsolvable':'unknown';
     witnesses.push({prefix,verdict,path,visits:answer.visits,elapsedMs:performance.now()-start});
     console.log(id,d.step,v.column,verdict,answer.visits);
   }
 }
 if(witnesses.length)save('analysis/'+kind+'/'+id+'-followup',{id,fingerprint:branch.fingerprint,budget,witnesses});
}
