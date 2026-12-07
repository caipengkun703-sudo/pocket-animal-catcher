/** Adapter contract: play({scene, rewardId, signal, onState}) -> terminal status.
 * A real SDK adapter must only return completed after its rewarded-video callback.
 * Reward persistence is owned by the store, never by an adapter.
 */
export function createAdService(store,adapter,platform={}){
  let running=null;
  return {
    get busy(){return !!running;},
    cancel(){running?.abort();},
    async show(scene,session,requestId){
      if(running)throw Error('已有广告正在播放');
      const message=adapter?.unavailable?.(scene);
      if(!adapter || message)return {status:'unavailable',message:message||'广告暂不可用，可继续游戏。'};
      const controller=platform.createController?.()??new AbortController();
      const id=requestId??('ad-'+(platform.makeId?.()??crypto.randomUUID()));
      running=controller;
      let playingPromise=null,playing=false,acceptEvents=true,abortHandler;
      try{
        await store.dispatch({type:'ad-begin',scene,id,provider:adapter.kind==='platform'?'platform':'simulated',sessionId:session?.id,expectedRevision:session?.revision});
        let terminal,error;
        if(controller.signal.aborted)terminal='closed';
        else{
          const aborted=new Promise(resolve=>{abortHandler=()=>resolve('closed');controller.signal.addEventListener('abort',abortHandler,{once:true});});
          try{
            terminal=await Promise.race([aborted,Promise.resolve().then(()=>adapter.play({scene,rewardId:id,signal:controller.signal,onState:status=>{
              if(!acceptEvents||controller.signal.aborted)return Promise.resolve();
              if(status!=='playing')return Promise.reject(Error('广告适配器状态回调无效'));
              // Multiple SDK callbacks share one in-flight transaction, rather
              // than racing a boolean that only changes after the write.
              playingPromise??=store.dispatch({type:'ad-state',id,state:'playing'}).then(()=>{playing=true;});
              return playingPromise;
            }}))]);
            if(playingPromise)await playingPromise;
            if(!['completed','closed','load-failed','play-failed'].includes(terminal)||terminal==='completed'&&!playing||terminal==='load-failed'&&playing)throw Error('广告适配器返回了不符合生命周期的状态');
          }catch(e){error=e.message;terminal=playing?'play-failed':'load-failed';}
        }
        acceptEvents=false;
        // The first terminal signal wins. A cancellation while committing an already
        // confirmed completion must not discard that earned reward.
        const state=terminal;
        await store.dispatch({type:'ad-state',id,state});
        if(state!=='completed')return {status:state,id,...(error?{error}:{})};
        const update=await store.dispatch({type:'ad-claim',id});return {status:'rewarded',id,update};
      }finally{acceptEvents=false;if(abortHandler)controller.signal.removeEventListener('abort',abortHandler);if(running===controller)running=null;}
    }
  };
}
