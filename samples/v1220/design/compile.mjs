import {readFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const b=Number(process.argv[2])
for(const {id,name,order,frozen} of JSON.parse(readFileSync('samples/v1220/analysis/roster.json','utf8'))){
 if(Math.ceil(order/25)!==b||frozen) continue
 const path='samples/v1220/design/'+['b','c','a'][order%3]+'/'+id+'.json'
 if(!existsSync(path)&&process.argv[3]==='partial')continue
 const buf=readFileSync(path),data=JSON.parse(buf)
 assert(id===data.id&&name===data.name&&data.traits)
 const {rows,palette}=data
 assert(palette.length===6&&rows.every(s=>s.length===rows[0].length&&/^[.0-5]+$/.test(s)))
 const bins=palette.map((_,i)=>rows.join('').split(i).length-1)
 assert(Math.min(...bins)>0,id)
 const dest='samples/v1220/art/'+id+'.json'
 if(existsSync(dest))assert.deepEqual(data,JSON.parse(readFileSync(dest)))
 else execFileSync(process.execPath,['samples/v1220/art/pixel.mjs',id],{input:buf})
 console.log(id,name,bins.reduce((x,y)=>x+y),Math.min(...bins))
}
