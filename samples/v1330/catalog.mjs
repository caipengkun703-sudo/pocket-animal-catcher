// Cross-check all trial artefacts against the frozen source and accepted scoring functions.
import assert from 'node:assert/strict'
import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs'
import {badgeForScore} from '../../game/level-badges.mjs'
import {fingerprint,replayPath} from '../../packages/analysis/index.mjs'
import {scoreV2} from '../../packages/difficulty-v2/score.mjs'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read=p=>JSON.parse(readFileSync(p,'utf8')), sha=b=>createHash('sha256').update(b).digest('hex')
const test=process.argv.includes('--partial')
const catalog=[],keys=['random','release-slots','remove-pixels','lookahead'],seeds=new Set()
let verifiedRuns=0
for(const row of read('order.json')){
 const {id,sample,order,name,levelId}=row, root=sample?'../v120/':'',f=root+'data/'+id
 const marker='analysis/new/'+id+'-selection.json'
 if(test&&!existsSync(marker))continue
 const m=assertLevel(read(f+'.json')),p=read(f+'.proof.json'),s=read(f+'.stats.json'),a=read(root+'art/'+id+'.json')
 assert.equal(sample,false)
 const fp=await fingerprint(m)
 const selected=read(marker)
 if(test&&(selected.final!==fp||s.fingerprint!==fp||p.fingerprint!==fp))continue
 assert.equal(selected.final,fp)
 assert.equal(m.name,name);assert.equal(m.id,levelId)
 assert.equal(a.name,name);assert.equal(a.id,id);assert.equal(s.fingerprint,fp);assert.equal(p.fingerprint,fp)
 assert.equal(m.rules.slotCapacity,5);assert.equal(m.rules.visibleRows,3);assert.equal(m.rules.queueColumns,4)
 assert.equal(m.order,sample?Number(id.slice(1)):order)
 assert.equal(p.capacity,5);assert(!p.ad&&!p.rescue&&!p.usesTools)
 const {frames}=replayPath(m,p.path)
 assert(frames.every(f=>f.pressure.allocationOccupancy<=5))
 assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0);assert.equal(p.steps,p.path.length)
 assert.equal(a.rows.length,m.board.height);assert(a.rows.every(r=>r.length===m.board.width))
 assert.deepEqual(a.rows.join('').split('').map(c=>c==='.'?-1:Number(c)),m.board.cells)
 assert.deepEqual(m.palette,a.palette)
 const queue=m.queue.flat()
 assert.equal(new Set(queue.map(b=>b.id)).size,queue.length)
 const colors=m.palette.map((_,i)=>m.board.cells.filter(c=>c===i).length)
 assert.equal(colors.length,6);assert(colors.every(c=>c>0))
 assert.deepEqual(colors,colors.map((_,i)=>queue.reduce((sum,b)=>sum+(b.c===i?b.n:0),0)))
 assert.equal(p.bonds.selected.length,p.bonds.activations.length);assert.equal(s.pairs,p.bonds.selected.length)
 assert.equal(queue.length,s.balls);assert.equal(p.steps+p.bonds.selected.length,s.balls)
 for(const t of p.bonds.activations){
  const [[x,y],[X,Y]]=t.positions
  assert(Math.abs(x-X)===1&&Math.abs(y-Y)===1&&y+Y===1)
 }
 assert(p.bonds.selected.every(b=>b.freeBefore>=2))
 assert.equal(s.groups.length,2);assert.notEqual(s.groups[0].seed,s.groups[1].seed)
 for(const g of s.groups){
   assert(g.group==='A'||g.group==='B')
   const b=readFileSync('analysis/new/'+id+'-'+g.group+'.json.gz')
   assert.equal(sha(b),g.traceSha256)
   const log=JSON.parse(gunzipSync(b)),result=read('analysis/new/'+id+'-'+g.group+'.json')
   assert.equal(scoreV2(result.evidence).value,g.scoreV2);assert.equal(log.seed,g.seed);assert(!seeds.has(g.seed));seeds.add(g.seed)
   assert.equal(log.fingerprint,fp);assert.equal(log.id,levelId);assert.equal(log.traces.length,4)
   for(const [j,list] of log.traces.entries()){
     assert.equal(list.length,1000)
     const pol=g.policies[j];assert.equal(pol.strategy,keys[j])
     assert(list.every(t=>/^[0123]+$/.test(t.path)&&t.steps===t.path.length&&((!t.remaining)===(t.failure==='none'))))
     assert.equal(pol.wins,list.filter(t=>!t.remaining).length)
     for(const k of ['steps','pressure','remaining','pairs']) assert.equal(list.reduce((n,t)=>n+t[k],0),pol.totals[k])
     verifiedRuns+=list.length
   }
 }
 const V2=(s.groups[0].scoreV2+s.groups[1].scoreV2)/2,badge=badgeForScore(V2)
 const win=keys.map((k,j)=>{
   const runs=s.groups.map(g=>g.policies.find(p=>p.strategy===k));assert(runs.every(p=>p.runs===1000))
   const wins=runs[0].wins+runs[1].wins
   assert.equal(wins,s.policies[j].wins);return wins/20
 })
 catalog.push({...row,fingerprint:fp,internalOrder:m.order,V1:s.scoring.value,V2,rank:badge.rank,label:badge.label,badge,
   width:m.board.width,height:m.board.height,colors,pixels:frames[0].remainingPixels,balls:queue.length,
   win,steps:p.steps,pairs:s.pairs,doublePicks:p.bonds.selected.length,pressure:+(s.pressure.averageOccupancy*100).toFixed(2),
   highRun:s.pressure.longestHighPressureRun,uniqueRun:s.metrics.longestUnique,watch:Math.max(...win)<5,traits:a.traits??'',seeds:s.groups.map(g=>g.seed),groupV2:s.groups.map(g=>g.scoreV2)})
}
if(!test){assert.equal(catalog.length,35);assert.equal(verifiedRuns,280000)}
console.log({verifiedRuns,levels:catalog.length,tags:[1,2,3,4].map(i=>catalog.filter(r=>r.rank===i).length),deviations:catalog.filter(r=>r.rank!==r.target).map(r=>r.id)})
writeFileSync(test?'partial.json':'catalog.json',JSON.stringify(catalog,null,2)+'\n')
