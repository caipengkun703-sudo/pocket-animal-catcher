// Copy reference art by identity. Old sprites come only from the signed native cell matrix.
import {prepareOfficialContent} from '../../../wechat-minigame/build.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
const {entries,images}=await prepareOfficialContent()
const catalog=JSON.parse(readFileSync('samples/v120/audit/baseline.json','utf8')).catalog
for(const [k,name] of '小鸡 奶牛 赤狐 大熊猫 狮子 长颈鹿 海豚 小丑鱼 水豚 火烈鸟'.split(' ').entries()){
 const id='R'+String(k+1).padStart(2,'0'), row=catalog.find(a=>a.name===name),e=entries[row.order-1]
 assert.equal(e.animalId,row.animalId);assert.equal(e.level.id,row.id)
 for(const [role,suffix] of [['collection','hd'],['silhouette','shadow']]){
 const buf=images.get(e[role])
 assert.equal(createHash('sha256').update(buf).digest('hex'),row.art[role].sourceSHA256)
 writeFileSync(new URL(id+'-'+suffix+'.png',import.meta.url),buf)
 }
 const {width,height,cells}=e.level.board
 const rows=Array.from({length:height},(_,i)=>cells.slice(i*width,(i+1)*width).map(c=>c<0?'.':c).join(''))
 execFileSync(process.execPath,['samples/v1210/art/pixel.mjs',id+'-old'],{input:JSON.stringify({id,name,palette:e.level.palette,rows})})
 console.log(id,name,row.animalId,row.order,row.category,e.level.id)
}
