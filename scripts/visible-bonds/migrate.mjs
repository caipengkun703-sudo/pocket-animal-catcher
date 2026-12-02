import assert from 'node:assert/strict';
import {existsSync,rmSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {context,replayPath,canonical} from '../../packages/analysis/index.mjs';
import {createProof,verifyProof} from '../../packages/operations/model.mjs';
import {VISIBLE_BOND_POLICY,validatePresetDistances} from '../../packages/visible-bonds/index.mjs';
import {write,read} from '../v0251/common.mjs';
import {readAcceptedEntries,entryDir,stem} from './content.mjs';
import {candidateQueue,inspectPairs,relocateEndpoints} from './rearrange.mjs';

const {values}=parseArgs({options:{start:{type:'string',default:'4'},end:{type:'string',default:'100'},stride:{type:'string',default:'1'},attempts:{type:'string',default:'240'},force:{type:'boolean'}}});
const entries=await readAcceptedEntries();
const auditDir='reports/v0262.1/visibility/migration/';
// Alternatives were screened by alternatives.mjs with a separate deterministic seed.
// Leave approved 1–3 and already legal preset layouts untouched.
const selectedSeeds=new Map([[7,8],[9,25],[15,21],[32,19],[42,1],[45,5],[74,35]]);
for(let n=+values.start;n<=+values.end;n+=+values.stride){
  const original=entries[n-1],old=original.level,key=stem(n);
  const file=entryDir+key+'.json',audit=auditDir+key+'.json';
  if(existsSync(audit)&&!values.force&&n>=4&&existsSync(file)){
    const cached=read(file);
    assert.equal(cached.previousFingerprint,original.proof.fingerprint);
    await verifyProof(cached);continue;
  }
  await verifyProof(original);
  const before=inspectPairs(old.queue),oldFrames=replayPath(old,original.proof.path).frames;
  if(n<=3){assert.equal(before.length,0);assert.equal(old.rules.bondMilestones.length,0);continue;}
  const seen=new Set();let attempts=0,solved;
  // Exhaust the most economical placements first; a timeout is inconclusive.
  const visited=[];
  for(let round=0;round<3&&!solved;round++){
    const refined=selectedSeeds.get(n);
    const budget=refined!==undefined?4000:[500,4000,25000][round],unique=new Set();
    for(let seed=0;seed<+values.attempts&&!solved;seed++){
      if(refined!==undefined && seed!==refined)continue;
      const within=refined!==undefined?seed%2===0:round===0;
      const queue=within?candidateQueue(old.queue,seed+n*1000):relocateEndpoints(old.queue,seed+n*1000);
      if(!queue)continue;
      const signature=canonical(queue.map(col=>col.map(b=>b.id)));
      if(unique.has(signature))continue;unique.add(signature);seen.add(signature);
      const level={...old,queue,rules:{...old.rules,bondPolicy:VISIBLE_BOND_POLICY}};
      assert.deepEqual(validatePresetDistances(queue),[]);
      const ctx=context(level);
      // Detect accidental use of a historical, eager-binding constructor.
      if(inspectPairs(queue).some(p=>!p.visible))assert.ok(ctx.initial.q.flat().some(b=>b.pendingBond!=null),'visible policy missing from analysis context');
      let result=ctx.rules.validateSolution(ctx.initial,original.proof.path,{total:ctx.total,capacity:5});
      let method='revalidated previous column path',path=original.proof.path;
      if(!result.valid||refined!==undefined){
        method='shared solver';result=ctx.rules.solveLevel(ctx.initial,{budget,total:ctx.total,capacity:5});
        path=result.path;attempts++;
        visited.push({seed,budget,status:result.status,visits:result.visits,probeVisits:result.probeVisits});
        if(result.status!=='solved')continue;
      }
      const proof=await createProof(level,path);
      const entry={...original,level,proof,version:original.version+1,previousFingerprint:original.proof.fingerprint,analysisSummary:null};
      await verifyProof(entry);
      const frames=replayPath(level,path).frames;
      assert.equal(frames.at(-1).status,'win');
      const sortedBalls=q=>q.flat().sort((a,b)=>a.id-b.id);
      assert.deepEqual(sortedBalls(old.queue),sortedBalls(level.queue));
      const changed=old.queue.flatMap((col,column)=>col.flatMap((ball,from)=>{
        const newColumn=queue.findIndex(q=>q.some(b=>b.id===ball.id)),to=queue[newColumn].findIndex(b=>b.id===ball.id);
        return from===to&&column===newColumn?[]:[{id:ball.id,column,from,newColumn,to}];
      }));
      const after=inspectPairs(queue);
      solved={entry,audit:{order:n,levelId:entry.levelId,name:entry.name,animalId:entry.animalId,originalVersion:original.version,
        newVersion:entry.version,previousFingerprint:original.proof.fingerprint,newFingerprint:proof.fingerprint,
        before,after,changed,previousSteps:oldFrames.length-1,newSteps:path.length,method,seed,
        solveCalls:attempts,distinctCandidates:seen.size,visited,proofVerified:true,
        sameColumnMembership:changed.every(move=>move.column===move.newColumn),unchangedAnimalBoardPaletteRulesAndBalls:true}};
    }
  }
  if(!solved){
    write(auditDir+key+'-unresolved.json',{order:n,previousFingerprint:original.proof.fingerprint,visited});
    console.error('unresolved',n,'candidates',seen.size);process.exitCode=1;continue;
  }
  write(file,solved.entry);write(audit,solved.audit);
  rmSync(auditDir+key+'-unresolved.json',{force:true});
  console.log('verified',n,solved.audit.method,attempts,'steps',solved.entry.proof.path.length);
}
