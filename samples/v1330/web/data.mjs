// Compile the review manifest. Production levels are read-only and never bundled as playable levels.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {fingerprint,replayPath} from '../../../packages/analysis/index.mjs'
import {badgeForScore} from '../../../game/level-badges.mjs'

const local=fileURLToPath(new URL('../',import.meta.url))
const baseline=process.env.POCKET_BASELINE_175||'D:/AnimalCatcher/animal-catcher-175-v1.2.0-final'
const read=(p,base=local)=>JSON.parse(readFileSync(resolve(base,p),'utf8'))
const inline=b=>'data:image/png;base64,'+b.toString('base64')
export function dataFile(id,suffix=''){return read('data/'+id+suffix+'.json')}

export async function collect(smoke=false) {
 const base=read('reports/final-175.json',baseline).levels
 const names=Object.fromEntries(base.map(r=>[r.category,r.categoryName]))
 const samples=[],library=[]
 function add(row,image){
   const {id,name,category,V2,width,height,pixels,steps,balls,doublePicks,fingerprint}=row
   const badge=badgeForScore(V2)
   assert.equal(badge.label,row.label)
   const entry={id,order:row.displayOrder??row.order,name,category,categoryName:names[category],V2,badge,width,height,pixels,steps,balls,doublePicks,fp:fingerprint,image,palette:row.palette}
   library.push(entry)
   return entry
 }
 for(const row of base){
   const data=readFileSync(resolve(baseline,row.art.pixel.file))
   assert.equal(createHash('sha256').update(data).digest('hex'),row.art.pixel.sha256)
   add(row,inline(data))
 }
 for(const row of read(smoke?'partial.json':'catalog.json')){
   const level=assertLevel(dataFile(row.id)),p=dataFile(row.id,'.proof')
   assert.equal(await fingerprint(level),row.fingerprint)
   assert.equal(row.fingerprint,p.fingerprint)
   assert.equal(row.order,level.order)
   assert.equal(level.rules.slotCapacity,5)
   const {frames}=replayPath(level,p.path)
   assert.equal(frames.at(-1).status,'win')
   const proof=frames.slice(1).map(f=>[f.selected.map(b=>b.column+1),f.pressure.allocationOccupancy,f.removed,f.remainingPixels])
   assert.equal(proof.at(-1)[3],0)
   assert.equal(proof.length,row.steps)
   assert.equal(proof.filter(p=>p[0].length===2).length,row.doublePicks)
   const entry=add({...row,palette:level.palette},inline(readFileSync(resolve(local,'art/'+row.id+'.png'))))
   const {image,...meta}=entry
   samples.push({...meta,level,proof,policy:row.win.map(w=>w/100)})
 }
 assert.equal(base.length,175)
 assert.equal(new Set(library.map(r=>r.id)).size,library.length)
 if(!smoke){
   assert.equal(library.length,210)
   assert.equal(samples.length,35)
   library.forEach((r,i)=>assert.equal(r.order,i+1))
   for(const k of Object.keys(names)){
     assert.equal(library.filter(r=>r.category===k).length,30)
     assert.equal(samples.filter(r=>r.category===k).length,5)
   }
 }
 return {library,samples}
}
