import type {RankProbeHost} from './ranking-probe';
import type {RankingState} from './ranking-view';

declare const __RANK_RELEASE__:boolean;
const releaseBuild=typeof __RANK_RELEASE__!=='undefined' && __RANK_RELEASE__;
type Domain=ReturnType<NonNullable<RankProbeHost['getOpenDataContext']>>;
type StatusChange={isConnected:boolean};
export interface FriendRankHost extends RankProbeHost {
  getAccountInfoSync?():{miniProgram?:{envVersion?:string;appId?:string;version?:string}};
  getNetworkType?(o:{success:(r:{networkType:string})=>void;fail:(e:unknown)=>void}):void;
  onNetworkStatusChange?(cb:(event:StatusChange)=>void):void;
  offNetworkStatusChange?(cb:(event:StatusChange)=>void):void;
}
type LocalStore={get(key:string):string|undefined;set(key:string,value:string):void};
type RankingMode='off'|'review'|'release';
const STORE='animal-catcher.wechat.friend-ranking.v1';
const SCOPE='scope.WxFriendInteraction';

export function rankingChannelAllowed(mode:RankingMode,host:FriendRankHost){
  if(mode==='off')return false;
  if(mode==='release')return true;
  try{
    const env=host.getAccountInfoSync?.()?.miniProgram?.envVersion;
    return env==='develop'||env==='trial';
  }catch{return false;}
}
class RankingError extends Error {
  constructor(readonly state:RankingState,message:string){super(message);}
}
function failure(method:string,data:unknown) {
  const e=(data||{}) as {errno?:number;errCode?:number;errMsg?:string;message?:string};
  const label=[method,e.errno===undefined?'':'errno='+e.errno,e.errCode===undefined?'':'errCode='+e.errCode,e.errMsg||e.message||String(data)].filter(Boolean).join(' ');
  const reason=String(e.errMsg||e.message||'');
  const state=/network|offline|disconnect|timeout/i.test(reason)?'network'
    :/cancel|deny|denied|refuse|auth deny/i.test(reason)?'denied'
    :/not support|scope.*invalid|not declare|not allowed|no permission|not in.*list/i.test(reason)?'unavailable':'error';
  return new RankingError(state,label);
}
function api<T>(method:string,run:(o:{success:(r:T)=>void;fail:(e:unknown)=>void})=>void){
  const prompt=method==='requirePrivacyAuthorize'||method==='authorize';
  let timer:ReturnType<typeof setTimeout>;
  return new Promise<T>((success,fail)=>{
    timer=setTimeout(()=>fail({errMsg:'等待微信响应超时，请返回或重试。'}),prompt?60000:10000);
    run({success,fail});
  }).finally(()=>clearTimeout(timer)).catch(e=>{throw failure(method,e);});
}

