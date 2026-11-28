// Streaming counterpart to editor-jobs, using the same revision guard plus
// complete rule/data identity. A cancelled job cannot publish queued messages.
import {workerErrorMessage} from './worker-error.mjs';
export function createAnalysisSession(readIdentity){
 let active=null,sequence=0;
 const stop=()=>{const prior=active;active=null;prior?.worker.terminate();};
 return {stop,start(worker,onProgress,onResult,onError){
  stop();const job={worker,identity:readIdentity(),token:String(++sequence)};active=job;
  const current=()=>active===job&&job.identity===readIdentity();
  worker.onmessage=event=>{if(!current()||event.data.token!==job.token)return;const data=event.data;if(data.type==='progress')onProgress(data.report);else{stop();if(data.type==='result')onResult(data.report);else onError(workerErrorMessage(data));}};
  const failed=event=>{if(current()){stop();onError(workerErrorMessage(event));}};
  worker.onerror=failed;
  worker.onmessageerror=failed;
  return job.token;
 }};
}
