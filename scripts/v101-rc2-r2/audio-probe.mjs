// Executed before the unmodified game.js. Decode and play the shipped media with Chrome.
export function installAudioProbe() {
  const events=[], live=new Map(), begin=[], end=[];
  let serial=0, peak=0, skipped=0;
  const nativeNow=Date.now;
  Date.now=()=>nativeNow()+skipped;
  const log=(event,id,path)=>events.push({ms:Math.round(performance.now()),event,id,path});
  const q=window.audioQA={
    // Only skip queued middle-turn display time. All transition, final-turn and
    // audio recovery observations use unaccelerated wall-clock/media time.
    skipTurn(){skipped+=2600;},
    events,begin,end,
    sample(){
      const players=[...live].map(([id,p])=>({id,path:p.src.split('/').at(-1),paused:p.paused,ended:p.ended,
        time:p.currentTime,volume:p.volume,bgm:p.loop,ready:p.readyState}));
      return {eventCount:events.length,live:players.length,created:serial,peak,players,
        activeMusic:players.filter(p=>p.bgm&&!p.paused&&!p.ended).length};
    },
    stalled:false,
    stall(){
      const pair=[...live].find(([,p])=>p.loop);
      if(!pair)throw Error('Expected a music object before the fault');
      q.stallId=pair[0];pair[1].pause();q.stalled=true;
      log('host-stalled',pair[0],'home.mp3');
    }
  };
  wx.onAudioInterruptionBegin=f=>begin.push(f);
  wx.onAudioInterruptionEnd=f=>end.push(f);
  wx.setInnerAudioOption=opts=>opts.success?.();
  wx.createInnerAudioContext=()=>{
    const id=++serial,p=new Audio();let path='',disposed=false;
    const isStalled=()=>q.stalled&&id===q.stallId;
    live.set(id,p);peak=Math.max(live.size,peak);
    const callbacks={};
    function hook(kind,cb){(callbacks[kind]??=[]).push(cb);}
    function fire(kind,arg){for(const cb of callbacks[kind]??[])cb(arg);}
    p.addEventListener('playing',()=>{log('playing',id,path);fire('play');});
    p.addEventListener('pause',()=>{if(!isStalled()){log('paused',id,path);fire('pause');}});
    p.addEventListener('ended',()=>{log('ended',id,path);fire('ended');});
    p.addEventListener('error',()=>{if(!disposed){log('error',id,path);fire('error',{errMsg:p.error?.message});}});
    p.addEventListener('canplay',()=>fire('ready'));
    return {
      set src(url){path=url.split('/').at(-1);p.src=new URL(url,document.baseURI);log('source',id,path);},
      set loop(v){p.loop=v;},get loop(){return p.loop;},set volume(v){p.volume=v;},get volume(){return p.volume;},
      get paused(){return isStalled()?false:p.paused;},get currentTime(){return p.currentTime;},
      set startTime(v){p.currentTime=v;},seek(v){p.currentTime=v;},
      play(){log('request',id,path);if(!disposed&&!isStalled())void p.play().catch(e=>{if(e.name!=='AbortError')log('play-rejection',id,path);});},
      pause(){p.pause();},
      stop(){log('stop',id,path);p.pause();p.currentTime=0;fire('stop');},
      destroy(){log('destroy',id,path);disposed=true;p.pause();live.delete(id);},
      onPlay:f=>hook('play',f),onPause:f=>hook('pause',f),onStop:f=>hook('stop',f),onCanplay:f=>hook('ready',f),
      onEnded:f=>hook('ended',f),onError:f=>hook('error',f)
    };
  };
}
