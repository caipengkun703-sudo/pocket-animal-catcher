import type {RewardAdapter,Terminal} from '../../packages/economy/ad-service.mjs';

export type VideoUnits=Readonly<Record<string,string>>;
type VideoError={errCode?:number};
type Closed={isEnded?:boolean}|undefined;
interface Video {
  load():Promise<void>;show():Promise<void>;destroy():void;
  onError(cb:(e:VideoError)=>void):void;offError(cb:(e:VideoError)=>void):void;
  onClose(cb:(e:Closed)=>void):void;offClose(cb:(e:Closed)=>void):void;
}
export interface VideoHost {
  getAppBaseInfo?():{SDKVersion?:string};
  getSystemInfoSync?():{SDKVersion?:string};
  createRewardedVideoAd?(opts:{adUnitId:string;multiton:true}):Video;
}
const unavailable='暂无可用视频，请稍后再试。';
const failed='视频加载失败，请稍后重试。';

export function wechatVideo(host:VideoHost,units:VideoUnits,loaded:(scene:string,id:string)=>void=()=>{}){
  let supported=false;
  try{
    const version=host.getAppBaseInfo?.().SDKVersion??host.getSystemInfoSync?.().SDKVersion??'';
    const [major,minor]=version.split('.').map(Number);
    supported=!!host.createRewardedVideoAd&&(major>2||major===2&&minor>=8);
  }catch{/* Unsupported hosts can still play. */}
  let message=failed;
  let prepared:ReturnType<typeof prepare>|null=null;
  let active=false,opening=false;
  function prepare(scene:string){
    const video=host.createRewardedVideoAd!({adUnitId:units[scene],multiton:true});
    let lastError:VideoError|undefined;
    let disposed=false;
    let rejectLoad!:(error:unknown)=>void;
    let playbackError:((e:VideoError)=>void)|undefined;
    const sdkError=new Promise<never>((_,reject)=>{rejectLoad=reject;});
    const onError=(e:VideoError)=>{lastError=e;rejectLoad(e);playbackError?.(e);};
    video.onError(onError);
    const timer=setTimeout(()=>rejectLoad(Error('load timeout')),15000);
    const ready=Promise.race([sdkError,Promise.resolve().then(()=>{if(disposed)throw Error('released');return video.load();})]).finally(()=>clearTimeout(timer));
    void ready.catch(()=>{}); // Preload failures are handled when the user requests playback.
    return {video,scene,ready,watch:(listener:(e:VideoError)=>void)=>{playbackError=listener;if(lastError)listener(lastError);},
      dispose(){disposed=true;clearTimeout(timer);rejectLoad(Error('released'));video.offError(onError);video.destroy();}};
  }
  function release(){const old=prepared;prepared=null;try{old?.dispose();}catch{/* Stale native instance. */}}
  function preload(scene:string){
    if(active||!supported||!units[scene]||prepared?.scene===scene)return;
    release();
    try{prepared=prepare(scene);}catch{release();}
  }
  const adapter:RewardAdapter={
    kind:'platform',unavailable:scene=>supported&&units[scene]?undefined:unavailable,
    async play({scene,rewardId,signal,onState}){
      if(active||!supported||!units[scene])return 'load-failed';
      preload(scene);const current=prepared;
      if(!current)return 'load-failed';
      active=true;message=failed;
      const {video}=current;
      let done=false,confirmed=false,called=false,closed:{value:Closed}|null=null;
      let watchdog:ReturnType<typeof setTimeout>|undefined;
      let finish!:(s:Terminal)=>void;
      const terminal=new Promise<Terminal>(resolve=>{finish=s=>{if(!done){done=true;resolve(s);}};});
      const cancel=()=>finish('closed');
      const error=(e:VideoError)=>{message=e?.errCode===1004?unavailable:failed;finish(called?'play-failed':'load-failed');};
      const onClose=(e:Closed)=>{
        if(!called||closed||done)return;
        closed={value:e};
        if(confirmed)finish(e?.isEnded===true?'completed':'closed');
      };
      try{
        signal.addEventListener('abort',cancel);
        current.watch(error);video.onClose(onClose);
        if(signal.aborted)cancel();
        void current.ready.then(async()=>{
          if(done)return;
          loaded(scene,rewardId);
          called=true;opening=true;
          watchdog=setTimeout(()=>error({}),20000);
          await video.show();
          clearTimeout(watchdog);
          if(done)return;
          await onState('playing');
          if(done)return;
          confirmed=true;
          if(closed)finish(closed.value?.isEnded===true?'completed':'closed');
        }).catch(error);
        return await terminal;
      }finally{
        signal.removeEventListener('abort',cancel);clearTimeout(watchdog);
        try{video.offClose(onClose);}finally{release();active=false;opening=false;}
      }
    }
  };
  return {adapter,preload,discard(){if(!active)release();},get nativeOverlay(){return opening;},get failure(){return message;}};
}
