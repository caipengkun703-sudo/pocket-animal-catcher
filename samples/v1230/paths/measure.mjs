// Only writes below samples/v1230/paths. No policy simulation, no change to scoring.
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {isMainThread,workerData,Worker,parentPort} from 'node:worker_threads'
import assert from 'node:assert/strict'
import {context,transition,replayPath,legalOperations,analyzeDecision,createBudget,fingerprint} from '../../../packages/analysis/index.mjs'
const dir=dirname(fileURLToPath(import.meta.url)),v22=resolve(dir,'../../v1220'),v21=resolve(dir,'../../v1210')
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\ufeff/,''))
const save=(p,v)=>writeFileSync(p,JSON.stringify(v)+'\n')
const all=read(v22+'/analysis/roster.json'),frozen=read(v22+'/analysis/frozen.json')
const data=process.argv[2]?resolve(process.argv[2]):v22+'/data/new'
const base=data===v22+'/data/new',subdir=base?'current':'proposals'
const folder=resolve(dir,subdir),name=base?'summary':'proposals'
const pct=(a,b)=>b?+(a*100/b).toFixed(2):null
function streak(rows,f){
 let max=0,at=0,n=0
 rows.forEach((r,i)=>{n=f(r)?n+1:0;if(n>max){max=n;at=i+2-n}})
 return {length:max,start:at||null}
}
function priorFor(id){
 const src=frozen.find(f=>f.id===id)
 return src?v21+'/analysis/new/'+src.accepted+'-branches.json':v22+'/analysis/new/'+id+'-branches.json'
}
function pairsTop(state){
 const ids=state.q.flatMap(a=>a.length?[a[0].id]:[])
 return state.q.filter(q=>q[0]?.bond&&q[0].bond>q[0].id&&ids.includes(q[0].bond)).map(q=>q[0].id+'+'+q[0].bond)
}
async function analyze(row){
 const {id,order,name,levelId}=row
 const level=read(data+'/'+id+'.json'),proof=read(data+'/'+id+'.proof.json')
 const hash=await fingerprint(level)
 assert.equal(hash,proof.fingerprint)
 assert.equal(level.id,levelId)
 const ctx=context(level),{frames}=replayPath(level,proof.path)
 assert.equal(frames.at(-1).status,'win')
 const saved=base?read(priorFor(id)):null
 if(saved)assert.equal(saved.fingerprint,hash)
 const opts={capacity:5,total:ctx.total},witnesses=new Map(),probes=new Map()
 const counts={historyVerified:0,negativeVerified:0,newDecisions:0,additionalSolves:0,newWitnesses:0}
 const turns=[]
 function checkWitness(state,path){
  assert(ctx.rules.validateSolution(state,path,opts).valid)
 }
 for(let i=0;i<proof.path.length;i++){
  const state=frames[i].state,col=proof.path[i],next=frames[i+1]
  const legal=legalOperations(ctx.rules,state)
  let d=saved?.decisions[i]
  if(!d){ d=analyzeDecision(ctx,state,i,{branchBudget:50000},createBudget(500000));counts.newDecisions++ }
  assert.equal(d.step,i)
  assert.deepEqual(legal.map(o=>o.key),d.operations.map(o=>o.key))
  const chosen=d.operations.find(o=>o.initiators.includes(col)),before=state.ss.length,after=next.state.ss.length
  assert(chosen)
  const options=[]
  for(const [j,op] of d.operations.entries()){
    const variants=[]
    assert.deepEqual(op.variants.map(v=>v.column),legal[j].initiators)
    for(const v of op.variants){
     const future=transition(ctx,state,v.column)
     const a=future.state.ss.length
     assert.equal(v.occupiedAfter,a)
     assert.equal(v.removed,future.removed)
     if(v.status==='solvable'){
      checkWitness(future.state,v.path)
      if(saved)counts.historyVerified++
      if(i===0)witnesses.set([v.column,...v.path].join(''),true)
     }
     if(v.status==='failure')assert.equal(future.status,'lose')
     if(v.status==='unsolvable'&&saved){
      const negative=ctx.rules.solveLevel(future.state,{...opts,budget:50000})
      assert.equal(negative.status,'unsolved')
      counts.negativeVerified++
     }
     if(v.column===col){
      assert.equal(a,after)
      if(v.status==='unknown'){v.status='solvable';v.path=proof.path.slice(i+1)}
      assert.equal(v.status,'solvable')
     }
     const out={column:v.column+1,status:v.status,removed:v.removed,after:a,released:before+op.requiredSlots-a}
     if(!saved && v.status==='solvable')out.solution=v.path.map(c=>c+1)
     variants.push(out)
    }
    const win=variants.filter(v=>v.status==='solvable')
    const status=win.length?'solvable':variants.some(v=>v.status==='unknown')?'unknown':op.status
    options.push({key:op.key,columns:op.columns.map(c=>c+1),status,release:win.some(v=>v.released>0),freeTwo:win.some(v=>v.after<=3),variants})
  }
  const front=pairsTop(state),ready=front.length&&before<=3,blocked=front.length&&before===4
  const canSave=front.filter(k=>options.some(o=>o.key!==k && o.freeTwo))
  const safe=options.filter(o=>o.status==='solvable').length,unknown=options.filter(o=>o.status==='unknown').length
  turns.push({step:i+1,chosen:chosen.key,column:col+1,before,after,free:5-before,taken:chosen.requiredSlots,
   removed:next.removed,released:before+chosen.requiredSlots-after,legal:options.length,safe,unknown,
   unique:options.length>1&&safe===1&&!unknown,forced:options.length===1,
   front,ready:!!ready,blocked:!!blocked,canSave,options})
 }
 // Two-turn enumeration off the proof line. Group the two endpoints of each pair, yet verify both directions.
 const prefixes=new Map()
 const off=[]
 for(const one of legalOperations(ctx.rules,ctx.initial)){
  for(const c1 of one.initiators){
   const s1=transition(ctx,ctx.initial,c1)
   assert.equal(s1.status,'play')
   for(const two of legalOperations(ctx.rules,s1.state)){
    const k=one.key+'/'+two.key
    if(!prefixes.has(k))prefixes.set(k,{first:one.key,second:two.key,offBoth:one.key!==turns[0].chosen&&two.key!==turns[1].chosen,variants:[]})
    for(const c2 of two.initiators){
     const move=transition(ctx,s1.state,c2)
     let status,proofPath,visits=0
     if(move.status==='lose')status='failure'
     else {
      const witness=[...witnesses.keys()].find(p=>p.startsWith(''+c1+c2))
      const found=probes.get(JSON.stringify(move.state))
      if(witness){
       status='solvable';proofPath=[...witness.slice(2)].map(Number)
      }else if(found){({status,proofPath}=found)}
      else {
       const result=ctx.rules.solveLevel(move.state,{...opts,budget:50000})
       counts.additionalSolves++;visits=result.visits
       status=result.verified?'solvable':result.status==='unsolved'?'unsolvable':'unknown'
       proofPath=result.verified?result.path:undefined
       probes.set(JSON.stringify(move.state),{status,proofPath})
      }
     }
     if(status==='solvable'){checkWitness(ctx.initial,[c1,c2,...proofPath]);counts.newWitnesses++}
     prefixes.get(k).variants.push({columns:[c1+1,c2+1],status,visits,solution:proofPath?.map(c=>c+1)})
    }
   }
  }
 }
 const openings=[...prefixes.values()]
 for(const p of openings){
  p.status=p.variants.some(v=>v.status==='solvable')?'solvable':p.variants.some(v=>v.status==='unknown')?'unknown':'unsolvable'
  if(p.offBoth)off.push(p)
 }
 const activations=new Map()
 for(const frame of frames){
  for(const col of frame.state.q)for(const b of col)if(b.bond>b.id){
   const key=b.id+'+'+b.bond
   if(!activations.has(key))activations.set(key,frame.step)
  }
 }
 const pairTrace=turns.filter(t=>t.taken===2).map(t=>{
  const activation=activations.get(t.chosen)
  assert.notEqual(activation,undefined)
  const opportunities=turns.filter(s=>s.front.includes(t.chosen)&&s.step<=t.step)
  const prior=turns.slice(activation,t.step-1)
  return {key:t.chosen,activation,pick:t.step,free:t.free,firstFront:opportunities[0].step,
   clickable:opportunities.filter(x=>x.ready).length,blocked:opportunities.filter(x=>x.blocked).length,
   reserve:opportunities.filter(x=>x.canSave.includes(t.chosen)).length,
   priorStableSpace:prior.filter(x=>x.after<=3).length,releaseStepsBefore:prior.filter(x=>x.released>0).length}
 })
 assert.equal(activations.size,pairTrace.length)
 const count=f=>turns.filter(f).length,sum=(f,rows=turns)=>rows.reduce((a,r)=>a+f(r),0)
 const alternatives=sum(t=>t.legal-1),recoverable=sum(t=>t.safe-1),unknown=sum(t=>t.unknown)
 const safe2=openings.filter(x=>x.status==='solvable').length,high=streak(turns,t=>t.after>=4),unique=streak(turns,t=>t.unique)
 const safeStart=turns.slice(0,5)
 const summary={id,name,order,levelId,fingerprint:hash,steps:turns.length,openingLegal:turns[0].legal,openingSafe:turns[0].safe,
  firstActivation:activations.size?Math.min(...activations.values()):null,firstPair:pairTrace[0]?.pick??null,pairs:pairTrace.length,
  tightPairs:count(t=>t.taken===2&&t.free===2),minFreeBeforePair:pairTrace.length?Math.min(...pairTrace.map(t=>t.free)):null,
  readyTurns:count(t=>t.ready),blockedTurns:count(t=>t.blocked),safeReserveTurns:count(t=>t.canSave.length),
  releaseSteps:count(t=>t.released>0),releaseChoices:count(t=>t.options.some(o=>o.release)),
  highRun:high.length,highStart:high.start,highSteps:count(t=>t.after>=4),uniqueRun:unique.length,uniqueStart:unique.start,uniqueCount:count(t=>t.unique),forced:count(t=>t.forced),
  alternatives,recoverable,unknown,recoverPct:pct(recoverable,alternatives),twoTotal:openings.length,twoSafe:safe2,twoUnknown:openings.filter(p=>p.status==='unknown').length,twoPct:pct(safe2,openings.length),
  twoOffTotal:off.length,twoOffSafe:off.filter(p=>p.status==='solvable').length,twoOffUnknown:off.filter(p=>p.status==='unknown').length,
  firstFiveLegal:sum(t=>t.legal,safeStart),firstFiveSafe:sum(t=>t.safe,safeStart),firstFiveReleases:safeStart.filter(t=>t.released>0).length,
  firstFiveHigh:safeStart.filter(t=>t.after>=4).length,firstFiveUnique:safeStart.filter(t=>t.unique).length,
  deceptivelyGreedy:count(t=>{const variants=t.options.flatMap(o=>o.variants);const max=Math.max(...variants.map(v=>v.removed));return variants.filter(v=>v.removed===max).every(v=>['failure','unsolvable'].includes(v.status))}),
  unsafeReserve:count(t=>t.ready && !t.canSave.length)}
 if(saved){
  const stats=read(data+'/'+id+'.stats.json')
  assert.equal(stats.fingerprint,hash)
  assert.equal(stats.branches.solvableOperations-turns.length,recoverable)
  assert.equal(stats.branches.uniqueCorrectNodes,summary.uniqueCount)
 }
 save(folder+'/'+id+'.json',{summary,counts,pairTrace,openings,turns})
 return summary
}

