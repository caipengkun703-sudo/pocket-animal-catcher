import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import ts from 'typescript';
import {createWorkerSession} from '../editor/src/editor-jobs.mjs';
import {createAnalysisSession} from '../editor/src/analysis-session.mjs';
import {workerErrorMessage} from '../editor/src/worker-error.mjs';

const fake=()=>({terminated:0,terminate(){this.terminated++;}});
for(const type of ['solver','analysis']){
 function begin(worker,seen,read=()=> 'draft:1'){
  const session=type==='solver'?createWorkerSession(read):createAnalysisSession(read);
  if(type==='solver')session.start(worker,assert.fail,e=>seen.push(e));
  else session.start(worker,assert.fail,assert.fail,e=>seen.push(e));
  return session;
 }
 test(`${type}: message-less Worker failure is visible and terminates exactly once`,()=>{
  const w=fake(),seen=[];begin(w,seen);w.onerror({type:'error'});w.onerror({type:'error'});
  assert.equal(seen.length,1);assert.match(seen[0],/后台任务.*失败/);assert.equal(w.terminated,1);
 });
 test(`${type}: unreadable Worker result is reported rather than leaving a running task`,()=>{
  const w=fake(),seen=[];begin(w,seen);w.onmessageerror({type:'messageerror'});
  assert.match(seen[0],/数据传输失败/);assert.equal(w.terminated,1);
 });
 test(`${type}: stale and cancelled transport errors cannot overwrite current document`,()=>{
  let revision='draft:1';const w=fake(),seen=[],session=begin(w,seen,()=>revision);
  revision='draft:2';w.onmessageerror({type:'messageerror'});w.onerror({});session.stop();
  revision='draft:1';w.onmessageerror({type:'messageerror'});assert.deepEqual(seen,[]);
 });
}
test('Worker diagnostics retain useful errors and supply a fallback for blank payloads',()=>{
 assert.equal(workerErrorMessage(Error('Network blocked')),'Network blocked');
 assert.equal(workerErrorMessage('Quota exceeded'),'Quota exceeded');
 for(const value of [undefined,null,{},'',{message:'   '}])assert.match(workerErrorMessage(value),/未提供详细原因/);
 const w=fake(),errors=[],session=createAnalysisSession(()=> 'draft:1');
 const token=session.start(w,assert.fail,assert.fail,e=>errors.push(e));
 w.onmessage({data:{token,type:'error',message:''}});assert.match(errors[0],/未提供详细原因/);
});

// Execute the real TypeScript Worker handlers in a separate JS worker thread.
// This validates message/clone transport and engine results, not browser startup.
async function runWorker(filename,payload){
 const url=new URL('../editor/src/'+filename,import.meta.url);
 const source=ts.transpileModule(readFileSync(url,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/from (['"])(\.\.?\/[^'"]+)\1/g,(_,quote,path)=>`from ${JSON.stringify(new URL(path,url).href)}`);
 const entry=`import {parentPort} from 'node:worker_threads';globalThis.self={postMessage:value=>parentPort.postMessage(value)};await import('data:text/javascript,'+encodeURIComponent(${JSON.stringify(source)}));parentPort.on('message',data=>self.onmessage({data}));`;
 const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(entry)),{type:'module'});
 try{return await new Promise((resolve,reject)=>{worker.on('error',reject);worker.on('message',m=>{if(m.type!=='progress')resolve(m);});worker.postMessage(payload);});}finally{await worker.terminate();}
}
const level=JSON.parse(readFileSync(new URL('../examples/v0237-acceptance/extended/binding-rescue.level.json',import.meta.url),'utf8'));
test('real solver Worker returns verified proof for the browser rescue fixture',async()=>{
 const response=await runWorker('solver.worker.ts',{level,budget:5000});
 assert.equal(response.type,'result',response.message);assert.equal(response.result.status,'solved');assert.equal(response.result.verified,true);assert.ok(response.result.path.length);
});
test('real analysis Worker returns a complete engine report with the matching token',async()=>{
 const response=await runWorker('analysis.worker.ts',{token:'transport-proof',level,config:{mode:'quick'}});
 assert.equal(response.type,'result',response.message);assert.equal(response.token,'transport-proof');assert.equal(response.report.status,'complete');assert.equal(response.report.replay.frames.at(-1).status,'win');
});