export class FriendRanking {
  opened=false;
  state:RankingState='idle';
  message='';
  private opted=false;
  private desired=0;
  private historical=0;
  private preference:Record<string,unknown>={};
  private readonly limit:125|210;
  private lastScore:number|undefined;
  private serial=0;
  private request=0;
  private foreground=true;
  private online=true;
  private listening=false;
  private context?:Domain;
  private size={width:0,height:0,dpr:1};
  private frameKey='';
  private busy=false;
  private trace:string[]=[];
  private note(line:string){
    if(releaseBuild||!this.diagnostic)return;
    this.trace.push(new Date().toISOString().slice(11,23)+' UTC '+line);
    if(this.trace.length>48)this.trace.shift();
  }
  diagnosticText(){
    if(releaseBuild)return '';
    const account=this.host.getAccountInfoSync?.()?.miniProgram;
    const info=this.host.getAppBaseInfo?.()??this.host.getSystemInfoSync?.();
    const platform=this.host.getDeviceInfo?.()?.platform??this.host.getSystemInfoSync?.()?.platform;
    return ['RANK-1026-R1',account?.appId,account?.envVersion,'版本 '+(account?.version||'未提供'),
      '微信 '+((info as {version?:string})?.version||'未知')+' SDK '+(info?.SDKVersion||'未知')+' '+(platform||'未知'),
      ...this.trace].filter(Boolean).join('\n');
  }
  showDomainDiagnostics(){
    if(!releaseBuild&&this.needsSharedCanvasFrames&&this.diagnostic)this.emit('diagnostics');
  }
  private requestedHere=false;
  private lastRefresh=-Infinity;
  constructor(private host:FriendRankHost,private storage:LocalStore,private score:()=>number,private invalidate:()=>void,private now:()=>number=Date.now,private diagnostic=false,total=125,private launchEnv?:'develop'|'trial'|'release'){
    this.limit=total===210?210:125;
    try{
      const saved=JSON.parse(storage.get(STORE)||'null');
      if(saved&&typeof saved==='object'&&!Array.isArray(saved))this.preference=saved;
      this.opted=saved?.participating===true;
      if(this.opted){
        // A pending count is never evidence of an unlock or permission to upload that count.
        const valid=Number.isInteger(saved.desired)&&saved.desired>=0&&saved.desired<=210;
        if(valid)this.historical=saved.desired;
        this.desired=valid&&saved.desired<=this.limit?saved.desired:this.score();
      }
    }catch{/* An unavailable social preference never affects the game store. */}
  }
  get sharedCanvas(){return this.state==='shared'?this.context?.canvas:undefined;}
  get needsSharedCanvasFrames(){return this.opened&&this.foreground&&!!this.sharedCanvas;}
  private renderState(state:RankingState,text=''){
    this.state=state;
    // Production uses localized status text. Native errors can contain raw SDK details.
    this.message=releaseBuild?'':text;
    if(this.opened&&this.foreground)this.invalidate();
  }
  private saveDesired(){
    if(!this.opted)return;
    try{
      this.historical=Math.max(this.historical,this.desired);
      this.storage.set(STORE,JSON.stringify({...this.preference,participating:true,desired:this.historical}));
    }catch{/* Recover the desired count from durable official collections next time. */}
  }
  private watchNetwork(){
    if(this.listening||!this.host.onNetworkStatusChange)return;
    try{this.host.onNetworkStatusChange(this.onNetwork);this.listening=true;}catch{/* Opening the board checks connectivity. */}
  }
  private onNetwork=(event:StatusChange)=>{
    if(!this.foreground||this.online===event.isConnected)return;
    this.online=event.isConnected;
    if(!this.online){this.disconnect();this.renderState('network','网络连接异常，请稍后重试。');return;}
    if(this.opted||this.opened&&this.requestedHere)void this.connect(false);
    else if(this.opened)this.renderState('idle');
  };
  private emit(type:string,values:object={}){
    const catalog=this.limit===210&&(type==='show'||type==='sync')?{catalogTotal:this.limit,...(this.launchEnv?{launchEnv:this.launchEnv}:{})}:{};
    this.context?.postMessage({channel:'friend-ranking-v1',type,...catalog,...(!releaseBuild&&this.diagnostic&&(type==='show'||type==='sync')?{reviewDiagnostics:true}:{}),...values});
  }
  private disconnect(){
    ++this.serial;this.busy=false;this.lastScore=undefined;this.frameKey='';
    try{this.emit('suspend');}catch{/* The native domain may already have been destroyed. */}
    this.context=undefined;
  }
  open(){
    // Cancel a previous background check so opening always requests a fresh list.
    this.disconnect();this.opened=true;this.requestedHere=false;this.lastRefresh=-Infinity;this.watchNetwork();
    this.renderState('idle');
    if(this.opted)void this.connect(false);
  }
  close(){
    this.opened=false;this.requestedHere=false;this.disconnect();this.renderState('idle');
    if(!this.opted&&this.listening&&this.host.offNetworkStatusChange){
      try{this.host.offNetworkStatusChange(this.onNetwork);this.listening=false;}catch{/* The existing callback remains inert. */}
    }
  }
  visibility(visible:boolean){
    if(this.foreground===visible)return;
    this.foreground=visible;
    if(!visible){this.disconnect();return;}
    if(this.opted||this.opened&&this.requestedHere)void this.connect(false);else if(this.opened)this.renderState('idle');
  }
  observe(score:number){
    if(!Number.isInteger(score)||score<0||score>this.limit||!this.opted)return;
    const change=score!==this.desired;
    this.desired=score;if(change)this.saveDesired();
    if(!this.foreground||!this.online||this.busy||score===this.lastScore)return;
    if(this.opened&&!change&&this.state==='denied')return;
    this.watchNetwork();void this.connect(false);
  }
  participate(){
    if(!this.opened||this.busy||this.state==='shared'&&this.now()-this.lastRefresh<1200)return;
    this.requestedHere=true;this.lastRefresh=this.now();void this.connect(true);
  }
  resize(w:number,h:number,dpr:number){
    const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
    this.size={width,height,dpr};
    if(!this.needsSharedCanvasFrames)return;
    const key=width+'x'+height+'@'+dpr;
    if(key===this.frameKey)return;
    try{
      this.sizeCanvas();this.emit('resize',this.size);
    }catch(error){this.disconnect();this.renderState('error',failure('共享画布',error).message);}
  }
  private sizeCanvas(){
    const canvas=this.context!.canvas;
    const {width,height,dpr}=this.size;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    this.frameKey=width+'x'+height+'@'+dpr;
  }
  scroll(dy:number){
    if(!this.needsSharedCanvasFrames||!Number.isFinite(dy)||!dy)return;
    try{this.emit('scroll',{dy});}catch(error){this.disconnect();this.renderState('error',failure('postMessage',error).message);}
  }
  canvasFailed(error:unknown){this.disconnect();this.renderState('error',failure('共享画布',error).message);}
  private async connect(prompt:boolean){
    if(this.busy||!this.foreground||(!prompt&&!this.opted&&!this.requestedHere))return;
    this.busy=true;
    const ticket=++this.serial;
    const live=()=>ticket===this.serial&&this.foreground&&(this.opted||this.opened);
    if(this.opened)this.renderState('loading');
    const host=this.host;
    if(!releaseBuild)this.note(prompt?'主动参与或重试':'被动复核');
    const checked=async <T>(method:string,run:(o:{success:(r:T)=>void;fail:(e:unknown)=>void})=>void)=>{
      if(!releaseBuild)this.note(method+(method==='authorize'?' '+SCOPE:'')+' 调用');
      const value=await api<T>(method,run);
      if(releaseBuild)return value;
      const status=value as {needAuthorization?:boolean;authSetting?:Record<string,boolean>};
      const detail=method==='getPrivacySetting'?' needAuthorization='+status.needAuthorization:
        method==='getSetting'?' '+SCOPE+'='+String(status.authSetting?.[SCOPE]):'';
      if(!releaseBuild)this.note(method+' success'+detail);
      return value;
    };
    try{
      if(!host.getPrivacySetting||!host.getSetting||!host.getOpenDataContext)throw new RankingError('unavailable','当前微信缺少排行榜所需接口。');
      if(host.getNetworkType){
        const net=await checked<{networkType:string}>('getNetworkType',o=>host.getNetworkType!(o));
        if(!live())return;
        this.online=net.networkType!=='none';
      }
      if(!this.online)throw new RankingError('network','网络连接异常，请稍后重试。');
      const privacy=await checked<{needAuthorization:boolean}>('getPrivacySetting',o=>host.getPrivacySetting!(o));
      if(!live())return;
      if(typeof privacy.needAuthorization!=='boolean')throw new RankingError('unavailable','微信未返回隐私授权状态。');
      if(privacy.needAuthorization){
        if(!prompt)throw new RankingError('denied','请先阅读并同意本游戏隐私保护指引。');
        if(!host.requirePrivacyAuthorize)throw new RankingError('unavailable','当前微信无法打开隐私保护指引。');
        await checked('requirePrivacyAuthorize',o=>host.requirePrivacyAuthorize!(o));
        if(!live())return;
        const confirmed=await checked<{needAuthorization:boolean}>('getPrivacySetting',o=>host.getPrivacySetting!(o));
        if(!live())return;
        if(confirmed.needAuthorization!==false)throw new RankingError('denied','微信尚未确认隐私协议同意，请稍后重试。');
      }
      const setting=await checked<{authSetting:Record<string,boolean>}>('getSetting',o=>host.getSetting!(o));
      if(!live())return;
      if(!setting.authSetting)throw new RankingError('unavailable','微信未返回朋友关系权限状态。');
      if(setting.authSetting[SCOPE]===false)throw new RankingError('denied','微信朋友关系授权已关闭。可在小游戏设置中修改后重试。');
      if(setting.authSetting[SCOPE]!==true){
        if(!prompt)throw new RankingError('denied','请授权微信朋友关系后查看好友榜。');
        if(!host.authorize)throw new RankingError('unavailable','当前微信缺少朋友关系授权接口。');
        await checked('authorize',o=>host.authorize!({...o,scope:SCOPE}));
        if(!live())return;
      }
      const context=this.context??host.getOpenDataContext();
      if(!context?.canvas||typeof context.postMessage!=='function')throw new RankingError('unavailable','微信未提供开放数据域画布。');
      this.context=context;
      const count=this.score();
      if(!Number.isInteger(count)||count<0||count>this.limit)throw new RankingError('error','本机收藏数据暂时无法读取。');
      if(!this.opted||this.desired!==count){this.opted=true;this.desired=count;this.saveDesired();}
      const requestId=this.now().toString(36)+'-'+(++this.request);
      if(this.opened){
        this.sizeCanvas();this.emit('show',{...this.size,localCount:count,requestId});
        this.renderState('shared');
      }else if(this.lastScore!==count){
        this.emit('sync',{localCount:count,requestId});
      }
      if(!releaseBuild)this.note('已下发本机收藏 '+count+'；托管读写回调见开放域诊断');
      this.lastScore=count;
    }catch(error){
      if(!live())return;
      const e=error instanceof RankingError?error:failure('好友排行榜',error);
      if(!releaseBuild)this.note(e.message+'；本次未下发成绩');
      this.disconnect();this.renderState(e.state,e.message);
    }finally{
      if(ticket===this.serial)this.busy=false;
    }
  }
}
