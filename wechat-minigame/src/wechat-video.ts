import type {RewardAdapter,Terminal} from '../../packages/economy/ad-service.mjs';

export type VideoUnits=Readonly<Record<string,string>>;
export interface NativeVideoFailure {
  kind:'no-fill'|'network'|'sdk'|'timeout';
  code?:number;
  phase:'load'|'show'|'playback';
}
type Closed={isEnded?:boolean}|undefined;
type Loaded={useFallbackSharePage?:boolean}|undefined;
type VideoError={errCode?:number;errMsg?:string;message?:string};
interface Video {
  load():Promise<void>;
  show():Promise<void>;
  destroy():void;
  onError(cb:(e:VideoError)=>void):void;
  offError(cb:(e:VideoError)=>void):void;
  onClose(cb:(e:Closed)=>void):void;
  offClose(cb:(e:Closed)=>void):void;
  onLoad?(cb:(e:Loaded)=>void):void;
  offLoad?(cb:(e:Loaded)=>void):void;
}
export interface VideoHost {
  getAppBaseInfo?():{SDKVersion?:string};
  getSystemInfoSync?():{SDKVersion?:string};
  createRewardedVideoAd?(opts:{adUnitId:string;multiton:true;disableFallbackSharePage?:true}):Video;
}
const unavailable='暂无可用视频，请稍后再试。';
const failed='视频加载失败，请稍后重试。';
const timedOut=Symbol('ad-timeout');
// This is a failure guard for a missing SDK callback, never evidence of a view.
const PLAYBACK_GUARD_MS=5*60*1000;

function sdkVersion(host:VideoHost){
  try{
    const value=host.getAppBaseInfo?.().SDKVersion;
    if(value)return value;
  }catch{/* Older libraries can still report their version through system info. */}
  try{return host.getSystemInfoSync?.().SDKVersion??'';}catch{return '';}
}

function classify(reason:unknown,phase:NativeVideoFailure['phase']):NativeVideoFailure{
  const error=reason as VideoError|undefined;
  const code=typeof error?.errCode==='number'&&Number.isSafeInteger(error.errCode)?error.errCode:undefined;
  const message=error?.errMsg??error?.message??'';
  let kind:NativeVideoFailure['kind']='sdk';
  if(code===1004)kind='no-fill';
  else if(reason===timedOut)kind='timeout';
  else if(/network|offline|disconnect|断网|网络/i.test(message))kind='network';
  return code===undefined?{kind,phase}:{kind,code,phase};
}

function cleanup(fn:()=>void){
  try{fn();}catch{/* A released native object may reject listener cleanup. */}
}

function prepareVideo(video:Video,scene:string){
  let errorState:{reason:unknown}|null=null;
  let disposed=false;
  let rejectLoad!:(reason:unknown)=>void;
  let playbackError:((reason:unknown)=>void)|undefined;
  const sdkError=new Promise<never>((_,reject)=>{rejectLoad=reject;});
  const onError=(reason:unknown)=>{
    if(disposed||errorState)return;
    errorState={reason};rejectLoad(reason);playbackError?.(reason);
  };
  const onLoad=(event:Loaded)=>{
    if(event?.useFallbackSharePage===true)onError({errCode:1004});
  };
  const timer=setTimeout(()=>onError(timedOut),15000);
  const ready=Promise.race([sdkError,Promise.resolve().then(()=>{
    if(disposed||errorState)throw errorState?.reason??Error('released');
    return video.load();
  })]).finally(()=>clearTimeout(timer));
  // A speculative preload can reject before the player's explicit watch request.
  void ready.catch(()=>{});
  function dispose(){
    if(disposed)return;
    disposed=true;playbackError=undefined;clearTimeout(timer);rejectLoad(Error('released'));
    cleanup(()=>video.offError(onError));
    cleanup(()=>video.offLoad?.(onLoad));
    cleanup(()=>video.destroy());
  }
  try{
    video.onError(onError);
    video.onLoad?.(onLoad);
  }catch(reason){dispose();throw reason;}
  return {video,scene,ready,dispose,watch(listener:(reason:unknown)=>void){
    playbackError=listener;if(errorState)listener(errorState.reason);
  }};
}

