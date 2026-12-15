// Native protocol and replay checks shared by the stage builder and offline package.
// Frame and scoring checks retained from samples/v1310/baseline/freeze.mjs.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs'
import {assertPublicationBonds} from '../../packages/visible-bonds/authoring.mjs'
import {canActivateDiagonal} from '../../packages/visible-bonds/index.mjs'
import {canonical,context,fingerprint,replayPath} from '../../packages/analysis/index.mjs'
import {verifyProof} from '../../packages/operations/model.mjs'
import {pixelStats} from '../../packages/editor-model/index.js'
import {scoreV2} from '../../packages/difficulty-v2/score.mjs'
import {badgeForEntry,badgeForScore} from '../../game/level-badges.mjs'

export const key='animal-catcher-175-v1.2.0-final'
export const hash=data=>createHash('sha256').update(data).digest('hex')
export const parse=b=>JSON.parse(Buffer.from(b).toString('utf8').replace(/^\uFEFF/,''))
export const digest=o=>hash(canonical(o))
export const encode=o=>Buffer.from(JSON.stringify(o,null,2)+'\n')
export const chosen=[135,144,145,159,163,164]
export const swaps={135:[[3,4,6]],144:[[3,7,11]],145:[[1,5,8],[4,6,9]],159:[[3,5,9]],163:[[1,6,7]],164:[[4,5,6]]}
export const labels={'轻松':25,'普通':41,'困难':69,'挑战':40}
export const names={domestic:'家养动物',forest:'森林动物',grassland:'草原动物',ocean:'海洋动物',zoo:'动物园',prehistoric:'史前动物',insect:'昆虫王国'}
export const no132='d4ef10af30620d104379316481d836dd4f8220f4ad06d3e8a506f0544585c065'
export const reviewDigest='716f156e603fb6674bb289106133e34ceb9f5fda974c6e3a52ad32a784c24a9f'
export function inspectQueue(level){
 const bindings={policy:level.rules.bondPolicy??null,milestones:level.rules.bondMilestones,
  pairs:level.queue.flat().filter(b=>b.bond!=null&&b.id<b.bond).map(b=>[b.id,b.bond]).sort((x,y)=>x[0]-y[0])}
 return {queueSha256:digest(level.queue),bindingsSha256:digest(bindings),bindings,columnLengths:level.queue.map(c=>c.length)}
}
export function swapped(level,changes){
 const to=structuredClone(level)
 for(const [c,a,b] of changes){
  const q=to.queue[c-1],x=q[a-1],y=q[b-1]
  assert(!x.bond&&!x.pendingBond&&!y.bond&&!y.pendingBond&&x.c!==y.c)
  q[a-1]=y;q[b-1]=x
 }
 return to
}
export function manifest(raw){
 const m=new Map()
 for(const line of Buffer.from(raw).toString().trimEnd().split(/\r?\n/)){
  const [,sha,file]=/^([a-f0-9]{64})  (.+)$/.exec(line)
  assert(!m.has(file)&&!/[\\:]/.test(file)&&file.split('/').every(x=>x&&x!=='.'&&x!=='..'))
  m.set(file,sha)
 }
 return m
}

