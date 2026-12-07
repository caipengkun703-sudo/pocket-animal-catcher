export interface RewardSignal {
  readonly aborted:boolean;
  addEventListener(type:'abort',listener:()=>void,options?:{once:boolean}):void;
  removeEventListener(type:'abort',listener:()=>void):void;
}
export type Terminal = 'completed'|'closed'|'load-failed'|'play-failed';
export interface RewardAdapter {
  kind:'platform'|'simulated';
  unavailable?(scene:string):string|undefined;
  play(options:{scene:string;rewardId:string;signal:RewardSignal;onState:(state:'playing')=>Promise<void>}):Promise<Terminal>;
}
export function createAdService(store:{dispatch(action:any):Promise<unknown>},adapter:RewardAdapter|null,platform?:{
  makeId?:()=>string; createController?:()=>{signal:RewardSignal;abort():void};
}):{readonly busy:boolean; cancel():void; show(scene:string,session?:{id:string;revision:number}|null,requestId?:string):Promise<{status:Terminal|'rewarded'|'unavailable';message?:string;error?:string;id?:string;update?:unknown}>};
