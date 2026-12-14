import {folder,parse} from './common.mjs';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,openSync,closeSync} from 'node:fs';
const [concurrency='8',low=1,high=125,...specific]=process.argv.slice(2);
const logs='node_modules/.v1220-queue';
mkdirSync(logs,{recursive:true});
const refine=Number(process.env.V1220_REFINE||0);
if(refine&&(!specific.length||refine<90000))throw Error('Explicit IDs and offset >=90000 are required for a second calibration');
const pending=parse('analysis/roster').filter(r=>!r.frozen&&r.order>=+low&&r.order<=+high&&(!specific.length||specific.includes(r.id))&&(refine||!existsSync(folder+'/data/new/'+r.id+'.stats.json')));
let complete=0;
function run(file,args,fd){
 const job=spawn(process.execPath,['--max-old-space-size=1750','samples/v1220/analysis/'+file+'.mjs',...args],{stdio:['ignore',fd,fd],windowsHide:true});
 return new Promise(resolve=>job.on('close',resolve));
}
async function runner(){
 while(pending.length){
   const {id}=pending.shift(),start=Date.now(),fd=openSync(logs+'/new-'+id+'.txt','w');
   let result=refine?await run('produce',[id,refine,176,12],fd):existsSync(folder+'/data/new/'+id+'.json')?0:await run('produce',[id],fd);
   if(result!==0)result=await run('produce',[id,refine?refine+2035:2035,150,5],fd);
   console.log('queue',id,result,Math.round((Date.now()-start)/1000)+'s');
   if(result===0)result=await run('verify',['new',id],fd);
   closeSync(fd);
   console.log('new',id,result,++complete,pending.length,Math.round((Date.now()-start)/1000)+'s');
 }
}
await Promise.all(Array.from({length:+concurrency},runner));
