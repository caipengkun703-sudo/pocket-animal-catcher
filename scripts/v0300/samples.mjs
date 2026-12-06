import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {rulesForLevel,DIAGONAL_BOND_POLICY} from '../../packages/visible-bonds/index.mjs';
import {createProof,verifyProof} from '../../packages/operations/model.mjs';
import {context} from '../../packages/analysis/index.mjs';
import {validateLevel} from '../../packages/visible-bonds/protocol.mjs';
import {readDiagonalEntries} from '../diagonal-bonds/release-entries.mjs';
const root=new URL('../../',import.meta.url);
const json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
const folder='campaign/v0300/stage1/';
const samples=(await json(folder+'roster.json')).samples;
await mkdir(new URL(folder+'levels/',root),{recursive:true});
const report=[];
for(const s of samples){
  const {animalId,name,width,height,palette}=s;
  const {cells,displayNumber:order}=await json('assets/zoo-stage1/'+animalId+'/metadata.json');
  const level={schemaVersion:'1.0.0',id:'zoo-'+animalId.slice(-3),name,order,emoji:'◆',palette,board:{width,height,cells},queue:[[],[],[],[]],
    rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:order-1,bondMilestones:[],bondPolicy:DIAGONAL_BOND_POLICY},
    generation:{algorithm:'legacy-v0229',seed:30000+order,difficulty:2}};
  const rules=rulesForLevel(level),work=cells.slice(),path=[];
  // Group each ball from an actually exposed run; deal the demonstrated path across four columns.
  while(work.some(v=>v>=0)){
    const options=palette.map((_,c)=>({c,count:rules.consume(work.slice(),c,12)})).sort((a,b)=>b.count-a.count);
    const {c,count}=options[0];assert(count>0);const col=path.length%4;
    level.queue[col].push({id:path.length+1,c,n:rules.consume(work,c,count)});path.push(col);
  }
  const balls=path.map((col,i)=>level.queue[col][Math.floor(i/4)]);
  const arrange=sequence=>{level.queue=[[],[],[],[]];sequence.forEach((col,i)=>level.queue[col].push(balls[i]));};
  const simulate=(seed,runs)=>{
    const ctx=context(level),rng=rules.rng(seed);let wins=0;
    for(let i=0;i<runs;i++){
      let st=ctx.initial;
      while(ctx.rules.outcome(st)==='play'){
        const moves=[0,1,2,3].filter(c=>ctx.rules.topPairColumns(st,c));
        st=ctx.rules.advanceRuntime(st,moves[Math.floor(rng()*moves.length)]);
      }
      if(ctx.rules.outcome(st)==='win')wins++;
    }
    return wins;
  };
  // Prefer forgiving schedules while keeping all twelve visible positions in use.
  // The longer lane paces new colours; short support lanes offer recoverable choices.
  let chosen=path.slice(),best=-1;const rng=rules.rng(9021+order);
  for(let trial=0;trial<64;trial++){
    const seq=balls.map((_,i)=>i<12?i%4:rng()<.70?0:Math.floor(rng()*4));
    if(trial%4===0){const main=trial%3;for(let i=12;i<seq.length;i++)seq[i]=main;}
    arrange(seq);const score=simulate(43210+order,30);
    if(score>best){best=score;chosen=seq;}
    if(score===30)break;
  }
  arrange(chosen);path.splice(0,path.length,...chosen);
  const proof=await createProof(level,path),entry={level,levelId:level.id,version:1,sortOrder:order,animalId,proof};
  const ctx=context(level),solution=ctx.rules.solveLevel(ctx.initial,{budget:9000});
  assert(solution.verified);assert(await verifyProof(entry));
  let random=rules.rng(level.generation.seed),wins=0;
  for(let n=0;n<200;n++){
    let st=ctx.initial;
    while(ctx.rules.outcome(st)==='play'){
      const legal=[0,1,2,3].filter(c=>ctx.rules.topPairColumns(st,c));st=ctx.rules.advanceRuntime(st,legal[Math.floor(random()*legal.length)]);
    }
    if(ctx.rules.outcome(st)==='win')wins++;
  }
  await writeFile(new URL(folder+'levels/'+animalId+'.json',root),JSON.stringify(entry)+'\n');
  report.push({id:level.id,animalId,width,height,pixels:cells.filter(c=>c>=0).length,balls:path.length,verified:true,solverVisits:solution.visits,randomWins:wins,randomRuns:200,seed:level.generation.seed,fingerprint:proof.fingerprint});
}
const legacy=[];
for(const entry of await readDiagonalEntries()){
  assert(validateLevel(entry.level).valid&&await verifyProof(entry));
  legacy.push({levelId:entry.levelId,animalId:entry.animalId,fingerprint:entry.proof.fingerprint,verified:true});
}
await writeFile(new URL('docs/v0300-stage1/replay.json',root),JSON.stringify({samples:report,baseline:legacy},null,2));
console.table(report.map(({fingerprint,...row})=>row));console.log('Verified original proofs: '+legacy.length);
