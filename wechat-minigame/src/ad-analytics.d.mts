export function videoAnalytics(storage:{get(k:string):string|undefined;set(k:string,v:string):void},development:boolean,uuid:()=>string):{
  record(phase:string,scene:string,id:string|null,session:unknown,provider?:string):void;
  exportData(format?:string):Promise<unknown>;
};