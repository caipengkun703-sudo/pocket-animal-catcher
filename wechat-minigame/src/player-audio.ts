import mix from '../music/mix-profile.json';

/** WX native playback of the actual web player's soundtrack and pre-rendered effects. */
export interface LocalPlayer {
  src:string; volume:number; loop:boolean;
  paused?:boolean; obeyMuteSwitch?:boolean; currentTime?:number; startTime?:number;
  play():void; pause():void; stop?():void; seek?(position:number):void; destroy():void;
  onPlay?(fn:()=>void):void; onPause?(fn:()=>void):void; onStop?(fn:()=>void):void;
  onCanplay?(fn:()=>void):void; onEnded?(fn:()=>void):void; onError?(fn:(error:unknown)=>void):void;
}
type AudioTrace = {ms:number; event:string; file?:string; code?:string|number};
declare const GameGlobal:Record<string,unknown>;
interface NativeAudioHost {
  getStorageSync?:(key:string)=>unknown;
  createInnerAudioContext?:()=>LocalPlayer;
  setInnerAudioOption?:(options:{obeyMuteSwitch:boolean; success?:()=>void; fail:(error:unknown)=>void})=>void;
  onAudioInterruptionBegin?:(fn:()=>void)=>void;
  onAudioInterruptionEnd?:(fn:()=>void)=>void;
}
const originalCue = {
  tap:'click', click:'click', bond:'bond', tool:'open', capture:'suck', suck:'suck',
  hit:'hit', land:'land', open:'open', close:'close', full:'full',
  win:'win', lose:'fail', fail:'fail', unlock:'unlock', warning:'warning', danger:'danger'
} as const;
export type SoundEvent = keyof typeof originalCue;
type Cue = typeof originalCue[SoundEvent];
const timing:Partial<Record<Cue,[string,number]>> = {
  click:['pick',55], bond:['pick',55], suck:['suction',130], hit:['suction',130],
  open:['shell',110], close:['shell',110], land:['shell',110], full:['complete',115]
};
const peakPerCue=10**(mix.normalization.ceilingDbTP/20);
const completionPeak=10**(mix.normalization.completionCeilingDbTP/20);
interface Voice {volume:number;peak:number;player:LocalPlayer;path:string;busy:boolean;playing:boolean;started:number;event?:SoundEvent}
export class GameAudio {
  enabled=true;
  musicEnabled=true;
  private hidden=false;
  private interrupted=false;
  private interruptedDuringOverlay=false;
  private advert=false;
  private checkAdReturn=false;
  private clubVisit:'away'|'returned'|null=null;
  private musicPosition=0;
  private resumeTimer?:ReturnType<typeof setTimeout>;
  private clubTrace?:{since:number;events:AudioTrace[]};
  clubAudioReport(){return this.clubTrace?.events.slice()??[];}
  private stopResumeCheck(){clearTimeout(this.resumeTimer);this.resumeTimer=undefined;}
  private checkResume(scope:'overlay'|'challenge'='overlay',attempt=0,previousTime=this.music?.currentTime){
    this.stopResumeCheck();
    if(!this.allowed || !this.musicEnabled || attempt>=4)return;
    this.resumeTimer=setTimeout(()=>{
      this.resumeTimer=undefined;
      if(!this.allowed || !this.musicEnabled)return;
      const p=this.music,time=p?.currentTime;
      const moving=typeof time==='number' && typeof previousTime==='number' && Math.abs(time-previousTime)>.03;
      this.record('resume-check',undefined,typeof time==='number'?Math.round(time*1000):'unavailable');
      if(moving || (time===undefined && this.musicPlaying && p?.paused!==true)){
        if(this.clubVisit==='returned')this.clubVisit=null;
        return;
      }
      if(attempt===1){
        if(scope==='challenge')this.releaseMusic();
        else this.replaceClubPlayers();
      }
      this.requestedAt=-Infinity;this.musicPlaying=false;
      this.syncMusic();this.checkResume(scope,attempt+1);
    },[320,680,1100,1600][attempt]);
  }
  private unlocked=false;
  private music?:LocalPlayer;
  private requestedAt=-Infinity;
  private musicPlaying=false;
  private readonly voices:Voice[]=[];
  private readonly last=new Map<string,number>();
  private readonly reported=new Set<string>();
  private trace?:AudioTrace[];
  private traceSince=0;
  private record(event:string,file?:string,code?:string|number){
    if(this.clubTrace && this.clubTrace.events.length<60){
      this.clubTrace.events.push({ms:this.now()-this.clubTrace.since,event,file,code});
    }
    if(!this.trace)return;
    if(this.trace.length===80)this.trace.shift();
    this.trace.push({ms:this.now()-this.traceSince,event,file,code});
  }
  constructor(private readonly host:NativeAudioHost, private readonly now:()=>number=Date.now,
    readPreference:(key:string)=>unknown=key=>host.getStorageSync?.(key)){
    try{
      if(readPreference('animal-catcher.wechat.diagnostics.audio.v1')==='on'){
        this.trace=[];this.traceSince=this.now();
        const scope=typeof GameGlobal==='undefined'?globalThis as Record<string,unknown>:GameGlobal;
        scope.__animalCatcherAudioTrace=this.trace;this.record('init');
      }
    }catch{/* Private diagnostics are optional when storage is unavailable. */}
    this.configureSession();
    try {
      host.onAudioInterruptionBegin?.(()=>{
        this.stopResumeCheck();this.record('interruption-begin');this.interrupted=true;
        this.interruptedDuringOverlay=this.hidden||this.advert;this.pauseAll();
        // Some hosts deliver the native panel's interruption after foregrounding.
        // Give hide/end a chance to arrive before retrying this specific return.
        if(this.clubVisit==='returned' && !this.hidden && !this.advert)
          this.resumeTimer=setTimeout(()=>{if(this.clubVisit==='returned'&&!this.hidden&&!this.advert)this.restoreClubAudio();},700);
      });
      host.onAudioInterruptionEnd?.(()=>{this.record('interruption-end');this.interrupted=false;this.interruptedDuringOverlay=false;
        if(this.clubVisit==='away'&&!this.hidden)this.restoreClubAudio();
        this.resumeAfterOverlay();});
    } catch(error){this.warn('session',error);}
  }
  private configureSession(){
    try{this.host.setInnerAudioOption?.({obeyMuteSwitch:false,success:()=>this.record('audio-option-ready'),fail:error=>this.warn('option',error)});}
    catch(error){this.warn('option',error);}
  }
  private warn(key:string,error:unknown){
    const code=(error as {errCode?:number}|null)?.errCode;
    this.record('error',key,code);
    if(this.reported.has(key))return;
    this.reported.add(key);
    console.warn('微信音频 '+key,error instanceof Error?error.message:error);
  }
  private get allowed(){return this.unlocked&&!this.hidden&&!this.interrupted&&!this.advert;}
  private create():LocalPlayer|undefined {
    try {
      const p=this.host.createInnerAudioContext?.();
      if(p){try{p.obeyMuteSwitch=false;}catch{/* Host-wide option is preferred on newer hosts. */}}
      return p;
    } catch(error){this.warn('create',error);return undefined;}
  }
  private syncMusic(){
    if(!this.allowed||!this.musicEnabled)return;
    if(!this.music){
      const p=this.create();
      if(!p)return;
      this.music=p;
      p.loop=true;p.volume=mix.music;
      if(this.musicPosition>0){try{p.startTime=this.musicPosition;}catch{/* Older audio hosts start at the beginning. */}this.musicPosition=0;}
      p.onPlay?.(()=>{if(this.music!==p)return;this.record('onPlay','home.mp3');this.musicPlaying=true;if(!this.allowed||!this.musicEnabled)this.pauseMusic();});
      const stopped=()=>{if(this.music!==p)return;this.musicPlaying=false;this.requestedAt=-Infinity;};
      p.onPause?.(()=>{this.record('onPause','home.mp3');stopped();});p.onStop?.(stopped);p.onEnded?.(stopped);
      p.onCanplay?.(()=>{if(this.music!==p)return;this.record('onCanplay','home.mp3');if(!this.musicPlaying)this.requestMusic(true);});
      p.onError?.(error=>{if(this.music!==p)return;stopped();this.warn('assets/audio/home.mp3',error);});
      try{p.src='assets/audio/home.mp3';}catch(error){this.warn('music source',error);this.music=undefined;try{p.destroy();}catch{}return;}
    }
    this.requestMusic(false);
  }
  private requestMusic(ready:boolean){
    const p=this.music;
    if(!p||!this.allowed||!this.musicEnabled)return;
    if(this.musicPlaying&&p.paused!==true)return;
    if(!ready&&this.now()-this.requestedAt<650)return;
    this.requestedAt=this.now();
    try{this.record('request','home.mp3');p.play();if(!p.onPlay)this.musicPlaying=p.paused!==true;}
    catch(error){this.requestedAt=-Infinity;this.warn('music play',error);}
  }
  private pauseMusic(){
    const p=this.music, wasActive=this.musicPlaying||Number.isFinite(this.requestedAt);
    this.musicPlaying=false;this.requestedAt=-Infinity;
    if(p&&wasActive){try{p.pause();}catch(error){this.warn('music pause',error);}}
  }
  /** The production webpage has a single original cue. Both screens share one native loop. */
  setScene(_scene:'home'|'battle'){}
  leaveForGameClub(){
    this.stopResumeCheck();this.clubTrace={since:this.now(),events:[]};
    this.unlocked=true;
    // A native tap can be delivered after onShow. Only WeChat lifecycle events
    // pause playback; a tap notification alone is not evidence the game is hidden.
    this.clubVisit='away';this.record('club-tap');
    this.syncMusic();
  }
  private restoreClubAudio(){
    this.clubVisit='returned';this.interrupted=false;this.interruptedDuringOverlay=false;
    this.replaceClubPlayers();this.record('club-return');
    this.syncMusic();this.checkResume();
  }
  private releaseMusic(){
    const oldMusic=this.music;
    this.music=undefined;this.musicPlaying=false;this.requestedAt=-Infinity;
    if(oldMusic){
      try{const time=oldMusic.currentTime;if(time && Number.isFinite(time))this.musicPosition=time;}catch{}
      try{oldMusic.destroy();}catch{}
    }
  }
  private replaceClubPlayers(){
    this.releaseMusic();
    for(const voice of [...this.voices])this.discard(voice);
    this.last.clear();this.configureSession();
  }
  unlock(){
    if(this.hidden)return;
    if(!this.unlocked)this.record('first touch');
    this.unlocked=true;
    // Some native panels omit the foreground or interruption-end callback. A touch
    // on the game canvas confirms the user has actually returned from that panel.
    if(this.clubVisit==='away')this.restoreClubAudio();
    if(this.clubVisit==='returned'){
      this.clubVisit=null;this.interrupted=false;
      if(!this.musicPlaying || this.music?.paused===true)this.requestedAt=-Infinity;
    }
    // A canvas gesture after a completed hide or native video confirms the player
    // has returned. An interruption that began in active gameplay still awaits its end.
    if(this.interrupted&&this.interruptedDuringOverlay&&!this.advert){
      this.interrupted=false;this.interruptedDuringOverlay=false;
      this.record('foreground-touch-after-interruption');this.configureSession();
      this.resumeAfterOverlay();
    }
    this.syncMusic();
  }
  setMusicEnabled(on:boolean){this.musicEnabled=on;if(on)this.syncMusic();else {this.stopResumeCheck();this.pauseMusic();}}
  setEnabled(on:boolean){this.enabled=on;if(!on)this.stopEffects();}
  stopVictory(){for(const v of [...this.voices])if(v.busy&&v.path.endsWith('/win.mp3')){v.busy=false;try{v.player.stop?.();}catch{}this.discard(v);}}
  beginChallenge(){
    // Keep the navigation click that initiated entry. Other effects and their
    // outstanding decoder callbacks belong to the previous challenge.
    for(const v of [...this.voices])if(!(v.busy&&v.event==='click'))this.discard(v);
    this.last.clear();
    this.syncMusic();
    this.checkResume('challenge');
  }
  private discard(voice:Voice){
    const index=this.voices.indexOf(voice);
    if(index<0)return;
    this.voices.splice(index,1);
    voice.busy=false;voice.playing=false;
    try{voice.player.destroy();}catch{}
  }
  private voiceFor(path:string,important:boolean):Voice|undefined {
    const now=this.now();
    // The longest effect is under two seconds. A lost platform end callback must not drain the pool.
    for(const v of this.voices)if(v.busy&&now-v.started>2000){try{v.player.stop?.();}catch{}v.busy=false;}
    const warm=this.voices.find(v=>!v.busy&&v.path===path);
    if(warm){try{warm.player.seek?.(0);}catch{/* Some hosts rewind automatically. */}return warm;}
    if(this.voices.length>=6){
      const oldest=(list:Voice[])=>list.reduce((a,b)=>a.started<=b.started?a:b);
      const idle=this.voices.filter(v=>!v.busy);
      if(idle.length)this.discard(oldest(idle));
      else if(important)this.discard(oldest(this.voices));
      else return;
    }
    const p=this.create();if(!p)return;
    const v:Voice={player:p,path,volume:0,peak:peakPerCue,busy:false,playing:false,started:now};
    const ended=()=>{v.busy=false;v.playing=false;};
    p.onPlay?.(()=>{if(!this.voices.includes(v))return;this.record('onPlay',path);v.playing=true;if(!v.busy||!this.enabled||!this.allowed){try{p.stop?.();}catch{}}});
    p.onCanplay?.(()=>{
      if(v.busy&&!v.playing&&this.enabled&&this.allowed&&this.now()-v.started<400){
        try{p.play();}catch(error){ended();this.warn(path,error);}
      }
    });
    p.onEnded?.(ended);p.onStop?.(ended);
    p.onError?.(error=>{if(this.voices.includes(v)){this.discard(v);this.warn(path,error);}});
    p.loop=false;p.volume=0;
    this.voices.push(v);
    try{p.src=path;}catch(error){this.discard(v);this.warn(path,error);return;}
    return v;
  }
  play(event:SoundEvent){
    if(!this.enabled||!this.allowed)return;
    const cue=originalCue[event], now=this.now(), group=timing[cue];
    if(group&&now-(this.last.get(group[0])??-Infinity)<group[1])return;
    const variant=cue==='suck'||cue==='hit'?'-'+(1+Math.floor(Math.random()*3)):'';
    const path='assets/audio/sfx/'+cue+variant+'.mp3';
    try{
      const v=this.voiceFor(path,['win','fail','unlock','full'].includes(cue));
      if(!v)return;
      if(v.busy)return;
      // Reserve headroom for overlapping effects and the unchanged stereo BGM.
      // Attenuate only if necessary. Running voices never swell when another voice ends.
      const active=this.voices.filter(voice=>voice.busy);
      const desired=mix.eventVolume[event];
      v.peak=cue==='full'?completionPeak:peakPerCue;
      const predicted=active.reduce((total,voice)=>total+voice.volume*voice.peak,desired*v.peak);
      const scale=Math.min(1,mix.effectPeakBudget/predicted);
      if(scale<1)for(const voice of active){voice.volume*=scale;voice.player.volume=voice.volume;}
      v.volume=desired*scale;v.player.volume=v.volume;
      v.busy=true;v.playing=false;v.started=now;v.event=event;
      if(group)this.last.set(group[0],now);
      this.record('request',path);v.player.play();
    } catch(error){this.warn(path,error);}
  }
  private stopEffects(){
    this.last.clear();
    for(const v of this.voices)if(v.busy){v.busy=false;try{if(v.player.stop)v.player.stop();else v.player.pause();}catch{}}
  }
  /** Drop idle decoders on host memory pressure. Active effects and the looping track keep playing. */
  trim(){for(const voice of [...this.voices])if(!voice.busy)this.discard(voice);}
  setAdvertActive(active:boolean){
    if(this.advert===active)return;
    this.advert=active;
    this.checkAdReturn=!active;
    if(active){if(this.interrupted)this.interruptedDuringOverlay=true;this.stopResumeCheck();this.pauseAll();}
    else this.resumeAfterOverlay();
  }
  private resumeAfterOverlay(){
    this.syncMusic();
    if(this.checkAdReturn&&this.allowed){
      this.checkAdReturn=false;
      this.checkResume();
    }
  }
  private pauseAll(){this.pauseMusic();this.stopEffects();}
  hide(home=false){
    if(home&&!this.clubTrace)this.clubTrace={since:this.now(),events:[]};
    this.stopResumeCheck();this.record('hide');this.hidden=true;
    if(this.interrupted)this.interruptedDuringOverlay=true;
    this.pauseAll();
  }
  show(home=false){
    const wasHidden=this.hidden;
    this.record('show');this.hidden=false;
    if(this.clubVisit==='away')this.restoreClubAudio();
    else if(wasHidden && home){
      // Native controls can consume the first gesture without notifying Canvas.
      // A fresh interruption or another hide cancels this foreground recovery.
      this.unlocked=true;
      if(this.interrupted && !this.advert){
        this.stopResumeCheck();
        this.resumeTimer=setTimeout(()=>{if(!this.hidden&&!this.advert&&this.interrupted)this.restoreClubAudio();},700);
      } else {this.syncMusic();this.checkResume();}
    }
    this.resumeAfterOverlay();
  }
}
