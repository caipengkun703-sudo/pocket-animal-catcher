// Offline audit only. Run from the source root after the local RC build:
// RC120_SOURCE=<original source> node scripts/v1211/solve.mjs <reports directory>
// --baseline replays the original RC2 catalog instead (no candidate evidence).
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {context,replayPath,simulateTrial} from '../../packages/analysis/index.mjs'
import {assertPublicationBonds,hasBondRules} from '../../packages/visible-bonds/authoring.mjs'
import {badgeForScore} from '../../game/level-badges.mjs'
import {openStage} from '../../wechat-minigame/packed-level.mjs'
import {prepareStage51Content,readFrozenIndex,digest} from '../v1510/content/index.mjs'
import {gameSession} from '../v1510/content/replay.mjs'
import {withGallery} from '../v1520/integration.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const baseCommit='ad2cb0b4f212422e96f22ef5bea0ae27a1e5e902'
if (!process.argv[2]) throw Error('Provide a separate report directory')
const out=resolve(process.argv[2]), baseline=process.argv[3]==='--baseline'
const oldRoot=process.env.RC120_SOURCE
const trialPath='wechat-minigame/content/Tutorial-00.json'
const json=path=>JSON.parse(readFileSync(path,'utf8'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const save=(name,value,compact=false)=>{
  const bytes=JSON.stringify(value,null,compact?0:2)+'\n'
  writeFileSync(join(out,name),bytes)
  return sha(bytes)
}
const started=new Date().toISOString()
const oldTrial=oldRoot?json(join(oldRoot,trialPath)):JSON.parse(execFileSync('git',['show',baseCommit+':'+trialPath],{cwd:root}))
assert.equal(digest(oldTrial),'786ee14fabd25b2c7d8bfa9e676d1fe2019d47aedb90150c02ced27f329a3789')
const source=baseline?oldRoot:root
const trial=json(join(source,trialPath))
const runtime=join(source,'wechat-minigame/generated/runtime-stage53')
const packed=json(runtime+'.json'),packedSha256=sha(readFileSync(runtime+'.json'))
assert.deepEqual((await import(pathToFileURL(runtime+'.mjs').href)).default,packed)
const entries=packed.map(openStage)
const frozen=readFrozenIndex().levels
const original=(await withGallery(await prepareStage51Content())).entries
assert.equal(entries.length,210)
assert.equal(new Set(entries.map(e=>e.levelId)).size,210)
assert.equal(new Set(entries.map(e=>e.animalId)).size,210)
const one=entries[0]
if(baseline){
  assert.equal(packedSha256,'844a9490895dc61d0e0f9357e09498e549251d1f163aad633a292dc647296cf6')
  assert.deepEqual(entries,original)
}else{
  const selected=join(root,'campaign/v121-chick')
  const trialData=json(join(selected,'trial/level.json'))
  assert.deepEqual(trial,{...trialData,id:oldTrial.id,name:oldTrial.name,emoji:oldTrial.emoji})
  assert.deepEqual(one.level,json(join(selected,'R001/level.json')))
  assert.deepEqual([one.levelId,one.animalId,one.label],['expert-animal-domestic-001','animal-domestic-001','轻松'])
  for(const key of ['name','category','categoryId','categoryOrder','sortOrder','displayNumber','collection','silhouette','caption'])
    assert.deepEqual(one[key],original[0][key],key)
  assert.deepEqual(one.level.rules,original[0].level.rules)
  assert(!hasBondRules(one.level))
  assert(one.level.queue.flat().every(b=>b.n<=8))
  assert.equal(trial.queue[0][0].c,2)
  assert.equal(trial.palette[2],'#FFDA32')
  assert(!hasBondRules(trial))
  assert.notEqual(digest(trial),digest(oldTrial))
  assert.notEqual(digest(one.level),original[0].fingerprint)
}
const protectedRows=entries.slice(1).map((item,i)=>{
  const previous=original[i+1], row=frozen[i+1]
  assert.deepEqual(item,previous,row.id)
  const before=digest(previous.level),after=digest(item.level)
  assert.equal(before,row.fingerprint)
  assert.equal(after,before)
  assert.equal(digest(item),digest(previous))
  return {order:item.sortOrder,animalId:item.animalId,levelId:item.levelId,
    before,after,entryBefore:digest(previous),entryAfter:digest(item),sourceFileSha256:row.data.sha256}
})
mkdirSync(join(out,'proofs'),{recursive:true})
save('protected-002-210.json',{baseCommit,count:protectedRows.length,protectedRows})

function stats(level){
  assertPublicationBonds(level)
  const {slotCapacity,queueColumns,visibleRows}=level.rules
  assert.deepEqual([slotCapacity,queueColumns,visibleRows,level.queue.length,level.palette.length],[5,4,3,4,6])
  const q=level.queue.flat()
  assert.equal(new Set(q.map(b=>b.id)).size,q.length)
  const colors=level.palette.map((_,c)=>level.board.cells.filter(n=>n===c).length)
  const capacities=level.palette.map((_,c)=>q.reduce((n,b)=>n+(b.c===c?b.n:0),0))
  // The sealed V1.2.0 tutorial used only four colors. Every new level must use six.
  if(baseline&&level.id===oldTrial.id)assert.deepEqual(colors,[66,11,4,11,0,0])
  else assert(colors.every(n=>n>0))
  assert.deepEqual(capacities,colors,level.id)
  return {colors,capacities,pixels:colors.reduce((a,b)=>a+b),balls:q.length,maxBall:Math.max(...q.map(b=>b.n))}
}
const live=slots=>slots.filter(Boolean).sort((a,b)=>a.serial-b.serial).map(({id,c,n})=>({id,c,n}))
function checkFrame(session,f){
  const s=session.runtime
  assert.deepEqual(s.grid,f.state.a)
  assert.deepEqual(s.queue,f.state.q)
  assert.deepEqual(live(s.slots),live(f.state.ss))
  assert.equal(session.outcome,f.status)
  assert.equal(s.slots.length,5)
  assert.equal(s.extraMode,0)
  assert.deepEqual(s.rescueSlots,[null,null])
  assert(f.pressure.allocationOccupancy<=5)
}

// replayPath validates the whole proof and each step in the solver. The WeChat
// GameSession is advanced separately from start to settlement by taps alone.
function replay(entry,path,session,practice=null){
  const {level,animalId,levelId}=entry
  assert.equal(level.id,levelId)
  const {frames}=replayPath(level,path)
  if(!practice)assert(session.start(levelId).ok,levelId)
  const inventory={...session.stats.inventory}
  checkFrame(session,frames[0])
  const pixels=new Set(), turns=[]
  for(const [i,column] of path.entries()){
    const f=frames[i+1]
    assert(session.canSelect(column,0))
    const result=practice?practice.pick(column,0):session.pick(column)
    assert(result.ok,levelId+' step '+(i+1))
    checkFrame(session,f)
    const captures={}
    for(const e of result.events){
      assert.equal(e.zone,'normal')
      assert.equal(e.color,level.board.cells[e.pixel])
      assert(!pixels.has(e.pixel))
      pixels.add(e.pixel)
      ;(captures[e.ballId]??=[]).push(e.pixel)
    }
    assert.equal(result.events.length,f.removed)
    turns.push({step:i+1,column,selected:f.selected,occupiedBefore:f.pressure.before,
      allocationPeak:f.pressure.allocationOccupancy,slotsAfter:live(session.runtime.slots),
      captures,removed:f.removed,remaining:f.remainingPixels,status:f.status})
  }
  assert.equal(pixels.size,frames[0].remainingPixels)
  assert.equal(frames.at(-1).remainingPixels,0)
  assert.equal(session.outcome,'win')
  assert.equal(session.runtime.queue.flat().length,0)
  assert.equal(live(session.runtime.slots).length,0)
  assert(session.firstCatch)
  assert.equal(session.stats.collected.at(-1),animalId)
  assert.equal(session.stats.completed.at(-1),levelId)
  assert.deepEqual(session.stats.inventory,inventory)
  return {turns,steps:turns.length,remaining:0,outcome:session.outcome,
    peak:Math.max(...turns.map(t=>t.allocationPeak)),
    doublePicks:turns.filter(t=>t.selected.length===2).length,
    parallelTurns:turns.filter(t=>Object.keys(t.captures).length>1).length}
}

function solve(entry,id,session){
  const {level,animalId,levelId}=entry
  const config=stats(level),ctx=context(level),fingerprint=digest(level)
  if(entry.fingerprint)assert.equal(fingerprint,entry.fingerprint)
  const options={total:ctx.total,capacity:5,budget:5000}
  const result=ctx.rules.solveLevel(ctx.initial,options)
  assert.equal(result.status,'solved',id+': '+result.status)
  assert.equal(result.verified,true,id)
  const {path,visits,probeVisits}=result
  const {turns,...summary}=replay(entry,path,session)
  assert.equal(summary.steps+summary.doublePicks,config.balls)
  const row={id,order:entry.sortOrder??null,animalId,levelId,fingerprint,
    ...config,...summary,visits,probeVisits,solver:result.status,verified:result.verified}
  const file='proofs/'+id+'.json'
  const proofSha256=save(file,{...row,options,usesTools:false,rescue:false,ad:false,
    columnBase:0,path,turns},true)
  return {...row,file,proofSha256,path}
}
const trialEntry={levelId:trial.id,animalId:'practice-chick',level:trial,version:1}
const trialResult=solve(trialEntry,'Tutorial-00',await gameSession([trialEntry]))
const session=await gameSession(entries)
const rows=entries.map((e,i)=>{
  assert.equal(e.label,badgeForScore(e.V2).label)
  const row=solve(e,frozen[i].id,session)
  if((i+1)%30===0)console.log('Five-slot solves + runtime replays:',i+1)
  return row
})
assert.deepEqual(session.stats.completed,entries.map(e=>e.levelId))
assert.deepEqual(session.stats.collected,entries.map(e=>e.animalId))
const totals=Object.fromEntries(['steps','balls','pixels','remaining','doublePicks','parallelTurns'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]))
const summary={...totals,solved:rows.length,wins:rows.filter(r=>r.outcome==='win').length,
  maxVisits:Math.max(...rows.map(r=>r.visits)),peak:Math.max(...rows.map(r=>r.peak))}
save('replay-210.json',{started,baseline,baseCommit,packedSha256,summary,trial:trialResult,rows})
console.log(summary)

async function verifySelected(){
  const path=k=>json(join(root,'campaign/v121-chick',k,'proof.json')).path
  const trialPath=path('trial'),firstPath=path('R001')
  const bundle=await build({entryPoints:[join(root,'wechat-minigame/src/capture-practice.ts')],
    bundle:true,format:'esm',platform:'node',write:false})
  const {CapturePractice}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
  const practice=new CapturePractice(new Map(),()=>{},()=>'local-only',()=>0)
  assert(practice.shouldOffer(false))
  practice.start('first')
  assert.equal(practice.recommended,0)
  assert.equal(trialPath[0],practice.recommended)
  const p=replay(trialEntry,trialPath,practice.game,practice)
  const firstBall=trial.queue[0][0],tap=p.turns[0]
  assert.equal(tap.removed,firstBall.n)
  assert.equal(tap.captures[firstBall.id].length,firstBall.n)
  assert.equal(tap.slotsAfter.length,0)
  assert(practice.confirmCompletion())
  assert(!practice.shouldOffer(false))
  const b=replay(one,firstPath,await gameSession(entries))
  save('attachment-replay.json',{A0:{path:trialPath,...p},B1:{path:firstPath,...b}})
  return {A0:p.outcome,B1:b.outcome,firstColumn:0,firstColor:trial.palette[firstBall.c],
    firstCapacity:firstBall.n,firstRemoved:tap.removed,slotsAfter:tap.slotsAfter.length}
}
function compare(key,previous,current){
  const inputs=[context(previous),context(current)]
  const runs=1000
  const groups=[20261218,12012101].map(seed=>{
    const trials=[],wins=[0,0]
    for(let i=0;i<runs;i++){
      const s=(seed+i)>>>0
      const results=inputs.map((ctx,k)=>{
        const trial=simulateTrial(ctx,'random',s)
        assert(['win','lose'].includes(trial.status))
        if(trial.status==='win')wins[k]++
        return {status:trial.status,steps:trial.steps,path:trial.path}
      })
      trials.push({seed:s,before:results[0],after:results[1]})
    }
    const file=key+'-random-'+seed+'.json'
    const sha256=save(file,trials,true)
    return {seed,runsPerVersion:runs,beforeWins:wins[0],afterWins:wins[1],file,sha256}
  })
  const count=groups.length*runs
  const beforeWins=groups.reduce((n,g)=>n+g.beforeWins,0),afterWins=groups.reduce((n,g)=>n+g.afterWins,0)
  return {key,groups,runsPerVersion:count,beforeWins,afterWins,beforeRate:beforeWins/count,
    afterRate:afterWins/count,deltaPercentagePoints:(afterWins-beforeWins)*100/count}
}
const result={baseline,started,baseCommit,packedSha256,unchangedAfterFirst:protectedRows.length,summary}
if(!baseline){
  result.selected=await verifySelected()
  const {measure}=await import('../visible-bonds/difficulty-measure.mjs')
  const rating=await measure({level:one.level,proof:rows[0]},20261130,1000)
  assert.deepEqual(JSON.parse(JSON.stringify(rating)),json(join(root,'scripts/v1211/b1-rating.json')))
  assert.equal(one.V2,rating.v2.value)
  assert.equal(badgeForScore(rating.v2.value).label,'轻松')
  result.rating=rating
  result.random={strategy:'random',note:'每组按 seed+i 配对，i = 0…999。模拟合法选择，非真实玩家通关率。',
    trial:compare('trial',oldTrial,trial),first:compare('R001',original[0].level,one.level)}
}
result.ended=new Date().toISOString()
save('solve-summary.json',result)
console.log(JSON.stringify(result))
