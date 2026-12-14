import {folder,parse} from './common.mjs';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,openSync,closeSync} from 'node:fs';
const [kind,concurrency='8',low=1,high=125]=process.argv.slice(2);
const logs='node_modules/.v1220-queue';
mkdirSync(logs,{recursive:true});
const pending=parse('analysis/roster').filter(r=>!r.frozen&&r.order>=+low&&r.order<=+high&&!existsSync(folder+'/data/'+kind+'/'+r.id+'.stats.json'));
let complete=0;
async function runner(){
 while(pending.length){
   const {id}=pending.shift(),start=Date.now(),fd=openSync(logs+'/'+kind+'-'+id+'.txt','w');
   const job=spawn(process.execPath,['--max-old-space-size=2250',folder+'/analysis/verify.mjs',kind,id],{stdio:['ignore',fd,fd],windowsHide:true});
   const result=await new Promise(resolve=>job.on('close',resolve));
   closeSync(fd);
   console.log(kind,id,result,++complete,pending.length,Math.round((Date.now()-start)/1000)+'s');
 }
}
await Promise.all(Array.from({length:+concurrency},runner));
