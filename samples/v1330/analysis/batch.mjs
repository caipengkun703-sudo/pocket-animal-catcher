// Run at repo root. Explicit IDs only. Save one selected queue and audit per ID.
// node samples/v1330/analysis/batch.mjs T01 ... T35
import {parse,lookup,folder,grade,save} from './common.mjs';
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const jobs=process.argv.slice(2);
assert(jobs.length&&new Set(jobs).size===jobs.length);
const root=folder+'/analysis/new';
mkdirSync(root,{recursive:true});
async function run(script,args){
 return new Promise((ok,fail)=>{
  let text='';
  const p=spawn(process.execPath,['samples/v1330/analysis/'+script+'.mjs',...args],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  p.stdout.on('data',x=>text+=x);p.stderr.on('data',x=>text+=x);
  p.on('error',fail);p.on('exit',code=>code===0?ok(text):fail(new Error(text.slice(-3000))));
 });
}
async function make(id){
 const row=lookup(id),{target}=row,source=folder+'/art/'+id+'.json',sha=digest(source);
 assert.equal(parse('art/'+id).name,row.name);
 if(existsSync(folder+'/data/'+id+'.stats.json')&&!process.env.REBUILD){
  console.log(id,'already measured');return;
 }
 const offset=Number(process.env.OFFSET??0);
 const profile=[null,[0,18.9,4],[21.65,29,5],[31.6,39,5],[41.5,49.5,5]][target];
 const history=[];
 let best,verified;
 for(let round=0;round<4;round++){
  const seedOffset=offset+65519*round;
  if(!process.env.USE_CURRENT || round>0){
   const rounds=[0,30,84,145,220][target];
   const output=await run('produce',[id,seedOffset,target,rounds]);
   console.log(output.trim());
  }
  const record=parse('analysis/new/'+id+'-calibration'),candidate=record.rated[0],level=parse('data/'+id);
  assert.deepEqual(candidate.queue,level.queue);
  const {estimate,m,openings,look,loss}=candidate;
  const acceptable=estimate>=profile[0]&&estimate<=profile[1]&&m.longestUnique<=profile[2]&&m.highRun<=6&&openings.ratio>=.8&&look>0&&candidate.bestRate>=.055&&m.uniqueRatio<=.415;
  const trial={round,seedOffset:record.offset,loss,estimate,longestUnique:m.longestUnique,high:m.highRun,opening:openings.ratio,look,acceptable};
  history.push(trial);
  if(!best||loss<best.loss)best={record,level,loss,candidate};
  if(!acceptable&&round<3)continue;
  if(!acceptable&&best.loss<loss){
   save('analysis/new/'+id+'-calibration',best.record);save('data/'+id,best.level);
  }
  assert.equal(sha,digest(source));
  const text=await run('verify',[id]);
  const stats=parse('data/'+id+'.stats');
  verified=stats;
  trial.V2=stats.V2;trial.fingerprint=stats.fingerprint;
  console.log(id,'measured',stats.V2,stats.label,'target',target,'streak',stats.metrics.longestUnique);
  if(grade(stats.V2)===target && stats.metrics.longestUnique<=6&&stats.metrics.highRun<=6&&stats.uniqueRatio<=.42)break;
  best=null;
 }
 assert(verified);
 assert.equal(sha,digest(source));
 save('analysis/new/'+id+'-selection',{id,artSha256:sha,history,final:verified.fingerprint});
}
const errors=[];
async function consumer(){
 while(jobs.length){
  const id=jobs.shift();
  try {await make(id);}
  catch(e){console.error(id,e.message);errors.push(id);}
 }
}
await Promise.all(Array.from({length:Math.min(jobs.length,Number(process.env.WORKERS??8))},consumer));
if(errors.length){console.error('failed',errors);process.exitCode=1;}
