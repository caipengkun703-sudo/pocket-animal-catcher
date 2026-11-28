import type {AnalysisReport} from '../../packages/analysis/index.mjs';
type WorkerLike=Pick<Worker,'terminate'|'onmessage'|'onerror'|'onmessageerror'>;
export function createAnalysisSession(readIdentity:()=>string):{stop():void;start(worker:WorkerLike,onProgress:(report:AnalysisReport)=>void,onResult:(report:AnalysisReport)=>void,onError:(message:string)=>void):string};
