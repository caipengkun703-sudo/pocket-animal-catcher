import type {Level} from '../../packages/level-format/index.js';
export interface SolverProof {status:string;verified?:boolean;path?:number[]|null}
export function createWorkerSession(readRevision:()=>string):{stop():void;start(worker:Worker,onResult:(data:any)=>void,onError:(message:string)=>void):void};
export function queueGenerationRequest(level:Level,readRevision:()=>string,generate:()=>void):{needsConfirmation:boolean;run():void};
export function exportVerifiedLevel(value:unknown,result:SolverProof|null,resultRevision:string|null,currentRevision:string):Level;