export async function validate(get){
 const doc=file=>parse(get(file)),index=doc('reports/final-175.json'),items=index.levels
 assert.equal(index.baseline,key)
 assert.equal(index.production,false)
 assert.equal(index.sourceStage31,reviewDigest)
 assert.deepEqual(index.labels,labels)
 assert.equal(items.length,175)
 for(const k of ['id','animalId','name','levelId','displayOrder','fingerprint'])assert.equal(new Set(items.map(x=>x[k])).size,175)
 for(const [k,n] of Object.entries(labels))assert.equal(items.filter(r=>r.label===k).length,n)
 assert.deepEqual(items.filter(r=>r.stage31Adopted).map(r=>r.displayOrder),chosen)
 assert.deepEqual(items.filter(r=>r.selectedProposal).map(r=>r.id),['R010','R016','R034','R040','R052','R060','R084','R093'])
 assert.deepEqual(items.filter(r=>r.sample).map(r=>r.displayOrder),[126,127,130,151,170])
 assert(items[131].fingerprint.startsWith(no132))
 assert.equal(items[131].V2,44)
 assert.deepEqual(index.categories,Object.entries(names).map(([code,name])=>({code,name,displayOrders:items.filter(r=>r.category===code).map(r=>r.displayOrder)})))
 for(const c of index.categories){assert.equal(index.counts[c.code],25);assert.equal(c.displayOrders.length,25)}
 const grouped=items.slice(125)
 assert.deepEqual(Object.keys(labels).map(s=>grouped.filter(r=>r.label===s).length),[5,10,20,15])
 const rec=[],queues=[],checks=[]
 const counts={archivedGamesVerified:0,archivedTraceGroups:0,newStrategyGames:0,sourceReferences:0}

 const policy=['random','release-slots','remove-pixels','lookahead']
 function scores(row,stats){
  assert.equal(stats.fingerprint,row.fingerprint)
  assert.equal(stats.scoring.value,row.V1)
  assert.equal(stats.groups.length,2)
  assert.deepEqual(stats.groups.map(g=>g.group),['A','B'])
  assert.notEqual(stats.groups[0].seed,stats.groups[1].seed)
  assert.equal((stats.groups[0].scoreV2+stats.groups[1].scoreV2)/2,row.V2)
  const wins=[0,0,0,0]
  for(const g of stats.groups){
   const study=row.displayOrder>125
   let log
   if(study){
    const type=row.sample?'historical':'new'
    const stem='stage3-50/analysis/'+type+'/'+row.id+'-'+g.group
    const info=doc(stem+'.json')
    const gz=get(stem+'.json.gz')
    assert.equal(hash(gz),g.traceSha256)
    assert.equal(info.fingerprint,row.fingerprint)
    assert.equal(info.traceSha256,hash(gz))
    assert.equal(info.seed,g.seed)
    assert.equal(info.trialLog,row.id+'-'+g.group+'.json.gz')
    assert.equal(scoreV2(info.evidence).value,g.scoreV2)
    log=parse(gunzipSync(gz))
    assert.equal(log.fingerprint,row.fingerprint)
    assert.equal(log.id,row.levelId)
    assert.equal(log.seed,g.seed)
    assert.equal(log.group,g.group)
    assert.deepEqual(log.strategies,policy)
    counts.archivedTraceGroups++
   }
   for(const [j,p] of g.policies.entries()){
    assert.equal(p.strategy,policy[j]);assert.equal(p.runs,1000)
    wins[j]+=p.wins
    if(!study)continue
    const ts=log.traces[j]
    assert.equal(ts.length,1000)
    assert.equal(ts.filter(t=>!t.remaining).length,p.wins)
    for(const k of ['steps','pressure','remaining','pairs'])assert.equal(ts.reduce((n,t)=>n+t[k],0),p.totals[k])
    assert(ts.every(t=>t.path.length===t.steps&&(!t.remaining)===(t.failure==='none')))
    counts.archivedGamesVerified+=ts.length
   }
  }
  assert.deepEqual(wins.map(v=>v/20),row.win)
  const {label,rank}=badgeForScore(row.V2)
  if(row.displayOrder<=125)assert.deepEqual(badgeForEntry(row),badgeForScore(row.V2))
  else assert.equal(badgeForEntry(row),null)
  assert.equal(label,row.label);assert.equal(rank,row.rank)
 }
 function replay(row,level,p){
  const {frames}=replayPath(level,p.path)
  assert.equal(frames.length,p.steps+1)
  assert.equal(frames.at(-1).status,'win')
  assert.equal(frames.at(-1).remainingPixels,0)
  assert.deepEqual(JSON.parse(JSON.stringify(frames)),p.frames)
  const peak=Math.max(...frames.map(f=>f.pressure.allocationOccupancy))
  assert.equal(peak,p.peak);assert(peak<=5)
  const activated=new Set(),chosen=new Set(),trace={activations:[],selected:[]}
  const {rules}=context(level)
  for(const f of frames){
   const pos=new Map(f.state.q.flatMap((col,x)=>col.map((b,y)=>[b.id,{column:x,row:y,b}])))
   for(const [id,a] of pos){
    const mate=a.b.bond
    if(mate==null||mate<id||activated.has(id))continue
    const b=pos.get(mate);assert.equal(b.b.bond,id)
    assert(canActivateDiagonal(a,b))
    assert.equal(Math.abs(a.column-b.column),1)
    assert.deepEqual([a.row,b.row].sort(),[0,1])
    activated.add(id)
    trace.activations.push({step:f.step,ids:[id,mate],positions:[[a.column,a.row],[b.column,b.row]]})
   }
   if(f.selected.length===2){
    const pre=frames[f.step-1].state,freeBefore=5-pre.ss.length
    assert(freeBefore>=2)
    const columns=rules.topPairColumns(pre,f.column,5)
    assert.equal(columns.length,2)
    const ids=f.selected.map(b=>b.id)
    const first=Math.min(...ids)
    assert(activated.has(first)&&!chosen.has(first));chosen.add(first)
    for(const col of columns)assert.equal(rules.topPairColumns({...pre,ss:Array.from({length:4},()=>({c:0,n:1}))},col,5),null)
    trace.selected.push({step:f.step,columns,ids,freeBefore})
   }
  }
  assert.deepEqual(trace,p.bonds)
  assert.equal(row.steps,p.steps)
  if(row.frames!=null)assert.equal(row.frames,frames.length)
  assert.equal(row.activations,activated.size)
  assert.equal(row.doublePicks,chosen.size)
  assert.equal(chosen.size,activated.size)
  return {id:row.id,order:row.displayOrder,name:row.name,fingerprint:row.fingerprint,steps:p.steps,peak,frames:frames.length,frameSequenceSha256:hash(JSON.stringify(frames)),
    activations:activated.size,doublePicks:chosen.size,remaining:frames.at(-1).remainingPixels,result:frames.at(-1).status}
 }

 for(const [idx,row] of items.entries()){
  const n=idx+1
  assert.equal(row.displayOrder,n)
  for(const f of [row.data,row.proof,row.stats,...Object.values(row.art)]){
   assert.equal(hash(get(f.file)),f.sha256,f.file)
   counts.sourceReferences++
  }
  const level=assertLevel(doc(row.data.file)),p=doc(row.proof.file)
  assert.equal(level.id,row.levelId)
  assert.equal(level.order,row.internalOrder)
  assert.equal(await fingerprint(level),row.fingerprint)
  assert.equal(p.fingerprint,row.fingerprint)
  assert.equal(p.capacity,5)
  for(const key of ['usesTools','ad','rescue'])assert.equal(p[key],false)
  assert.equal(p.path.length,row.steps)
  assert.equal(level.rules.slotCapacity,5)
  assert.equal(level.rules.queueColumns,4);assert.equal(level.rules.visibleRows,3)
  assertPublicationBonds(level)
  const queue=level.queue.flat(),{colors,balanced,total,balls}=pixelStats(level)
  assert.equal(level.queue.length,4)
  assert.equal(new Set(queue.map(b=>b.id)).size,row.balls)
  assert.equal(row.balls,balls)
  assert(queue.every(b=>b.n>=1&&b.n<=12))
  assert.equal(total,row.pixels)
  assert(balanced&&colors.every(q=>q>0))
  assert.deepEqual(colors,row.colors)
  assert.deepEqual(colors,level.palette.map((_,c)=>queue.filter(b=>b.c===c).reduce((n,b)=>n+b.n,0)))
  const pairs=queue.filter(b=>b.bond!=null).length/2
  assert.equal(pairs,row.activations)
  assert.equal(level.rules.bondMilestones.length,0)
  assert(await verifyProof({level,proof:p}))
  scores(row,doc(row.stats.file))
  assert.equal(row.steps+row.doublePicks,row.balls)
  const g=doc(row.art.matrix.file)
  assert.equal(g.name,row.name)
  assert.equal(g.id,row.artSourceKey??row.id)
  assert.deepEqual(g.palette,level.palette)
  assert.equal(new Set(g.palette).size,6)
  assert.equal(g.rows.length,level.board.height)
  assert(g.rows.every(line=>line.length===level.board.width&&/^[.0-5]+$/.test(line)))
  assert.deepEqual([...g.rows.join('')].map(c=>c==='.'?-1:+c),level.board.cells)
  const queueInfo=inspectQueue(level)
  assert.equal(queueInfo.queueSha256,row.queueSha256)
  assert.equal(queueInfo.bindingsSha256,row.bindingsSha256)
  assert.equal(digest(level.board),row.boardSha256)
  assert.equal(hash(JSON.stringify(g.rows)),row.matrixRowsSha256)
  assert.equal(digest(level.palette),row.paletteSha256)
  assert.equal(row.categoryName,names[row.category])
  if(row.stage31Adopted){
    const undo=swapped(level,swaps[n])
    assert.equal(await fingerprint(undo),row.stage31OriginalFingerprint)
    assert.deepEqual(inspectQueue(undo).bindings,queueInfo.bindings)
  }else assert.equal(row.fingerprint,row.stage31OriginalFingerprint)
  queues.push({id:row.id,order:n,levelId:level.id,...queueInfo})
  checks.push({id:row.id,order:n,protocol:level.schemaVersion,columns:level.queue.length,rows:level.rules.visibleRows,slots:5,
   balls:queue.length,colors,capacity:level.palette.map((_,c)=>queue.reduce((s,b)=>s+(b.c===c?b.n:0),0)),total,
   activations:p.bonds.activations,selected:p.bonds.selected})
  rec.push(replay(row,level,p))

 }
 const sum=(list,k)=>list.reduce((n,r)=>n+r[k],0)
 function stats(records){
  return {levels:records.length,steps:sum(records,'steps'),frames:sum(records,'frames'),peak:Math.max(...records.map(r=>r.peak)),activations:sum(records,'activations'),doublePicks:sum(records,'doublePicks'),remaining:sum(records,'remaining'),wins:records.filter(r=>r.result==='win').length}
 }
 const summary=stats(rec)
 assert.equal(counts.archivedTraceGroups,100)
 assert.equal(counts.archivedGamesVerified,400000)
 assert.equal(summary.steps,9583)
 assert.equal(summary.doublePicks,261)
 assert.equal(counts.sourceReferences,1135)

 return {summary,counts,labels:index.labels,categories:index.counts,subsets:{remaster:stats(rec.slice(0,125)),
   samples:stats(rec.filter(x=>x.id[0]==='S')),new45:stats(rec.filter(x=>x.id[0]==='N')),
   acceptedSwaps:stats(rec.filter(x=>chosen.includes(x.order)))},records:rec,queues,checks}
 }
