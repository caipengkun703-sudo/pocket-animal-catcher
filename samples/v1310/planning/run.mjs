import {spawn} from 'node:child_process'
const [n,ofs,limit,...ids]=process.argv.slice(2)
const queue=ids.length?ids:['N16','N17','N30','N34','N35','N04','N07']
async function consume(){
 while(queue.length)await new Promise((resolve,reject)=>{
  const q=spawn(process.execPath,['samples/v1310/planning/scout.mjs',queue.shift(),n,ofs],{stdio:'inherit',windowsHide:true})
  q.on('exit',k=>k?reject(Error(k)):resolve())
 })
}
await Promise.all(Array.from({length:+limit},consume))
