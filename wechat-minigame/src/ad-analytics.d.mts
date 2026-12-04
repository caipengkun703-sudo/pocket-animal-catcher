export function videoAnalytics(storage:{get(k:string):string|undefined;set(k:string,v:string):void},development:boolean,uuid:()=>string,version?:string):{
  record(phase:string,scene:string,id:string|null,session:unknown,provider?:string):void;
  event(type:string,params?:Record<string,unknown>,session?:unknown):boolean;
  exportData(format?:string):Promise<unknown>;
};