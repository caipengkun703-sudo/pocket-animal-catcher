import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {context,fingerprint,legalOperations,replayPath,seededRandom,transition} from '../../packages/analysis/index.mjs';
import {validateLevel} from '../../packages/level-format/index.js';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {analyze,simulate,misses} from '../expert/measure.mjs';
import {exists,read,write} from '../expert/art.mjs';
import {dest,original,oldReport,review} from './review.mjs';
import {evaluate} from './evaluate.mjs';
import {improvements,trialDir} from './optimize.mjs';
const work=trialDir+'finale-direct/', bestPath=trialDir+'best/100.json';
const archive=dest+'finale-search/';
const seed=11302026;
const signature=l=>createHash('sha256').update(JSON.stringify([l.queue.map(q=>q.map(b=>b.id)),l.rules.bondMilestones])).digest('hex');
function mutations(l,shuffleSeed,wave){
  const opts=[];
  for(let from=0;from<4;from++)for(let i=0;i<l.queue[from].length;i++)for(let to=0;to<4;to++){
    for(let j=0;j<=l.queue[to].length-Number(from===to);j++){
      if(from===to&&Math.abs(i-j)>11||from===to&&i===j)continue;
      if(from!==to&&l.queue[from].length<=2)continue;
      opts.push({from,i,to,j});
    }
  }
  const rand=seededRandom(shuffleSeed);
  if(wave>=4){
    // Exchanging two positions changes both future column heads, while keeping
    // every column length (and the animal, balls, capacities and bonds) intact.
    for(let from=0;from<4;from++)for(let i=0;i<l.queue[from].length;i++){
      const left=l.queue[from][i];
      for(let to=from;to<4;to++)for(let j=from===to?i+1:0;j<l.queue[to].length;j++){
        const right=l.queue[to][j];
        if(left.c===right.c&&left.n===right.n&&!left.bond&&!right.bond)continue;
        opts.push({swap:true,from,i,to,j});
      }
    }
  }
  for(let i=opts.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[opts[i],opts[j]]=[opts[j],opts[i]];}
  const starts=[];
  for(let t=22;t<=90;t+=2)if(t/100!==l.rules.bondMilestones[0])starts.push({milestone:t/100});
  return [...starts,...opts];
}
function apply(l,m){
  if(m.milestone)return {...l,rules:{...l.rules,bondMilestones:[m.milestone]}};
  const queue=l.queue.map(c=>c.slice());
  if(m.swap){
    const left=queue[m.from][m.i];
    queue[m.from][m.i]=queue[m.to][m.j];
    queue[m.to][m.j]=left;
    return {...l,queue};
  }
  const [ball]=queue[m.from].splice(m.i,1);
  queue[m.to].splice(m.j,0,ball);return {...l,queue};
}
function scan(level,expectedSteps){
  if(!validateLevel(level).valid)return {reject:'binding-placement'};
  const ctx=context(level),s=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget:700});
  if(!s.verified)return {reject:s.status};
  if(s.path.length>expectedSteps||s.bondEvents.length!==1)return {reject:'length-or-binding'};
  const replay=replayPath(level,s.path),decisions=[];
  // Certify wrong moves here only when every initiating variant loses immediately
  // or on every legal reply. All other alternatives stay unknown until the full solver.
  for(const f of replay.frames.slice(0,-1)){
    const operations=legalOperations(ctx.rules,f.state).map(op=>{
      if(op.initiators.includes(s.path[f.step]))return {key:op.key,status:'solvable'};
      let allImmediate=true;
      for(const col of op.initiators){
        const next=transition(ctx,f.state,col);
        if(next.status==='lose')continue;
        allImmediate=false;
        if(next.status==='win')return {key:op.key,status:'solvable'};
        for(const child of legalOperations(ctx.rules,next.state))for(const col2 of child.initiators){
          const after=transition(ctx,next.state,col2);
          if(after.status!=='lose')return {key:op.key,status:after.status==='win'?'solvable':'unknown'};
        }
      }
      return {key:op.key,status:allImmediate?'failure':'unsolvable'};
    });
    decisions.push({step:f.step,operations});
  }
  const e=measureEvidence(level,s.path,{decisions},[],{seed,runs:1,depth:2});
  const p=e.pressure,q=e.queue,c=e.color,d=e.decisions,irr=e.irreversibility;
  if(p.highSteps/p.steps<.3)return {reject:'pressure'};
  const structure=14*(.6*p.highSteps/p.steps+.4*p.adjacentHighPairs/Math.max(1,p.steps-1))+
    8*(.75*Math.min(1,q.depthSum/(3*q.steps))+.25*q.blockedSteps/q.steps)+
    8*(.65*Math.min(1,c.depthSum/(2*c.selections))+.35*c.layered/c.selections);
  const traps=d.wrongExposure[0]+d.uniqueCorrect/Math.max(1,d.choiceNodes);
  return {path:s.path,rank:structure+5*traps+irr.delayed/Math.max(1,irr.wrong),structure,traps};
}
async function shard({parent,mutations:items,wave,shard}){
  const history=oldReport(100),baseline=read(dest+'baseline-v2/100.json'),log=[],ordered=[];
  const start=parent.level,source=original(100),expected=history.proof.path.length;
  const seen=new Set([signature(start)]);
  for(const mutation of items){
    const level=apply(start,mutation),sig=signature(level);
    if(seen.has(sig)){log.push({mutation,signature:sig,reject:'duplicate'});continue;}
    seen.add(sig);
    const probe=scan(level,expected);
    const row={mutation,signature:sig,...probe};delete row.path;log.push(row);
    if(probe.path)ordered.push({level,path:probe.path,row});
  }
  ordered.sort((a,b)=>b.row.rank-a.row.rank||b.row.structure-a.row.structure||a.row.signature.localeCompare(b.row.signature));
  const shortlist=ordered.slice(0,12),tested=[];
  for(const c of shortlist){
    const analysis=await analyze(c,history.analysis.config.seed);
    const simulations=simulate(c.level,(history.simulationSeed+1927)>>>0,48);
    const metric=evaluate(c.level,{analysis,simulations,proof:{path:c.path}},{seed:293711,runs:48,depth:3});
    c.row.short={value:metric.score.unrounded,coverage:metric.score.coverage,unique:analysis.branches.uniqueCorrectNodes};
    if(analysis.branches.uniqueCorrectNodes>=10&&metric.score.coverage>=.99)tested.push(c);
  }
  tested.sort((a,b)=>b.row.short.value-a.row.short.value||a.row.signature.localeCompare(b.row.signature));
  let best=null;
  for(const c of tested.slice(0,3)){
    const checked=await review(c.level,c.path,100),result=evaluate(c.level,checked);
    const gains=improvements(baseline,result),flags=misses(checked.analysis,checked.simulations).filter(x=>x!=='score-below-expert');
    assert.deepEqual(c.level.board,source.board);assert.deepEqual(c.level.palette,source.palette);
    assert.deepEqual(c.level.queue.flat().sort((a,b)=>a.id-b.id),source.queue.flat().sort((a,b)=>a.id-b.id));
    c.row.final={value:result.score.unrounded,range:result.score.range,coverage:result.score.coverage,gains,flags,
      simulations:checked.simulations,lookahead:result.evidence.lookahead.winRate};
    if(flags.length||gains.length<2||result.score.coverage<.99||checked.proof.path.length>expected||result.score.unrounded<=parent.result.score.unrounded)continue;
    if(!best||result.score.unrounded>best.result.score.unrounded)best={level:c.level,review:checked,result,
      round:200+wave,gains,signature:c.row.signature,fingerprint:await fingerprint(c.level)};
  }
  const file=work+'wave-'+wave+'-shard-'+shard;
  write(file+'.json',{seed,wave,shard,parent:parent.signature,log});
  if(best)write(file+'-best.json',best);
  return {wave,shard,tried:items.length,valid:ordered.length,best:best?.result.score.unrounded};
}
if(!isMainThread)parentPort.postMessage(await shard(workerData));
else{
  const args=Object.fromEntries(process.argv.slice(2).map(x=>x.replace(/^--/,'').split('=')));
  const jobs=Number(args.jobs??5),count=Number(args.count??320),waves=Number(args.waves??8);
  if(!exists(work+'parent.json')){
    const initial=read(exists(archive+'origin.json')?archive+'origin.json':bestPath);
    write(work+'parent.json',initial);
  }
  let parent=read(work+'parent.json');
  write(archive+'origin.json',parent);
  const audit=[];
  for(let wave=1;wave<=waves;wave++){
    const prefix=work+'wave-'+wave,opts=mutations(parent.level,(seed+Math.imul(wave,17737))>>>0,wave).slice(0,count);
    const complete=exists(prefix+'-summary.json');
    if(!complete){
      const stats=await Promise.all(Array.from({length:jobs},(_,shardIndex)=>new Promise((ok,no)=>{
        const w=new Worker(new URL(import.meta.url),{workerData:{parent,mutations:opts.filter((_,i)=>i%jobs===shardIndex),wave,shard:shardIndex}});
        w.once('message',r=>{console.log(JSON.stringify(r));ok(r);});w.once('error',no);w.on('exit',code=>{if(code)no(Error('shard exit '+code));});
      })));
      write(prefix+'-summary.json',{jobs,count,seed,parent:parent.signature,stats});
    }else{
      const saved=read(prefix+'-summary.json');assert.equal(saved.jobs,jobs);assert.equal(saved.count,count);assert.equal(saved.parent,parent.signature);
    }
    const winners=Array.from({length:jobs},(_,k)=>prefix+'-shard-'+k+'-best.json').filter(exists).map(read);
    winners.sort((a,b)=>b.result.score.unrounded-a.result.score.unrounded||a.signature.localeCompare(b.signature));
    const before=parent;
    if(winners.length&&winners[0].result.score.unrounded>parent.result.score.unrounded)parent=winners[0];
    if(!exists(bestPath)||parent.result.score.unrounded>read(bestPath).result.score.unrounded)write(bestPath,parent);
    const candidates=Array.from({length:jobs},(_,k)=>read(prefix+'-shard-'+k+'.json'));
    write(archive+'wave-'+wave+'.json',{wave,seed,jobs,count,startFingerprint:before.fingerprint,
      selectedFingerprint:parent.fingerprint,selectedSignature:parent.signature,records:candidates});
    const rows=candidates.flatMap(c=>c.log);
    audit.push({wave,tried:rows.length,quickProvedAndScreened:rows.filter(r=>r.rank!==undefined).length,
      secondStage:rows.filter(r=>r.short).length,fullReview:rows.filter(r=>r.final).length,
      selected:parent.fingerprint,raw:parent.result.score.unrounded,range:parent.result.score.range,
      pathLength:parent.review.proof.path.length,coverage:parent.result.score.coverage,improved:parent!==before});
    console.log('wave',wave,'best',parent.result.score.unrounded,'interval',parent.result.score.range,'fingerprint',parent.fingerprint);
    if(parent.result.score.range[0]>75.4&&parent.result.score.value>=77)break;
  }
  write(archive+'audit.json',{command:'node scripts/difficulty-v2/finale-search.mjs --jobs='+jobs+' --count='+count+' --waves='+waves,
    seed,quickSolveNodes:700,quickSelection:'real replay structure, plus alternatives proved lost within two moves',
    screeningRuns:48,finalRunsPerStrategy:1000,depth:3,rounds:audit,
    finalFingerprint:parent.fingerprint,changeAgainstBaseline:parent.gains});
}
