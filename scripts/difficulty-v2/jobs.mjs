import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {reviewOriginal} from './review.mjs';
export async function runJobs(numbers,task,jobs=5,options={}){
  const result=[];let i=0;
  await Promise.all(Array.from({length:Math.min(numbers.length,jobs)},async()=>{
    while(i<numbers.length){
      const n=numbers[i++];
      const value=await new Promise((ok,no)=>{
        const w=new Worker(new URL(import.meta.url),{workerData:{n,task,options}});
        w.on('error',no);let answered=false;
        w.on('message',v=>{answered=true;ok(v);});w.on('exit',c=>{if(c||!answered)no(Error('Worker failed '+n));});
      });
      result.push(value);console.log(task,n,JSON.stringify(value));
    }
  }));
  return result;
}
if(!isMainThread){
  const {n,task,options}=workerData;
  if(task==='review')parentPort.postMessage(await reviewOriginal(n));
  else if(task==='baseline-v2')parentPort.postMessage(await (await import('./evaluate.mjs')).scoreOriginal(n));
  else if(task==='tune')parentPort.postMessage(await (await import('./optimize.mjs')).search(n,options));
  else throw Error('Unexpected task '+task);
}else if(process.argv[1]&&new URL(import.meta.url).pathname.endsWith('/'+process.argv[1].replaceAll('\\','/').split('/').at(-1))){
  const task=process.argv[2]??'review',numbers=process.argv[3]?.split(',').map(Number)??Array.from({length:100},(_,i)=>i+1);
  await runJobs(numbers,task,Number(process.env.CONTENT_JOBS??5));
}
