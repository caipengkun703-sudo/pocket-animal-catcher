import {fitPage} from './layout';
import type {Rect, Viewport} from './view-model';

type Failure = {errMsg?:string;errCode?:number;errno?:number};
type Call<T = object> = {success:(value:T)=>void;fail:(error:Failure)=>void};
type Context = {canvas:HTMLCanvasElement;postMessage:(message:object)=>void};
export interface RankProbeHost {
  getDeviceInfo?():{platform?:string};
  getAppBaseInfo?():{SDKVersion?:string};
  getSystemInfoSync?():{platform?:string;SDKVersion?:string};
  getPrivacySetting?(options:Call<{needAuthorization:boolean}>):void;
  requirePrivacyAuthorize?(options:Call):void;
  getSetting?(options:Call<{authSetting:Record<string,boolean>}>):void;
  authorize?(options:Call & {scope:string}):void;
  getOpenDataContext?():Context;
}
const scope='scope.WxFriendInteraction';
declare const __FRIEND_DATA_APPROVED__:boolean;
const platformApproved=typeof __FRIEND_DATA_APPROVED__!=='undefined'&&__FRIEND_DATA_APPROVED__;
const platformBlock='此小游戏当前为单机模式，已承诺不处理个人信息。好友关系及成绩同步已关闭，需完成平台准入后再验证。';
const inside=(r:Rect,x:number,y:number)=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h;
export function formalScore(owned:readonly string[],catalog:readonly {animalId:string}[]) {
  const ids=new Set(catalog.map(a=>a.animalId));
  return new Set(owned.filter(id=>ids.has(id))).size;
}
function native<T>(method:string,call:(options:Call<T>)=>void):Promise<T>{
  return new Promise<T>((success,fail)=>call({success,fail})).catch(e=>{throw Error(method+' '+fault(e));});
}
function fault(error:Failure|unknown){
  if(typeof error==='object'&&error){
    const e=error as Failure;
    return [e.errno===undefined?'':'errno='+e.errno,e.errCode===undefined?'':'errCode='+e.errCode,e.errMsg??(error instanceof Error?error.message:String(error))].filter(Boolean).join(' ');
  }
  return String(error);
}
function lines(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number) {
  let line='';
  for(const ch of text){
    if(line && ctx.measureText(line+ch).width>width){ctx.fillText(line,x,y);y+=20;line='';}
    line+=ch;
  }
  if(line)ctx.fillText(line,x,y);
}
function action(ctx:CanvasRenderingContext2D,r:Rect,text:string) {
  ctx.fillStyle='#fff6d8';ctx.fillRect(r.x,r.y,r.w,r.h);
  ctx.strokeStyle='#c6a95d';ctx.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1);
  ctx.fillStyle='#403a2e';ctx.font='bold 14px sans-serif';ctx.textAlign='center';
  ctx.fillText(text,r.x+r.w/2,r.y+r.h/2+5);ctx.textAlign='left';
}
type ProbeAction='open'|'back'|'read'|'panel';
export class RankingProbe {
  opened=false;
  private status='ready' as 'ready'|'authorizing'|'connected'|'error';
  private note='';
  private context?:Context;
  private ticket=0;
  private foreground=true;
  private dpr=1;
  private box:Rect={x:0,y:0,w:1,h:1};
  private entry:Rect={...this.box};
  private back:Rect={...this.box};
  private consent:Rect={...this.box};
  private resizeKey='';
  private environment='';
  constructor(private host:RankProbeHost,private score:()=>number,private invalidate:()=>void){}
  get needsSharedCanvasFrames(){return platformApproved&&this.foreground&&this.status==='connected';}
  private stopContext(){
    if(this.context){
      try{this.context.postMessage({type:'hide'});}catch{/* A closed native context cannot be redrawn. */}
      this.context=undefined;
    }
    this.resizeKey='';
  }
  private post(){
    const context=this.context;
    if(!context||!this.foreground)return;
    const width=Math.max(1,Math.round(this.box.w*this.dpr)),height=Math.max(1,Math.round(this.box.h*this.dpr));
    const key=width+'x'+height;
    if(this.resizeKey!==key){
      context.canvas.width=width;context.canvas.height=height;
      context.postMessage({type:'size',width,height,dpr:this.dpr});
      this.resizeKey=key;
    }
  }
  private async connect(allowPrompt=true){
    if(!platformApproved){
      this.status='error';this.note=platformBlock;this.invalidate();return;
    }
    if(this.status==='authorizing')return;
    const ticket=++this.ticket,current=()=>ticket===this.ticket&&this.opened;
    this.stopContext();this.status='authorizing';this.invalidate();
    const host=this.host;
    try{
      if(!host.getPrivacySetting||!host.getSetting||!host.authorize||!host.getOpenDataContext)
        throw Error('当前微信不支持所需的隐私或好友接口。');
      const privacy=await native<{needAuthorization:boolean}>('getPrivacySetting',o=>host.getPrivacySetting!(o));
      if(!current())return;
      if(typeof privacy.needAuthorization!=='boolean')throw Error('getPrivacySetting 未返回隐私授权状态。');
      if(privacy.needAuthorization){
        if(!allowPrompt||!this.foreground)throw Error('隐私指引待授权。请主动点下方按钮继续。');
        if(!host.requirePrivacyAuthorize)throw Error('当前微信无法打开隐私授权。');
        await native('requirePrivacyAuthorize',o=>host.requirePrivacyAuthorize!(o));
        if(!current())return;
      }
      const setting=await native<{authSetting:Record<string,boolean>}>('getSetting',o=>host.getSetting!(o));
      if(!current())return;
      if(!setting.authSetting)throw Error('getSetting 未返回好友关系授权状态。');
      if(setting.authSetting[scope]===false)throw Error('微信朋友关系授权已关闭。可在微信小游戏设置中修改后再试。');
      if(setting.authSetting[scope]!==true){
        if(!allowPrompt||!this.foreground)throw Error('微信朋友关系尚未授权。请主动点下方按钮继续。');
        await native('authorize',o=>host.authorize!({...o,scope}));
      }
      if(!current())return;
      if(!this.foreground){this.status='ready';return;}
      this.context=host.getOpenDataContext();
      if(!this.context?.canvas||typeof this.context.postMessage!=='function')throw Error('微信未提供共享画布。');
      this.status='connected';this.beginRead();
    }catch(error){
      if(current()){this.stopContext();this.status='error';this.note=fault(error);}
    }finally{if(current())this.invalidate();}
  }
  private beginRead(){
    if(!this.foreground||!this.context)return;
    this.post();
    this.context.postMessage({type:'read',score:this.score()});
  }
  visibility(visible:boolean){
    this.foreground=visible;
    if(!platformApproved||!this.opened||!this.context)return;
    try{
      if(visible)void this.connect(false);
      else this.context.postMessage({type:'hide'});
    }catch(e){this.stopContext();this.status='error';this.note=fault(e);}
  }
  hit(x:number,y:number):ProbeAction|null{
    if(!this.opened)return inside(this.entry,x,y)?'open':null;
    if(inside(this.back,x,y))return 'back';
    if(inside(this.consent,x,y))return 'read';
    return 'panel';
  }
  act(target:ProbeAction){
    if(target==='open'){
      this.opened=true;this.note='';this.status='ready';
      if(platformApproved)try{
        const info=this.host.getAppBaseInfo?.()??this.host.getSystemInfoSync?.();
        const device=this.host.getDeviceInfo?.()??this.host.getSystemInfoSync?.();
        this.environment=[device?.platform,info?.SDKVersion&&('SDK '+info.SDKVersion)].filter(Boolean).join(' · ');
      }catch{this.environment='';}
    }else if(target==='back'){
      this.ticket++;this.stopContext();this.opened=false;this.status='ready';
    }else if(target==='read'){void this.connect();}
    this.invalidate();
  }
  draw(ctx:CanvasRenderingContext2D,v:Viewport,dpr:number){
    ctx.save();
    this.dpr=dpr;
    const frame=fitPage(v);
    this.entry={x:frame.x+10,y:frame.y+77,w:92,h:34};
    if(!this.opened){action(ctx,this.entry,'好友榜验证');ctx.restore();return;}
    ctx.fillStyle='#f5faf0';ctx.fillRect(0,0,v.width,v.height);
    const x=v.left+14,y=v.top+12,w=v.width-v.left-v.right-28,bottom=v.height-v.bottom-14;
    this.back={x,y,w:62,h:36};this.consent={x,y:bottom-44,w,h:44};
    this.box={x,y:y+125,w,h:Math.max(32,this.consent.y-(y+125)-12)};
    action(ctx,this.back,'返回');
    ctx.fillStyle='#294456';ctx.textAlign='center';ctx.font='bold 18px sans-serif';
    ctx.fillText('好友成绩验证',x+w/2,y+19);ctx.font='11px sans-serif';ctx.fillText(this.environment,x+w/2,y+36);ctx.textAlign='left';
    ctx.font='15px sans-serif';ctx.fillText('本机正式收藏　'+this.score()+' / 125',x,y+66);
    ctx.font='13px sans-serif';lines(ctx,platformApproved?'参与后向微信托管收藏数量，在微信开放数据域内查看好友成绩。':'本机收藏来自游戏存档。此验证包只展示本地状态。',x,y+91,w);
    ctx.fillStyle='#fffdf4';ctx.fillRect(this.box.x,this.box.y,this.box.w,this.box.h);
    ctx.fillStyle='#42564f';ctx.font='14px sans-serif';
    const msg=this.status==='error'?this.note:this.status==='authorizing'?'正在检查微信授权…':this.status==='connected'?'等待开放数据域绘制；如持续空白，请返回后检查平台配置。':!platformApproved?'本地功能检查：好友榜尚未开放。可查看平台条件，或返回首页继续游戏。':'尚未参与。点击下方按钮可授权并同步本机成绩。';
    lines(ctx,msg,x+9,this.box.y+25,w-18);
    if(this.status==='connected'&&this.context){
      try{this.post();ctx.drawImage(this.context.canvas,this.box.x,this.box.y,this.box.w,this.box.h);}
      catch(e){this.note=fault(e);this.status='error';this.stopContext();this.invalidate();}
    }
    action(ctx,this.consent,!platformApproved?'查看平台条件':this.status==='connected'?'刷新好友成绩':this.status==='authorizing'?'正在检查授权':'参与并同步成绩');
    ctx.restore();
  }
}
