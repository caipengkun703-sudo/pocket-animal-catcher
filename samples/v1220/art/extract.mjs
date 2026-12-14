// Extract authoritative identity, gallery and native board. Never redraw an accepted sprite.
import {prepareOfficialContent} from '../../../wechat-minigame/build.mjs'
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
const root='samples/v1220/art/',load=f=>JSON.parse(readFileSync(f,'utf8'))
const {entries,images}=await prepareOfficialContent()
const catalog=load('samples/v120/audit/baseline.json').catalog,locked=load('samples/v1210/analysis/roster.json')
for(const row of load('samples/v1220/analysis/roster.json')){
 const {id,name}=row,e=entries[row.order-1],ref=catalog[row.order-1]
 assert.equal(e.animalId,row.animalId);assert.equal(e.level.id,row.levelId)
 for(const [role,suffix] of [['collection','hd'],['silhouette','shadow']]){
 const buf=images.get(e[role])
 assert.equal(createHash('sha256').update(buf).digest('hex'),ref.art[role].sourceSHA256)
 writeFileSync(root+id+'-'+suffix+'.png',buf)
 }
 if(row.frozen){
 const orig=locked.find(x=>x.animalId===row.animalId)
 for(const ext of ['.json','.png','-large.png','-old.json','-old.png','-old-large.png'])copyFileSync('samples/v1210/art/'+orig.id+ext,root+id+ext)
 }
}
for(const row of load('samples/v1220/analysis/roster.json').filter(x=>!x.frozen)){
 const {id,name}=row,e=entries[row.order-1],{width,height,cells}=e.level.board
 const rows=Array.from({length:height},(_,i)=>cells.slice(i*width,(i+1)*width).map(c=>c<0?'.':c).join(''))
 execFileSync(process.execPath,[root+'pixel.mjs',id+'-old'],{input:JSON.stringify({id,name,palette:e.level.palette,rows})})
}
console.log('Original artwork and old matrices matched, locked sources copied.')

