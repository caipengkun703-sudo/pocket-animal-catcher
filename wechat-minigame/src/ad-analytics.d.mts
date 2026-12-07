import type {AdEnvironment} from '../../packages/economy/model.mjs';
type AdContext={environment?:AdEnvironment;adUnitId?:string};
export function wechatAdContext(host:{getAccountInfoSync?():{miniProgram?:{envVersion?:string}}},development:boolean,units:Readonly<Record<string,string>>):(scene:string)=>AdContext;
export function videoAnalytics(storage:{get(k:string):string|undefined;set(k:string,v:string):void},development:boolean,uuid:()=>string,version?:string,context?:(scene:string)=>AdContext):{
  record(phase:string,scene:string,id:string|null,session:unknown,provider?:string,details?:AdContext&{errorKind?:string;errorPhase?:string;errorCode?:number}):void;
  event(type:string,params?:Record<string,unknown>,session?:unknown):boolean;
  exportData(format?:string):Promise<unknown>;
};
