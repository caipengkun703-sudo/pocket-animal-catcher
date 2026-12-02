import {createAdService,type RewardAdapter,type RewardSignal,type Terminal} from '../../packages/economy/ad-service.mjs';
import type {AdState} from './view-model';

function abortController(){
  const listeners=new Set<()=>void>();
  const signal:RewardSignal & {aborted:boolean}={aborted:false,
    addEventListener:(_event,fn)=>{listeners.add(fn);},
    removeEventListener:(_event,fn)=>{listeners.delete(fn);}
  };
  return {signal,abort(){
    if(signal.aborted)return;
    signal.aborted=true;
    for(const fn of [...listeners])fn();
    listeners.clear();
  }};
}
let sequence=0;
export function makeReceiptId(){
  return Date.now().toString(36)+'-'+(++sequence).toString(36)+'-'+Math.random().toString(36).slice(2,13);
}

/** The simulator is selected at compile time. Only the shared service can issue a receipt or grant a reward. */
export class TestVideo implements RewardAdapter{
  readonly kind='simulated' as const;
  private respond:((state:Terminal)=>void)|null=null;
  ready=false;
  constructor(private readonly changed:(state:AdState,ready:boolean)=>void){}
  choose(result:'complete'|'close'|'fail'){
    if(result==='complete'&&!this.ready)return;
    this.respond?.(result==='complete'?'completed':result==='close'?'closed':'play-failed');
  }
  play({signal,onState}:Parameters<RewardAdapter['play']>[0]):Promise<Terminal>{
    return new Promise(resolve=>{
      let playing=false,done=false;
      let readyTimer:ReturnType<typeof setTimeout>;
      const finish=(state:Terminal)=>{
        if(done)return;done=true;
        clearTimeout(loadTimer);clearTimeout(readyTimer);
        this.respond=null;this.ready=false;signal.removeEventListener('abort',cancel);
        resolve(state==='play-failed'&&!playing?'load-failed':state);
      };
      const cancel=()=>finish('closed');
      const loadTimer=setTimeout(async()=>{
        if(done)return;
        try{
          await onState('playing');
          if(done)return;
          playing=true;this.changed('playing',false);
          readyTimer=setTimeout(()=>{if(!done){this.ready=true;this.changed('playing',true);}},4000);
        }catch{finish('load-failed');}
      },700);
      this.respond=finish;this.ready=false;
      signal.addEventListener('abort',cancel);
      if(signal.aborted)cancel();else this.changed('loading',false);
    });
  }
}
export function rewardedAds(store:Parameters<typeof createAdService>[0],adapter:RewardAdapter|null){
  return createAdService(store,adapter,{makeId:makeReceiptId,createController:abortController});
}