if(!isMainThread){
 for(const r of workerData)parentPort.postMessage(await analyze(r))
}else{
 mkdirSync(folder,{recursive:true})
 const list=[4,5,7,9,10,34,40,43,52,56,77,83,84,88,98,13,14,16,17,18,21,25,26,29,37,38,48,51,58,60,64,69,72,85,91,93,100,105,107,111,114,116,124,1,2,3,6,8]
 const priority=order=>list.includes(order)?list.indexOf(order):order+125
 const input=all.filter(r=>base||existsSync(data+'/'+r.id+'.json')).sort((a,b)=>priority(a.order)-priority(b.order))
 assert(input.length)
 const n=Math.min(5,input.length),result=[]
 const update=()=>save(dir+'/'+name+'.json',result.sort((a,b)=>a.order-b.order))
 await Promise.all(Array.from({length:n},(_,k)=>new Promise((ok,fail)=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:input.filter((_,i)=>i%n===k),argv:process.argv.slice(2)})
  worker.on('error',fail);worker.on('exit',code=>code?fail(Error('exit '+code)):ok())
  worker.on('message',r=>{result.push(r);if(result.length%10===0)console.log(name,result.length)})
 })))
 assert.equal(result.length,input.length)
 update()
 const keys=Object.keys(result[0])
 writeFileSync(dir+'/'+name+'.csv','\ufeff'+[keys.join(','),...result.map(r=>keys.map(k=>r[k]).join(','))].join('\r\n')+'\r\n')
 console.log('OK',result.length,result.filter(r=>r.unknown||r.twoUnknown))
}
