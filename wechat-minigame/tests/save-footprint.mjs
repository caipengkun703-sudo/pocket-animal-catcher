// Compare concrete storage keys written by two implementations during the same level-001 playthrough.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';

const [before,after='.']=process.argv.slice(2);
if(!before)throw Error('Pass the previous checkout path and optionally the current checkout path.');
const entry=JSON.parse(await readFile('campaign/v0251/stage1/levels/001.json','utf8'));
const start=1780000000000;
async function run(directory){
  const {outputFiles}=await build({stdin:{resolveDir:resolve(directory),contents:"export {OperationsSession} from './wechat-minigame/src/operations-session'; export {SaveJournal} from './wechat-minigame/src/operations-save';"},bundle:true,write:false,format:'esm',platform:'node'});
  const {OperationsSession,SaveJournal}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  let time=start,writes=0,deletions=0,serial=0,peak=0;
  const keys=new Map(),sizes=new Map();let bytes=0;
  const storage={get:k=>keys.get(k),set:(k,v)=>{
    keys.set(k,v);bytes-=sizes.get(k)??0;
    const size=Buffer.byteLength(v);sizes.set(k,size);bytes+=size;peak=Math.max(peak,bytes);writes++;
  },remove:k=>{if(keys.delete(k)){bytes-=sizes.get(k);sizes.delete(k);deletions++;}}};
  const session=new OperationsSession([entry],storage,{now:()=>time,makeId:()=>String(++serial)});
  const checked=r=>assert.equal(r.ok,true,r.message);
  checked(session.start(entry.levelId));const points=[];
  const sample=step=>points.push({step,bytes,keyCount:keys.size});
  sample(0);
  for(const [i,c] of entry.proof.path.entries()){
    time+=100;checked(session.pick(c));sample(i+1);
  }
  assert.equal(session.outcome,'win');assert.ok(session.stats.collected.includes(entry.animalId));
  const reloaded=new OperationsSession([entry],storage,{now:()=>time,makeId:()=>String(++serial)});
  assert.ok(reloaded.stats.completed.includes(entry.levelId));assert.ok(reloaded.stats.collected.includes(entry.animalId));
  const report={writes,deletions,maximumStoredValueBytes:peak,afterRestartStoredValueBytes:bytes,finalKeyCount:keys.size,points};
  const j=new SaveJournal(storage),small=j.read();
  const history=Array.from({length:5000},(_,i)=>'synthetic-imported-history-'+i+'-retained-for-storage-testing');
  const series=[];
  for(let i=0;i<6;i++){
    j.write({...small,legacyCollected:[...history,'fixture-'+i]});
    series.push({generation:i+1,bytes,keyCount:keys.size});
  }
  j.write(small);j.write(small);
  assert.deepEqual(new SaveJournal(storage).read(),small);
  report.syntheticLargeProfile={legacyIds:history.length,series,afterTwoSmallGenerations:{bytes,keyCount:keys.size}};
  return report;
}
const report={environment:'Node '+process.version+'; Map records UTF-8 bytes of actual WeChat save values, excludes key names and native metadata.',levelId:entry.levelId,moves:entry.proof.path.length,
  before:await run(before),after:await run(after)};
const output=resolve('docs/v0263/stability');await mkdir(output,{recursive:true});await writeFile(join(output,'save-footprint.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(Object.fromEntries(['before','after'].map(k=>[k,{peak:report[k].maximumStoredValueBytes,postWinRestart:report[k].afterRestartStoredValueBytes,keys:report[k].finalKeyCount}]))));
