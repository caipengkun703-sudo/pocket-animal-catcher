// Local pilot comparison. No writing of candidate queues, no alteration of either score.
import {readFileSync,writeFileSync} from 'node:fs'
import {context,simulateTrial,STRATEGIES,replayPath,pressureMetrics} from '../../../packages/analysis/index.mjs'
import {staticMemo,policies} from '../../v1220/analysis/cache.mjs'
import {pathMetrics,policyBoard} from '../../../scripts/v0300/stage2-levels-common.mjs'
import {scoreV2} from '../../../packages/difficulty-v2/score.mjs'
import {screen} from '../../v1300/analysis/screen.mjs'
const policy=await policies()
function simulatePolicies(level,seed,runs){
 const tree=staticMemo(level);
 return STRATEGIES.map((strategy,k)=>{
   let wins=0;
   for(let i=1;i<=runs;i++){
     const trial=simulateTrial(tree.ctx,strategy,(seed+Math.imul(i,2654435761)+Math.imul(k+1,2246822519))>>>0,undefined,tree);
     wins+=+(trial.status==='win');
   }
   return {strategy,wins,runs,winRate:wins/runs};
 });
}

const read=f=>JSON.parse(readFileSync(new URL('../../v1300/'+f+'.json',import.meta.url)))
const scaled=x=>Math.round(10000*x)/100
const id=process.argv[2],count=Number(process.argv[3]||70),startIndex=Number(process.argv[4]||0)
const level=read('data/'+id),v=read('data/'+id+'.stats'),p=read('data/'+id+'.proof'),z=read('paths/results/'+id)
const seed=0x27150000+Number(id.slice(1))*3003
const pick=b=>p.frames.find(f=>f.selected.some(m=>m.id===b.id)).step
const anchor=process.env.PREFIX?.split(',').map(Number)
if(anchor){const [col,A,B]=anchor,lane=level.queue[col-1];for(const k of [A,B])if(lane[k-1].bond||lane[k-1].pendingBond)throw Error(id)
 ;[lane[A-1],lane[B-1]]=[lane[B-1],lane[A-1]]}
const all=[]
const target={N16:[32,36,41],N17:[6,9,12,16],N30:[21,25,30,39],N34:[1,3,5,7],N35:[42,48,55,59],N04:[29,31,36],N07:[31,36,40]}[id]
for(const [c,lane] of level.queue.entries())for(let i=0;i<lane.length;i++)for(let j=i+1;j<lane.length;j++){
 const a=lane[i],b=lane[j];if(a.bond||b.bond||a.pendingBond||b.pendingBond||a.c===b.c)continue
 const at=pick(a),later=pick(b)
 const cost= Math.min(...target.map(t=>Math.abs(at-t)))+.95*(j-i)+.08*(later-at)
 if(!anchor||c+1!==anchor[0]||![i+1,j+1].some(r=>anchor.slice(1).includes(r)))all.push({c,i,j,at,later,cost})
}
all.sort((a,b)=>a.cost-b.cost)
let tested=0;const result=[]
const path=(level,budget=1800)=>{const ctx=context(level),s=ctx.rules.solveLevel(ctx.initial,{total:ctx.total,budget,capacity:5});return s.verified?s.path:null}
const save=()=>writeFileSync(new URL(id+'-'+(anchor?anchor.join('_')+'-':'')+startIndex+'.json',import.meta.url),JSON.stringify({id,seed,tested,startIndex,total:all.length,result},null,1)+'\n')
for(const u of all.slice(startIndex,startIndex+count)){
 tested++
 const {c,i,j}=u,m=structuredClone(level),q=m.queue[c]
 ;[q[i],q[j]]=[q[j],q[i]]
 if(m.queue.some(l=>l.some((b,i)=>i>=4&&l.slice(i-4,i+1).every(r=>r.c===b.c))))continue
 const sim=policyBoard(m),proof=path(sim)
 if(!proof)continue
 const {frames}=replayPath(sim,proof),pr=pressureMetrics(frames)
 if(pr.doubleSlotChoices!==v.pairs||pr.longestHighPressureRun>Math.max(4,v.metrics.highRun+1))continue
 const a=screen(sim,proof,frames),metric=pathMetrics(a,frames)
 if(a.openings.ratio<1||metric.unknown>1||metric.longestUnique>Math.max(4,v.metrics.longestUnique)||metric.uniqueRatio>v.uniqueRatio+.055)continue
 const alt=a.branches.solvableOperations-metric.steps,options=a.decisions.reduce((n,t)=>n+t.operations.length-1,0)
 if(alt/options*100<z.summary.recoverPct-6)continue
 const pilot=(n,s)=>{
  const simstat=simulatePolicies(sim,s,n)
  policy.bind(staticMemo(sim))
  const evidence=policy.measureEvidence(m,proof,a,simstat,{seed:s,runs:n,depth:3,trialBoard:sim})
  const V=scoreV2(evidence)
  const probs=[...simstat.map(g=>g.winRate),evidence.lookahead.winRate].map(scaled)
  return {V:+V.unrounded.toFixed(2),probs,n}
 }
 const small=pilot(40,seed)
 const info={...u,uniq:metric.longestUnique,nu:metric.uniqueCount,high:metric.highRun,alt,options,ratio:scaled(alt/options),...small}
 if((v.V2>40?small.V>=37.2:small.V>28&&small.V<=43.5)&&(small.probs[3]>0||small.probs[1]>3||small.probs[2]>3||id==='N30'&&metric.longestUnique<6)){
  const refined=pilot(160,seed+77773)
  Object.assign(info,refined)
 }
 result.push(info)
 if(result.length%5===0)save()
}
save()
console.log(id,tested,result.length,result.filter(r=>r.n>40).length)
