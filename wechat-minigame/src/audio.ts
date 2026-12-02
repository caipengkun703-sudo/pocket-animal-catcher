export type SoundEvent = 'tap' | 'capture' | 'full' | 'win' | 'lose' | 'unlock' | 'tool';
export type MusicScene = 'home' | 'battle';
export interface LocalMusicPlayer {
  src:string; loop:boolean; volume:number; play():void; pause():void; destroy():void;
  onError?(cb:(error:unknown)=>void):void;
}
interface AudioPlatform {
  createWebAudioContext?:()=>AudioContext;
  createInnerAudioContext?:()=>LocalMusicPlayer;
}
type Note = [from: number, to: number, duration: number, gain: number, wave: OscillatorType, delay?: number];

// Pitches and envelopes follow the web game's existing feedback cues.
const score: Record<SoundEvent, Note[]> = {
  tap: [[950,420,.055,.09,'triangle']],
  capture: [[410,1200,.15,.035,'sine']],
  full: [[260,90,.13,.15,'triangle'],[660,880,.13,.075,'sine',.06]],
  win: [523,659,784,1047].map((f,i)=>[f,f,.26,.09,'sine',i*.105]),
  lose: [[330,110,.30,.08,'triangle']],
  unlock: [880,1175,1480].map((f,i)=>[f,f,.17,.06,'sine',.46+i*.08]),
  tool: [[180,780,.19,.08,'triangle']],
};
const interval: Partial<Record<SoundEvent,number>> = {tap:.055,capture:.130,full:.115,tool:.110};

export class GameAudio {
  enabled = true;
  musicEnabled = true;
  private hidden = false;
  private unlocked=false;
  private scene:MusicScene='home';
  private music?:LocalMusicPlayer;
  private musicRequested=false;
  private readonly platform:AudioPlatform;
  private context?: AudioContext;
  private readonly active = new Set<OscillatorNode>();
  private readonly last = new Map<SoundEvent,number>();

  constructor(wx:AudioPlatform) { this.platform=wx; }

  private syncMusic():void {
    try {
      if(this.hidden||!this.musicEnabled||!this.unlocked){
        if(this.musicRequested)this.music?.pause();
        this.musicRequested=false;return;
      }
      if(this.musicRequested)return;
      if(!this.music){
        const player=this.platform.createInnerAudioContext?.();
        if(!player)return;
        this.music=player;player.loop=true;player.volume=this.scene==='home'?.24:.28;
        player.onError?.(()=>{
          // A host interruption can be retried on the next foreground gesture.
          if(this.music===player)this.musicRequested=false;
        });
        player.src='assets/audio/'+this.scene+'.mp3';
      }
      this.musicRequested=true;this.music.play();
    }catch{this.musicRequested=false;}
  }

  unlock():void {this.unlocked=true;this.syncMusic();}
  setScene(scene:MusicScene):void {
    if(this.scene===scene)return;
    this.scene=scene;
    const old=this.music;this.music=undefined;this.musicRequested=false;
    try{old?.destroy();}catch{/* Already released by the audio host. */}
    this.syncMusic();
  }
  setMusicEnabled(enabled:boolean):void {this.musicEnabled=enabled;this.syncMusic();}

  play(event: SoundEvent): void {
    if(!this.enabled || this.hidden)return;
    try{
      const ctx=this.context ?? (this.context=this.platform.createWebAudioContext?.());
      if(!ctx)return;
      if(ctx.state==='suspended')void Promise.resolve(ctx.resume()).catch(()=>{});
      const now=ctx.currentTime;
      if(now-(this.last.get(event)??-Infinity)<(interval[event]??0))return;
      this.last.set(event,now);
      for(const [from,to,duration,volume,wave,delay=0] of score[event]){
        if(this.active.size>=12)break;
        const voice=ctx.createOscillator(), gain=ctx.createGain(), t=now+delay;
        voice.type=wave;
        voice.frequency.setValueAtTime(from,t);
        voice.frequency.exponentialRampToValueAtTime(to,t+duration);
        gain.gain.setValueAtTime(.0001,t);
        gain.gain.exponentialRampToValueAtTime(volume*.65,t+.009);
        gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
        voice.connect(gain);gain.connect(ctx.destination);
        voice.onended=()=>{this.active.delete(voice);voice.disconnect();gain.disconnect();};
        voice.start(t);voice.stop(t+duration+.015);
        this.active.add(voice);
      }
    }catch{/* Some hosts disable WebAudio. The same tap still reaches the game. */}
  }

  private silence(): void {
    for(const voice of this.active){try{voice.stop();}catch{/* already ended */}}
    this.active.clear();
    this.last.clear();
    try{
      if(this.context?.state==='running')void Promise.resolve(this.context.suspend()).catch(()=>{});
    }catch{/* platform audio is optional */}
  }

  setEnabled(on: boolean): void { this.enabled=on;if(!on)this.silence(); }
  hide(): void { this.hidden=true;this.syncMusic();this.silence(); }
  show(): void { this.hidden=false;this.syncMusic(); }
}
