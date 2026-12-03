import {context,seededRandom} from '../../packages/analysis/index.mjs';
import {simulateLookahead} from '../../packages/difficulty-v2/metrics.mjs';
import {createProof} from '../../packages/operations/model.mjs';
import {read,write,simulatePolicies} from '../v0251/common.mjs';
import {measure} from '../visible-bonds/difficulty-measure.mjs';
import {readVisibleEntries,stem,entryDir} from './release-entries.mjs';
import {alternatePlacements,proposals} from './rearrange.mjs';

const old=await readVisibleEntries(),seedBase=0x26d1a60;
const band=(n)=>n<=10?0:0.03;
function loss(base,current,n){
  const drops=base.policyResults.map((x,i)=>Math.max(0,x.winRate-current.policyResults[i].winRate-band(n)));
  return Math.max(0,current.v2.value-base.v2.value)*.09 + Math.max(...drops)*3 + drops.reduce((a,b)=>a+b,0);
}
const focus=process.argv.includes('--lookahead');
const wide=focus||process.argv.includes('--wide');
for(const arg of process.argv.slice(2).filter(arg=>!arg.startsWith('--'))){
  const n=Number(arg),key=stem(n),parent=old[n-1];
  const target=entryDir+key+'.json',current=read(target),seed=(seedBase+n*673)>>>0;
  const base=await measure(parent,seed,45),incumbent=await measure(current,seed,45);
  const local=proposals(parent.level.queue),candidates=[...local,...alternatePlacements(parent.level.queue,local)];
  const detail=[],short=[],currentQueue=JSON.stringify(current.level.queue);
  // Prefer inexpensive repairs; include a few wider placements if all close placements fail.
  const indices=[...new Set([...Array.from({length:Math.min(16,local.length)},(_,i)=>i),
    ...Array.from({length:n<=10?28:12},(_,i)=>local.length+i*3)])];
  if(wide){
    const random=seededRandom(seed),choices=Array.from({length:candidates.length},(_,i)=>i);
    for(let i=choices.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[choices[i],choices[j]]=[choices[j],choices[i]];}
    indices.splice(0,indices.length,...choices.slice(focus?100:0,focus?290:100));
  }
  for(const idx of indices){
    const p=candidates[idx];if(!p||JSON.stringify(p.queue)===currentQueue)continue;
    const level={...current.level,queue:p.queue},ctx=context(level),opts={total:ctx.total,capacity:5,budget:3000};
    let path=parent.proof.path;
    if(!ctx.rules.validateSolution(ctx.initial,path,opts).valid){
      const sol=ctx.rules.solveLevel(ctx.initial,opts);if(!sol.verified)continue;path=sol.path;
    }
    const proof=await createProof(level,path),s=simulatePolicies(level,seed,30);
    if(focus)s.push(simulateLookahead(level,{seed,runs:18,depth:3}));
    const cost=s.reduce((v,r,i)=>v+Math.max(0,base.policyResults[i].winRate-r.winRate),0);
    short.push({idx,level,proof,cost,p});
  }
  short.sort((a,b)=>a.cost-b.cost||a.p.cross-b.p.cross||a.p.changed-b.p.changed);
  const finalists=[...new Set([...short.slice(0,n<=10?12:6),...short.filter(x=>x.idx<local.length).slice(0,3)])];
  let bestScore=loss(base,incumbent,n),chosen;
  if(wide)finalists.push(...short.slice(0,24).filter(p=>!finalists.includes(p)));
  for(const candidate of finalists){
    const {idx,level,proof,p}=candidate,report=await measure({level,proof},seed,45);
    const rank=loss(base,report,n);
    detail.push({idx,changed:p.changed,rank,v2:report.v2.value,rates:report.policyResults.map(x=>x.winRate),fingerprint:proof.fingerprint});
    if(rank<bestScore-1e-7){chosen=candidate;bestScore=rank;}
  }
  if(chosen){
    write(target,{...current,level:chosen.level,proof:chosen.proof,analysisSummary:null});
    const mfile='reports/v0262.1/diagonal/migration/'+key+'.json',m=read(mfile);
    write(mfile,{...m,initialFingerprint:m.initialFingerprint??m.fingerprint,fingerprint:chosen.proof.fingerprint,
      initialMethod:m.initialMethod??m.method,method:JSON.stringify(chosen.proof.path)===JSON.stringify(parent.proof.path)?'previous proof verified':'shared solver',refinementIndex:chosen.idx,moves:chosen.p.moves,changedPositions:chosen.p.changed});
  }
  write('reports/v0262.1/diagonal/'+(focus?'lookahead/':wide?'wide/':'refinement/')+key+'.json',{order:n,seed,baselineFingerprint:parent.proof.fingerprint,
    starting:current.proof.fingerprint,selected:chosen?.proof.fingerprint??current.proof.fingerprint,rankBefore:loss(base,incumbent,n),rankAfter:bestScore,
    baseline:{score:base.v2.value,rates:base.policyResults.map(x=>x.winRate)},startingStats:{score:incumbent.v2.value,rates:incumbent.policyResults.map(x=>x.winRate)},
    candidatesEvaluated:short.length,finalists:detail,selectionRuns:45,screenRuns:30,screenLookaheadRuns:focus?18:0});
  console.log(n,short.length,finalists.length,chosen?.idx??'retained');
}
