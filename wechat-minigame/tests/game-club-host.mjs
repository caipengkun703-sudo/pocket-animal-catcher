export function installClubProbe(){
  const state=window.clubProbe={created:0,visible:false,musicPlays:0,musicPauses:0,effectPlays:0,events:[]};
  wx.onAudioInterruptionBegin=f=>{state.interrupt=f;};
  state.playing={music:0,effects:0};
  const playMedia=HTMLMediaElement.prototype.play,observed=new WeakSet();
  HTMLMediaElement.prototype.play=function(){
    if(!observed.has(this)){
      observed.add(this);
      this.addEventListener('playing',()=>{state.playing[this.src.endsWith('/home.mp3')?'music':'effects']++;});
    }
    return playMedia.call(this);
  };
  const audio=wx.createInnerAudioContext.bind(wx);
  wx.createInnerAudioContext=()=>{
    const player=audio();let path='';
    const src=Object.getOwnPropertyDescriptor(player,'src').set;
    Object.defineProperty(player,'src',{set(value){path=value;src.call(player,value);}});
    const play=player.play,pause=player.pause;
    player.play=()=>{if(path.endsWith('home.mp3'))state.musicPlays++;else state.effectPlays++;play();};
    player.pause=()=>{if(path.endsWith('home.mp3'))state.musicPauses++;pause();};
    return player;
  };
  wx.createGameClubButton=options=>{
    state.created++;state.style=options.style;
    const icon=document.createElement('img');icon.src=options.image;
    icon.alt='游戏圈';icon.style.position='fixed';document.body.append(icon);
    const update=r=>Object.assign(icon.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    update(options.style);
    return {style:new Proxy(options.style,{set(obj,key,value){obj[key]=value;update(obj);return true;}}),onTap(f){state.tap=f;icon.onclick=f;},
      show(){state.visible=true;icon.hidden=false;state.events.push('show');},
      hide(){state.visible=false;icon.hidden=true;state.events.push('hide');},
      destroy(){state.visible=false;icon.remove();state.events.push('destroy');}};
  };
}