export function wechatVideo(host:VideoHost,units:VideoUnits,
  loaded:(scene:string,id:string)=>void=()=>{},
  onFailure:(scene:string,id:string,detail:NativeVideoFailure)=>void=()=>{}){
  const [major,minor,patch]=sdkVersion(host).split('.').map(Number);
  const supported=typeof host.createRewardedVideoAd==='function'&&(major>2||major===2&&minor>=8);
  const hasShareFallback=major>3||major===3&&(minor>7||minor===7&&patch>=7);
  let message=failed;
  let prepared:ReturnType<typeof prepareVideo>|null=null;
  let active=false,opening=false;
  let foreground=true;
  let watchOverlay:(()=>void)|undefined;
  function setForeground(visible:boolean){
    if(foreground===visible)return;
    foreground=visible;
    watchOverlay?.();
  }
  function release(){
    const previous=prepared;prepared=null;previous?.dispose();
  }
  function prepare(scene:string){
    if(prepared?.scene===scene)return prepared;
    release();
    // From 3.7.7 the SDK may substitute a share page for a no-fill error by default.
    const video=host.createRewardedVideoAd!({adUnitId:units[scene],multiton:true,
      ...(hasShareFallback?{disableFallbackSharePage:true as const}:{})});
    prepared=prepareVideo(video,scene);
    return prepared;
  }
  function unavailableFor(scene:string){
    return supported&&Object.prototype.hasOwnProperty.call(units,scene)&&units[scene]?undefined:unavailable;
  }
  function preload(scene:string){
    if(active||unavailableFor(scene))return;
    try{prepare(scene);}catch{/* An explicit watch can try again and receives its own result. */}
  }
  const adapter:RewardAdapter={kind:'platform',unavailable:unavailableFor,
    async play({scene,rewardId,signal,onState}){
      if(active||unavailableFor(scene))return 'load-failed';
      active=true;message=failed;
      let done=false,showCalled=false,shown=false,confirmed=false,closed:{value:Closed}|null=null;
      let watchdog:ReturnType<typeof setTimeout>|undefined;
      let finish!:(s:Terminal)=>void;
      const terminal=new Promise<Terminal>(resolve=>{
        finish=s=>{if(!done){done=true;resolve(s);}};
      });
      const cancel=()=>finish('closed');
      const error=(reason:unknown)=>{
        if(done)return;
        const detail=classify(reason,shown?'playback':showCalled?'show':'load');
        message=detail.kind==='no-fill'?unavailable:failed;
        finish(showCalled?'play-failed':'load-failed');
        try{onFailure(scene,rewardId,detail);}catch{/* Telemetry cannot change the terminal state. */}
      };
      const onClose=(event:Closed)=>{
        if(!showCalled||closed||done)return;
        closed={value:event};
        if(confirmed)finish(event?.isEnded===true?'completed':'closed');
      };
      let video:Video|undefined;
      try{
        signal.addEventListener('abort',cancel);
        if(signal.aborted){cancel();return await terminal;}
        const current=prepare(scene);
        video=current.video;
        current.watch(error);
        video.onClose(onClose);
        void current.ready.then(async()=>{
          if(done)return;
          try{loaded(scene,rewardId);}catch{/* Playback is independent of local telemetry. */}
          showCalled=true;opening=true;
          // A native overlay can outlive onHide. Do not count background time,
          // and allow a fresh foreground window for a delayed close event.
          watchOverlay=()=>{
            clearTimeout(watchdog);
            if(foreground&&!done)watchdog=setTimeout(()=>error(timedOut),shown?PLAYBACK_GUARD_MS:20000);
          };
          watchOverlay();
          await current.video.show();
          if(done)return;
          shown=true;
          watchOverlay();
          await onState('playing');
          if(done)return;
          confirmed=true;
          if(closed)finish(closed.value?.isEnded===true?'completed':'closed');
        }).catch(error);
        return await terminal;
      }catch(reason){
        error(reason);
        return await terminal;
      }finally{
        signal.removeEventListener('abort',cancel);clearTimeout(watchdog);watchOverlay=undefined;
        cleanup(()=>video?.offClose(onClose));
        release();active=false;opening=false;
      }
    }
  };
  return {adapter,preload,setForeground,discard(){if(!active)release();},get nativeOverlay(){return opening;},get failure(){return message;}};
}
