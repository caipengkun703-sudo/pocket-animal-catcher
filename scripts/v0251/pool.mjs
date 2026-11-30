import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const [job,range='1-10',workers='4',...args]=process.argv.slice(2);
if(!['baseline','optimize','evaluate'].includes(job))throw Error('Unknown task');
const ns=range.split(',').flatMap(piece=>{if(!/^\d+(?:-\d+)?$/.test(piece))throw Error('Invalid range');const [a,b=a]=piece.split('-').map(Number);if(a<1||b<a||b>100)throw Error('Invalid range');return Array.from({length:b-a+1},(_,i)=>i+a);});
const parallel=Number(workers);if(!Number.isInteger(parallel)||parallel<1||parallel>12||new Set(ns).size!==ns.length)throw Error('Invalid selection');
let cursor=0;const children=new Set();let interrupted=false;
function cancel(){interrupted=true;for(const child of children)child.kill();}
process.on('SIGINT',cancel);process.on('SIGTERM',cancel);
try{
 await Promise.all(Array.from({length:parallel},async()=>{
  while(!interrupted&&cursor<ns.length){const n=ns[cursor++],stem=String(n).padStart(3,'0');
   if(job==='baseline'&&existsSync('campaign/v0251/baseline/metrics/'+stem+'.json'))continue;
   await new Promise((ok,no)=>{const child=spawn(process.execPath,['scripts/v0251/'+job+'.mjs',String(n),...args],{stdio:'inherit'});children.add(child);
     child.on('error',no);child.on('exit',code=>{children.delete(child);code===0?ok():no(Error(job+' '+n+' exit '+code));});});
   console.log(new Date().toISOString(),job,stem,'complete');
  }
 }));
} catch(error){cancel();throw error;}
if(interrupted)process.exitCode=1;
