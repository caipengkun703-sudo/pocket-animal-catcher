import {FriendRanking,type FriendRankHost} from './friend-ranking';
import {drawRankingEntry,drawRankingPage,rankingHomeEntry,rankingPageLayout} from './ranking-view';
import {showRankingShare} from './ranking-share';
import type {Rect,Viewport} from './view-model';

declare const __RANK_RELEASE__:boolean;
type Host=FriendRankHost&Parameters<typeof showRankingShare>[0];
type Target='diagnostics'|'open'|'back'|'read'|'share'|'scroll'|'panel';
const contains=(box:Rect,x:number,y:number)=>x>=box.x&&x<=box.x+box.w&&y>=box.y&&y<=box.y+box.h;

export class FriendRankingPage {
  private view?:Viewport;
  private dpr=1;
  private shareNotice='';
  private service:FriendRanking;
  constructor(private host:Host,storage:ConstructorParameters<typeof FriendRanking>[1],private score:()=>number,private total:number,private invalidate:()=>void,private diagnostic=false,launchEnv?:'develop'|'trial'|'release'){
    this.service=new FriendRanking(host,storage,score,invalidate,Date.now,diagnostic,total,launchEnv);
  }
  get opened(){return this.service.opened;}
  get needsSharedCanvasFrames(){return this.service.needsSharedCanvasFrames;}
  visibility(visible:boolean){this.service.visibility(visible);}
  observe(value:number){this.service.observe(value);}
  scroll(dy:number){this.service.scroll(dy);this.invalidate();}
  draw(ctx:CanvasRenderingContext2D,v:Viewport,dpr:number){
    this.view=v;this.dpr=dpr;
    if(!this.opened){drawRankingEntry(ctx,v);return;}
    const content=rankingPageLayout(v).content;
    this.service.resize(content.w,content.h,dpr);
    try{
      drawRankingPage(ctx,v,{
        state:this.service.state,diagnostic:this.diagnostic,message:this.shareNotice||(typeof __RANK_RELEASE__!=='undefined'&&__RANK_RELEASE__?'':this.service.message.match(/errno=1026|please go to mp/i)?'微信暂未确认本游戏的隐私声明。':this.service.message.match(/errno=|errCode=|:fail/i)?'授权或同步未完成，可稍后重试。':this.service.message),
        score:this.score(),total:this.total,sharedCanvas:this.service.sharedCanvas,
        canShare:typeof this.host.shareAppMessage==='function',canRetry:this.service.state!=='loading'&&this.service.state!=='shared'
      });
    }catch(e){
      if(!this.service.sharedCanvas)throw e;
      this.service.canvasFailed(e);
    }
  }
  hit(x:number,y:number):Target|null {
    const v=this.view;
    if(!v)return null;
    if(!this.opened)return contains(rankingHomeEntry(v),x,y)?'open':null;
    const l=rankingPageLayout(v);
    if((typeof __RANK_RELEASE__==='undefined'||!__RANK_RELEASE__)&&this.diagnostic&&x>=l.back.x+l.back.w&&x<l.retry.x&&y>=l.back.y&&y<l.panel.y)return 'diagnostics';
    if(contains(l.back,x,y))return 'back';
    if(contains(l.invite,x,y)&&typeof this.host.shareAppMessage==='function')return 'share';
    if(contains(l.retry,x,y)&&this.service.state!=='loading'&&this.service.state!=='shared')return 'read';
    if(this.service.state==='shared'&&contains(l.scrollRegion,x,y))return 'scroll';
    return 'panel';
  }
  act(target:string){
    this.shareNotice='';
    if((typeof __RANK_RELEASE__==='undefined'||!__RANK_RELEASE__)&&target==='diagnostics'&&this.diagnostic){
      this.service.showDomainDiagnostics();
      const data=this.service.diagnosticText();
      const native=this.host as Host&{showModal?:(o:{title:string;content:string;confirmText:string;cancelText:string;success:(r:{confirm:boolean})=>void})=>void;setClipboardData?:(o:{data:string})=>void};
      native.showModal?.({title:'排行榜诊断 R1',content:data,confirmText:'复制记录',cancelText:'关闭',success:r=>{
        if(r.confirm)native.setClipboardData?.({data});
      }});
    }else if(target==='open'&&this.view){
      const content=rankingPageLayout(this.view).content;
      this.service.resize(content.w,content.h,this.dpr);this.service.open();
    }else if(target==='back'){this.service.close();}
    else if(target==='read'){this.service.participate();}
    else if(target==='share'&&this.opened&&!showRankingShare(this.host,this.score(),this.total))this.shareNotice='微信分享暂不可用，请稍后再试。';
    this.invalidate();
  }
}
