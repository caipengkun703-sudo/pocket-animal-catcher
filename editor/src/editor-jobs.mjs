import {assertPublicationBonds} from '../../packages/visible-bonds/authoring.mjs';
import {playableLevel} from '../../packages/editor-model/index.js';
import {workerErrorMessage} from './worker-error.mjs';

// Both identity and document revision must match, including late error events.
export function createWorkerSession(readRevision) {
 let active=null;
 const stop=()=>{const previous=active;active=null;previous?.worker.terminate();};
 return {
  stop,
  start(worker,onResult,onError){
   stop();const job={worker,revision:readRevision()};active=job;
   const current=()=>active===job&&job.revision===readRevision();
   worker.onmessage=event=>{if(!current())return;stop();onResult(event.data);};
   const failed=event=>{if(!current())return;stop();onError(workerErrorMessage(event));};
   worker.onerror=failed;
   worker.onmessageerror=failed;
  }
 };
}

export function queueGenerationRequest(level,readRevision,generate) {
 const revision=readRevision();let used=false;
 return {
  needsConfirmation:level.queue.some(column=>column.length>0),
  run(){
   if(used)throw Error('生成请求已处理，请重新确认');
   if(revision!==readRevision())throw Error('关卡已变化，请重新确认');
   used=true;generate();
  }
 };
}

export function exportVerifiedLevel(value,result,resultRevision,currentRevision) {
 const level=playableLevel(value);
 assertPublicationBonds(level);
 if(resultRevision!==currentRevision||result?.status!=='solved'||result.verified!==true||!Array.isArray(result.path)||!result.path.length)
  throw Error('须先通过当前关卡无道具求解验证');
 return level;
}
