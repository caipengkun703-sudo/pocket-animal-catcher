// Replay missing activation telemetry only for the Stage2.1 frozen set. No policy generation.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {context,fingerprint} from '../../../packages/analysis/index.mjs'
const base=dirname(fileURLToPath(import.meta.url))
const read=f=>readFileSync(resolve(base,f))
const json=f=>JSON.parse(read(f+'.json'))
const sha=b=>createHash('sha256').update(b).digest('hex')
const write=(n,x)=>writeFileSync(resolve(base,n+'.json'),JSON.stringify(x,null,1)+'\n')
const src='../../v1220/'
const rows=json(src+'analysis/REPORT').records
const numbered=[9,13,14,16,17,18,21,25,26,29,37,38,40,48,51,58,60,64,69,72,83,85,91,93,98,100,105,107,111,114,116,124],hard=[34,40,43,52,56,77,83,84,88,98]
assert.deepEqual(rows.filter(x=>x.flags.length).map(x=>x.order),numbered)
const results=[],mismatches=[],original=[]
let count=0,missing=0
for(const side of ['old','new'])for(const x of rows){
 if(side==='old'&&x.frozen)continue
 const id=x.id,b='../../v1220/data/'+side+'/'+id
 const level=assertLevel(json(b)),stats=json(b+'.stats'),proof=json(b+'.proof'),fp=await fingerprint(level)
 assert.equal(fp,x[side].fingerprint);assert.equal(fp,proof.fingerprint);assert.equal(fp,stats.fingerprint)
 assert.equal(level.order,x.internalOrder);assert.equal(level.id,x.levelId)
 assert.equal(stats.animalId,x.animalId);assert.equal(stats.score,x[side].V1)
 assert.deepEqual(stats.groups.map(g=>g.seed),x[side].seeds)
 assert.equal((stats.groups[0].scoreV2+stats.groups[1].scoreV2)/2,x[side].V2)
 const loc=x.frozen?'../../v1210/analysis/new/'+stats.historicalSampleId:src+'analysis/'+side+'/'+id
 const decisions=json(loc+'-branches')
 assert.equal(decisions.fingerprint,fp)
 const details=[],prefix=proof.path.join(''),records=[[],[],[],[]]
 const ctx=context(level)
 if(side==='new')assert.equal(ctx.rules.milestones.length,0)
 // Preset pairs are either selected or still active in the terminal queue.
 function recover(trace){
  let s=ctx.initial,pairs=0,pressure=0
  if(!x[side].pairs)return 0
  for(const c of trace.path){
    const move=ctx.rules.topPairColumns(s,+c,5)
    assert(move)
    pairs+=Number(move.length===2)
    s=ctx.rules.advanceRuntime(s,+c,5)
    assert(s)
    pressure+=s.ss.length
  }
  assert.equal(pairs,trace.pairs);assert.equal(pressure,trace.pressure)
  return pairs+s.q.flat().filter(v=>v.bond!=null).length/2
 }
 for(const g of stats.groups){
   const f=loc+'-'+g.group,info=json(f),packed=read(f+'.json.gz')
   assert.equal(sha(packed),g.traceSha256);assert.equal(info.traceSha256,g.traceSha256)
   const log=JSON.parse(gunzipSync(packed))
   assert.equal(log.id,x.levelId);assert.equal(log.fingerprint,fp);assert.equal(info.fingerprint,fp)
   assert.equal(log.seed,g.seed);assert.equal(log.group,g.group);assert.equal(info.seed,g.seed)
   assert.equal(info.scoreV2.value,g.scoreV2);assert.equal(log.traces.length,4)
   for(const [p,ts] of log.traces.entries()){
     assert.equal(ts.length,1000)
     const a=info.policies[p]
     assert.equal(log.strategies[p],a.strategy);assert.deepEqual(a.totals,g.policies[p].totals)
     const totals=Object.fromEntries(Object.keys(a.totals).map(k=>[k,0]))
     for(const t of ts){
       assert.equal(t.path.length,t.steps);assert.equal(t.remaining===0,t.failure==='none')
       totals.runs++;if(t.remaining===0)totals.wins++;else totals[t.failure]++
       for(const k of ['steps','pairs','remaining','pressure','activations'])if(k in totals)totals[k]+=t[k]
       if(x.frozen){t.activations=recover(t);missing++}
       assert(Number.isInteger(t.activations)&&t.activations>=t.pairs)
       records[p].push(t)
       count++
     }
     assert.deepEqual(totals,a.totals)
   }
   details.push({source:f.slice(6)+'.json.gz',group:g.group,seed:g.seed,sha256:g.traceSha256,V2:g.scoreV2})
 }
 function sum(ts,k){return ts.reduce((s,t)=>s+t[k],0)}
 const round=n=>+n.toFixed(5)
 function measures(ts){
   const lost=ts.filter(t=>t.remaining>0).sort((a,b)=>a.steps-b.steps)
   const col=[0,1,2,3].map(k=>{const runs=ts.filter(t=>+t.path[0]===k);return [runs.length,runs.filter(t=>!t.remaining).length]})
   const when=new Map()
   for(const t of lost)when.set(t.steps,1+(when.get(t.steps)||0))
   const mode=[...when].sort((a,b)=>b[1]-a[1])[0]
   const dead={}
   for(const t of lost){
    let i=0;while(i<t.path.length&&prefix[i]===t.path[i])i++
    if(i===t.path.length)continue
    const choice=decisions.decisions[i]?.operations.flatMap(o=>o.variants).find(v=>v.column===Number(t.path[i]))
    if(choice?.status==='unsolvable'){
      const name=(i+1)+'-'+(+t.path[i]+1)
      dead[name]=(dead[name]||0)+1
    }
   }
   return {count:ts.length,wins:ts.length-lost.length,avgActivation:round(sum(ts,'activations')/ts.length),avgPair:round(sum(ts,'pairs')/ts.length),
     activationPct:round(100*ts.filter(t=>t.activations).length/ts.length),pairPct:round(100*ts.filter(t=>t.pairs).length/ts.length),
     failFull:lost.filter(t=>t.failure==='full').length,failNeedTwo:lost.filter(t=>t.failure==='pairNeedsTwoSlots').length,lossP50:lost.length?lost[Math.floor((lost.length-1)/2)].steps:null,
     mostFrequentLossStep:mode?.[0]??null,lossAtMode:mode?.[1]||0,firstTenLoss:lost.filter(t=>t.steps<=10).length,
     firstColumnRunsWins:col,deadOnFirstDivergence:Object.entries(dead).sort((a,b)=>b[1]-a[1]).slice(0,4)}
 }
 const all=measures(records.flat()),policies=records.map(measures)
 for(const [k,a] of policies.entries()){
  const p=stats.policies[k], t=p.totals
  for(const z of Object.keys(t))assert.equal(t[z],stats.groups[0].policies[k].totals[z]+stats.groups[1].policies[k].totals[z])
  const checked={winRate:t.wins/t.runs,averageSteps:t.steps/t.runs,averageRemaining:t.remaining/t.runs,averagePressure:t.pressure/(5*t.steps),averagePairs:t.pairs/t.runs}
  if(!x.frozen)checked.averageActivations=t.activations/t.runs
  const changes=Object.entries(checked).filter(([key,value])=>Math.abs(p[key]-value)>1e-9)
  if(changes.length)mismatches.push({side,id,k,policy:p.strategy,prior:Object.fromEntries(changes.map(([z])=>[z,p[z]])),corrected:Object.fromEntries(changes)})
 }
 if(side==='old'){original.push({id,fingerprint:fp,groups:details,all,win:policies.map(m=>m.wins/20)});continue}

 results.push({id,name:x.name,order:x.order,category:x.category,levelId:x.levelId,animalId:x.animalId,internalOrder:x.internalOrder,artFrozen:true,prior:x.frozen,
   group32:numbered.includes(x.order),hard:hard.includes(x.order),beginner:x.order<=10,fingerprint:fp,
   levelSha:sha(read(b+'.json')),proofSha:sha(read(b+'.proof.json')),statsSha:sha(read(b+'.stats.json')),groups:details,
   V1:x[side].V1,V2:x[side].V2,win:policies.map(m=>m.wins/20),steps:x[side].steps,pressure:x[side].pressure,highRun:x[side].highRun,unique:x[side].unique,
   pixels:x[side].pixels,balls:x[side].balls,pairs:x[side].pairs,proofActivations:x[side].actualActivations,stage22:x.flags,all,policies})
 if(x.order%25===0)console.log(x.order,count)
}
assert.equal(count,1920000);assert.equal(missing,80000)
write('verified-history',{baseline:'a05339ab91b55532bbe391eddfc4e938090748bc',reused:count,fromStage21:missing,fromStage22:count-missing,fresh:0,mismatches,original,results})
