import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {context,seededRandom,replayPath,analyzeDecision,createBudget} from '../../packages/analysis/index.mjs';
import {DIAGONAL_BOND_POLICY,validateDiagonalPresets} from '../../packages/visible-bonds/policy.mjs';
import {validateLevel} from '../../packages/visible-bonds/protocol.mjs';
import {analyze} from '../expert/measure.mjs';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {createProof} from '../../packages/operations/model.mjs';
import {readDiagonalEntries} from '../diagonal-bonds/release-entries.mjs';
import {read,write,stem,digest,invariant,simulatePolicies,SEEDS,derived,targets} from './common.mjs';
import {planner,deal,mutate} from './design.mjs';

const n=Number(process.argv[2]),entry=(await readDiagonalEntries())[n-1];if(!entry||!Number.isInteger(n))throw Error('Expected level 1–100');
const opts=parseArgs({args:process.argv.slice(3),options:Object.fromEntries(['attempts','budget','seed','score','rate','out','cancel-file','shortlist','screen-runs','carry'].map(k=>[k,{type:'string'}]))}).values;
function integer(key,fallback,low,max){const v=Number(opts[key]??fallback);if(!Number.isInteger(v)||v<low||v>max)throw Error('Invalid '+key);return v;}
function pair(key,defaults,max){if(!opts[key])return defaults;const v=opts[key].split(':').map(Number);if(v.length!==2||!v.every(Number.isFinite)||v[0]<0||v[1]<v[0]||v[1]>max)throw Error('Invalid '+key);return v;}
const target=targets(n);target.score=pair('score',target.score,100);target.rate=pair('rate',target.rate,1);
const max=integer('attempts',100,1,100000),budget=integer('budget',1200,1,1000000),seed=integer('seed',SEEDS.search,0,0xffffffff);
const shortlist=integer('shortlist',4,1,30),runs=integer('screen-runs',48,1,2000);
const dir=opts.out??'campaign/v0251/search',out=join(dir,stem(n)),rng=seededRandom(derived(seed,n));
const sampleSeed=derived(seed,n),sequence=planner(entry),pool=[],seen=new Set(),trace=[];
const span=(x,[a,b])=>Math.max(0,a-x,x-b);
const reward=n%5===0&&n!==100;
const idealRate=target.rate[0]+(target.rate[1]-target.rate[0])*((n===1||reward) ? .78 : .46);
const idealScore=target.score[0]+(target.score[1]-target.score[0])*((n===1||reward) ? .25 : .62);
function save(){write(out+'/progress.json',{n,seed,budget,target,max,runs,shortlist,attempted:trace.length,trace});}
function checkCancel(){if(opts['cancel-file']&&existsSync(opts['cancel-file'])){save();throw Error('Cancelled before next candidate');}}
const carry=opts.carry?read(opts.carry.replace('{n}',stem(n))):undefined;
for(let i=0;i<max;i++){
  checkCancel();
  const fromParent=pool.length&&i%3!==0;
  const parent=fromParent?pool[Math.floor(rng()*Math.min(9,pool.length))].level:entry.level;
  let queue;
  if(i===0&&carry)queue=carry.level.queue;
  else if(fromParent){queue=parent.queue;for(let m=0,count=1+Math.floor(rng()*4);m<count;m++)queue=mutate(queue,rng);}
  else {
    const groups=sequence(rng,i%6!==3);
    queue=deal(groups,rng,i===0?0:Math.pow(rng(),1.4)*30);
    if(!queue){trace.push({attempt:i+1,status:'invalid',errors:['没有可容纳斜向绑定的位置']});continue;}
    if(i%9===6){
      const start=Math.floor(rng()*groups.length*.65),end=Math.min(groups.length,start+4+Math.floor(rng()*groups.length*.45));
      const ids=new Set(groups.slice(start,end).flat().map(b=>b.id)),prefix=new Set(groups.slice(0,start).flat().map(b=>b.id));
      queue=queue.map((lane,c)=>[...lane.filter(b=>prefix.has(b.id)),...entry.level.queue[c].filter(b=>ids.has(b.id)),...lane.filter(b=>!prefix.has(b.id)&&!ids.has(b.id))]);
    }
  }
  const level={...entry.level,rules:{...entry.level.rules,bondPolicy:DIAGONAL_BOND_POLICY},queue},fp=digest(level);
  const row={attempt:i+1,fingerprint:fp};trace.push(row);
  if(seen.has(fp)||fp===entry.proof.fingerprint){row.status='duplicate';continue;}seen.add(fp);
  const distances=validateDiagonalPresets(queue);if(distances.length){row.status='invalid';row.errors=distances;continue;}
  invariant({...entry.level,rules:{...entry.level.rules,bondPolicy:DIAGONAL_BOND_POLICY}},level);const validation=validateLevel(level);
  if(!validation.valid){row.status='invalid';row.errors=validation.errors;continue;}
  const ctx=context(level),sol=ctx.rules.solveLevel(ctx.initial,{budget,capacity:5,total:ctx.total});
  row.status=sol.verified?'solved':sol.status==='budget'?'unknown':'unsolvable';row.visits=sol.visits;
  if(!sol.verified)continue;
  const proof=await createProof(level,sol.path),frames=replayPath(level,sol.path).frames;
  const high=frames.filter(f=>f.pressure.after>=4).length;
  const [simulation]=simulatePolicies(level,sampleSeed,runs,['release-slots']);
  const rate=simulation.winRate;
  // A small sample of real branch classifications guides the shortlist. Only the full V2 analysis rates a candidate.
  let wrong=0,unique=0,examined=0;
  if(span(rate,target.rate)<.28){
    for(let k=0;k<9;k++){
      const step=Math.floor((k+.35)*(frames.length-1)/9);
      const d=analyzeDecision(ctx,frames[step].state,step,{branchBudget:120},createBudget(2000));
      if(d.legalCount<2)continue;
      wrong+=(d.counts.failure+d.counts.unsolvable)/(d.legalCount-1);unique+=Number(d.uniqueCorrect);examined++;
    }
  }
  const proxy=5+40*wrong/Math.max(1,examined)+11*unique/Math.max(1,examined)+12*high/proof.path.length+7*(1-rate);
  const priority=span(rate,target.rate)*7+.30*Math.abs(rate-idealRate)+.055*Math.abs(proxy-idealScore);
  Object.assign(row,{rate,high,priority,proxy});
  pool.push({level,proof,priority,attempt:i+1});pool.sort((a,b)=>a.priority-b.priority||a.attempt-b.attempt);pool.length=Math.min(pool.length,Math.max(12,shortlist));
  if(i%10===0){save();console.log('search',n,i+1,'/',max,'release-slots',pool[0].priority.toFixed(3));}
}
save();if(!pool.length)throw Error('No changed, verified candidate within budget');
let best=null;
for(const candidate of pool.slice(0,shortlist)){
  checkCancel();
  const {level,proof,attempt}=candidate;
  const analysis=await analyze({level,path:proof.path},sampleSeed);
  const policies=simulatePolicies(level,sampleSeed,150);
  const evidence=measureEvidence(level,proof,analysis,policies,{seed:sampleSeed,runs:120,depth:3});
  const score=scoreV2(evidence),rate=policies.find(s=>s.strategy==='release-slots').winRate;
  const decisions=analysis.decisions.slice(0,4),earlyWrong=decisions.flatMap(d=>d.operations).filter(o=>['unsolvable','failure'].includes(o.status)).length;
  const loss=100*span(rate,target.rate)+2*span(score.value??100,target.score)+Math.abs(rate-idealRate)*10+Math.abs((score.value??100)-idealScore)*.2+(n<=3?.22:.06)*earlyWrong;
  const record={n,baseFingerprint:entry.proof.fingerprint,level,proof,analysis,screen:{attempt,loss,score,rate,earlyWrong},target,seed};
  write(out+'/candidate-'+attempt+'.json',record);
  if(!best||loss<best.screen.loss){best=record;write(out+'/selected.json',record);}
  console.log('rank',n,attempt,'score',score.value,'rate',rate,'loss',loss.toFixed(2));
}
assert.ok(best);
