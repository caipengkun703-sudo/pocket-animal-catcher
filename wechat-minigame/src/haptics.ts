export type HapticEvent='BALL_SELECTED'|'BOND_SELECTED'|'PROP_USED'|'CAPTURE_START'|'CAPTURE_PULSE'|'BALL_COMPLETED'|'LEVEL_COMPLETED';
const priority:Record<HapticEvent,number>={CAPTURE_START:0,CAPTURE_PULSE:0,BALL_SELECTED:1,BOND_SELECTED:1,PROP_USED:1,BALL_COMPLETED:2,LEVEL_COMPLETED:3};
export const HAPTIC_INTERVAL=180, HAPTIC_KEY='animal-catcher.wechat.preferences.haptics.v1';
type Host={vibrateShort?:(opts:{type:'light'|'medium';fail:()=>void})=>void;getAppBaseInfo?:()=>{SDKVersion?:string};getSystemInfoSync?:()=>{SDKVersion?:string}};
type Prefs={get:(key:string)=>unknown;set:(key:string,v:string)=>void};
export class HapticService {
 enabled=true;
 private available=false;private active=false;private last=-Infinity;private queued=-1;private terminal=false;private capturing=false;
 private timer?:ReturnType<typeof setTimeout>;
 constructor(private host:Host,private prefs:Prefs,private now=Date.now){
  try{const old=prefs.get(HAPTIC_KEY);this.enabled=old!=='off'&&old!==false;}catch{}
  try{const version=host.getAppBaseInfo?.().SDKVersion??host.getSystemInfoSync?.().SDKVersion;
   const [major,minor]=(version??'').split('.').map(Number);
   this.available=typeof host.vibrateShort==='function'&&(!version||major>2||major===2&&minor>=13);
  }catch{this.available=false;}
 }
 setEnabled(value:boolean){this.prefs.set(HAPTIC_KEY,value?'on':'off');this.enabled=value;this.clear();}
 private clear(){if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined;this.queued=-1;this.capturing=false;}
 setActive(on:boolean){if(on!==this.active){this.active=on;this.clear();}}
 discardPending(){this.clear();}
 newSession(){this.clear();this.terminal=false;}
 event(e:HapticEvent){
  if(!this.enabled||!this.available||!this.active||this.terminal)return;
  if(e==='LEVEL_COMPLETED')this.terminal=true;
  this.queued=Math.max(this.queued,priority[e]);
 }
 capture(flying:boolean){
  if(flying)this.event(this.capturing?'CAPTURE_PULSE':'CAPTURE_START');
  else if(this.queued===0)this.queued=-1;
  this.capturing=flying;
 }
 flush(){
  if(this.queued<0)return;
  const dt=this.now()-this.last;
  if(dt<HAPTIC_INTERVAL){
    if(this.queued<2){this.queued=-1;return;}
    if(this.timer===undefined)this.timer=setTimeout(()=>{this.timer=undefined;this.flush();},HAPTIC_INTERVAL-Math.max(0,dt));
    return;
  }
  const rank=this.queued;this.queued=-1;this.last=this.now();
  if(this.timer!==undefined){clearTimeout(this.timer);this.timer=undefined;}
  const fail=()=>{this.available=false;this.clear();};
  try{this.host.vibrateShort?.({type:rank>=2?'medium':'light',fail});}catch{fail();}
 }
}
