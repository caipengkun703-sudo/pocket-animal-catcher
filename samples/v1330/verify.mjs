// Bundled read-only verifier. No scoring or solver overrides.
import {validate,hash,manifest,parse,names,inspectQueue,digest} from '../v1320/validation.mjs'
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs'
import {assertPublicationBonds} from '../../packages/visible-bonds/authoring.mjs'
import {fingerprint,replayPath} from '../../packages/analysis/index.mjs'
import {verifyProof} from '../../packages/operations/model.mjs'
import {scoreV2} from '../../packages/difficulty-v2/score.mjs'
import {badgeForScore} from '../../game/level-badges.mjs'
import {readFileSync,existsSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const root=dirname(fileURLToPath(import.meta.url))
const entries=manifest(readFileSync(join(root,'SHA256SUMS.txt')))
const raw=f=>{assert(entries.has(f),f);const b=readFileSync(join(root,f));assert.equal(hash(b),entries.get(f),f);return b}
for(const f of entries.keys())raw(f)
const json=f=>parse(raw(f)), frozen=f=>raw('frozen-175/'+f)
const old=manifest(frozen('SHA256SUMS.txt'))
assert.equal(old.size,1516)
for(const [k,v] of old)assert.equal(v,entries.get('frozen-175/'+k))
assert.equal(hash(frozen('reports/final-175.json')),'6f77d2e486c8e110801fe7600971fba4e3ac807698b20633c48de41e4f34e771')
const hist=await validate(frozen)
const b=parse(frozen('reports/final-175.json')).levels,doc=json('index.json'),ls=doc.levels
assert.equal(doc.production,false);assert.equal(ls.length,210)
for(const k of ['id','levelId','animalId','name','displayOrder','fingerprint'])assert.equal(new Set(ls.map(r=>r[k])).size,210)
const labels=rows=>[1,2,3,4].map(i=>rows.filter(r=>r.rank===i).length)
assert.deepEqual(labels(ls),[32,48,83,47]);assert.deepEqual(labels(ls.slice(175)),[7,7,14,7])
for(const [code,name] of Object.entries(names)){
 const group=ls.filter(r=>r.category===code)
 assert.equal(group.length,30);assert(group.every((r,i)=>r.categoryOrder===i+1&&r.categoryName===name))
 assert.deepEqual(labels(group.slice(-5)),[1,1,2,1])
 assert.deepEqual(doc.categories.find(c=>c.code===code),{code,name,displayOrders:group.map(r=>r.displayOrder)})
}
const roster=json('new-35/order.json')
const seeds=new Set(),records=[],risk=[]
let runs=0
for(const [i,r] of ls.entries()){
 assert.equal(i+1,r.displayOrder)
 for(const a of [r.data,r.proof,r.stats,...Object.values(r.art)])assert.equal(entries.get(a.file),a.sha256)
 if(i<175){
  const offset=ref=>({...ref,file:'frozen-175/'+ref.file}),f=b[i]
  assert.deepEqual(r,{...f,categoryOrder:r.categoryOrder,data:offset(f.data),stats:offset(f.stats),proof:offset(f.proof),art:Object.fromEntries(Object.entries(f.art).map(([k,q])=>[k,offset(q)]))})
  continue
 }
 const exp=roster[i-175]
 for(const k of ['order','id','name','animalId','levelId','category','categoryOrder'])assert.equal(r[k],exp[k])
 const m=assertLevel(json(r.data.file)),p=json(r.proof.file),s=json(r.stats.file),a=json(r.art.matrix.file)
 assert.equal(r.id,a.id);assert.equal(r.name,a.name);assert.equal(m.id,r.levelId);assert.equal(m.order,i+1);assert.equal(m.name,r.name)
 assert.equal(r.fingerprint,await fingerprint(m))
 assert.equal(p.fingerprint,r.fingerprint);assert.equal(s.fingerprint,r.fingerprint)
 assert.deepEqual(m.palette,a.palette);assert.deepEqual(r.palette,m.palette)
 assert.equal(a.rows.length,m.board.height);assert(a.rows.every(row=>row.length===m.board.width&&/^[.0-5]+$/.test(row)))
 assert.deepEqual([...a.rows.join('')].map(c=>c==='.'?-1:+c),m.board.cells)
 assert.equal(r.boardSha256,digest(m.board));assert.equal(r.queueSha256,inspectQueue(m).queueSha256)
 assert.equal(r.bindingsSha256,inspectQueue(m).bindingsSha256)
 assert.equal(new Set(a.palette).size,6)
 const balls=m.queue.flat(),colors=m.palette.map((_,c)=>m.board.cells.filter(x=>x===c).length)
 assert.deepEqual(colors,r.colors);assert(colors.every(n=>n>0));assert.deepEqual(colors,colors.map((_,c)=>balls.reduce((sum,t)=>sum+(t.c===c?t.n:0),0)))
 assert.equal(new Set(balls.map(t=>t.id)).size,balls.length)
 assert.equal(balls.length,r.balls);assert(balls.every(t=>t.n>0&&t.n<=12))
 assert.equal(m.queue.length,4);assert.equal(m.rules.queueColumns,4);assert.equal(m.rules.slotCapacity,5);assert.equal(m.rules.visibleRows,3)
 assertPublicationBonds(m)
 assert.equal(p.capacity,5);for(const k of ['ad','rescue','usesTools'])assert.equal(p[k],false)
 assert(await verifyProof({level:m,proof:p}))
 const {frames}=replayPath(m,p.path),last=frames.at(-1)
 assert.deepEqual(JSON.parse(JSON.stringify(frames)),p.frames)
 assert.equal(last.status,'win');assert.equal(last.remainingPixels,0)
 assert.equal(frames[0].remainingPixels,r.pixels)
 assert.equal(p.steps,r.steps);assert.equal(p.steps,p.path.length);assert.equal(p.steps+r.doublePicks,r.balls)
 const peak=Math.max(...frames.map(f=>f.pressure.allocationOccupancy))
 assert.equal(peak,p.peak);assert(peak<=5)
 assert.equal(r.pairs,p.bonds.activations.length)
 assert.equal(p.bonds.selected.length,r.doublePicks)
 assert.equal(r.doublePicks,frames.filter(f=>f.selected.length===2).length)
 assert.equal(r.pairs,r.doublePicks)
 for(const {positions:[[x,y],[u,v]]} of p.bonds.activations)assert(Math.abs(x-u)===1&&Math.abs(y-v)===1&&y+v===1)
 for(const t of p.bonds.selected)assert(t.freeBefore>=2)
 const strategies=['random','release-slots','remove-pixels','lookahead'],wins=[0,0,0,0]
 assert.deepEqual(s.groups.map(g=>g.group),['A','B'])
 assert.equal(r.V1,s.scoring.value)
 const stem='new-35/analysis/new/'+r.id+'-'
 assert.equal(json(stem+'selection.json').final,r.fingerprint)
 for(const g of s.groups){
  const f=stem+g.group+'.json',info=json(f),gz=raw(f+'.gz'),log=parse(gunzipSync(gz))
  assert.equal(hash(gz),g.traceSha256);assert.equal(info.traceSha256,hash(gz));assert.equal(r.fingerprint,info.fingerprint)
  assert.equal(g.scoreV2,scoreV2(info.evidence).value);assert.equal(log.seed,g.seed);assert.equal(info.seed,g.seed)
  assert(!seeds.has(g.seed));seeds.add(g.seed)
  assert.equal(log.id,m.id);assert.equal(log.fingerprint,r.fingerprint);assert.equal(log.group,g.group)
  assert.deepEqual(log.strategies,strategies);assert.equal(log.traces.length,4)
  for(const [j,ts] of log.traces.entries()){
   const policy=g.policies[j];assert.equal(policy.strategy,strategies[j]);assert.equal(policy.runs,1000)
   assert.equal(ts.length,1000);assert.equal(policy.wins,ts.filter(t=>!t.remaining).length)
   assert(ts.every(t=>/^[0123]+$/.test(t.path)&&t.path.length===t.steps&&(!t.remaining)===(t.failure==='none')))
   for(const k of ['steps','pressure','remaining','pairs'])assert.equal(ts.reduce((n,t)=>n+t[k],0),policy.totals[k])
   runs+=ts.length;wins[j]+=policy.wins
  }
 }
 assert.deepEqual(wins.map(v=>v/20),r.win);assert.equal(r.watch,Math.max(...r.win)<5)
 if(r.watch)risk.push(r.displayOrder)
 assert.equal(r.V2,(s.groups[0].scoreV2+s.groups[1].scoreV2)/2)
 const badge=badgeForScore(r.V2);assert.equal(r.rank,badge.rank);assert.equal(r.label,badge.label)
 const paths=json('new-35/paths/results/'+r.id+'.json')
 assert.deepEqual(r.decisions,paths.summary);assert.equal(r.decisions.steps,p.steps)
 assert.equal(r.decisions.fingerprint,r.fingerprint);assert.equal(r.decisions.pairs,r.pairs)
 assert.equal(r.decisions.twoSafe,paths.openings.filter(x=>x.status==='solvable').length)
 assert.equal(r.decisions.twoTotal,paths.openings.length)
 assert.equal(r.decisions.recoverable,paths.turns.reduce((n,t)=>n+t.safe-1,0))
 assert.equal(r.decisions.alternatives,paths.turns.reduce((n,t)=>n+t.legal-1,0))
 records.push({id:r.id,order:r.displayOrder,name:r.name,fingerprint:r.fingerprint,steps:p.steps,frames:frames.length,peak,
  doublePicks:r.doublePicks,remaining:last.remainingPixels,result:last.status,frameSequenceSha256:hash(JSON.stringify(frames))})
}
assert.equal(runs,280000);assert.equal(seeds.size,70)
function summary(list){
 const sum=k=>list.reduce((n,r)=>n+r[k],0)
 return {wins:list.filter(r=>r.result==='win').length,steps:sum('steps'),frames:sum('frames'),doublePicks:sum('doublePicks'),remaining:sum('remaining'),peak:Math.max(...list.map(r=>r.peak))}
}
const all=[...hist.records,...records]
console.log(JSON.stringify({status:'PASS',manifestEntries:entries.size,original:hist.summary,added:summary(records),full:summary(all),bands:labels(ls),bandsNew:labels(ls.slice(175)),newSimulations:runs,newSeedGroups:seeds.size,archivedGamesReadOnly:hist.counts.archivedGamesVerified,risk,records:all},null,2))
