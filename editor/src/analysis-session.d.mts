import type {AnalysisReport} from '../../packages/analysis/index.mjs';
type WorkerLike=Pick<Worker,'terminate'|'onmessage'|'onerror'|'onmessageerror'>;
export function createAnalysisSession<Progress=AnalysisReport,Result=AnalysisReport>(readIdentity:()=>string):{stop():void;start(worker:WorkerLike,onProgress:(report:Progress)=>void,onResult:(report:Result)=>void,onError:(message:string)=>void):string};
