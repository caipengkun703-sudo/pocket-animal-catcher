import {playerDiagnostics} from './player-diagnostics';
import {art,theme,panelAction} from './rc2-theme';
import {slotRing} from './web-paint';
import {WECHAT_GAME_VERSION} from './version';
import {label, type Ctx} from './paint';
import {surface, webButton} from './web-paint';
import type {ActionTarget} from './web-front';
import type {AnimalCard, Rect, Tool, ViewAction, ViewModel} from './view-model';

const toolNames:Record<Tool,string>={undo:'撤销',extra:'增加槽位',grab:'随手拿',net:'捕捉网'};
const green='#264b31', secondary='#496344';
const box=(x:number,y:number,w:number,h:number)=>({x,y,w,h});
type Panel={c:Ctx;w:number;h:number;m:ViewModel;target:ActionTarget;viewport?:Rect;picture?:(path:string,box:Rect)=>boolean};
export class PanelScroll{
  private offset=0;
  private max=0;
  reset(){this.offset=0;}
  extent(content:number,visible:number){
    this.max=Math.max(0,content-visible);this.offset=Math.min(this.max,this.offset);return this.offset;
  }
  scroll(dy:number){
    const next=Math.max(0,Math.min(this.max,this.offset+dy));
    if(next===this.offset)return false;
    this.offset=next;return true;
  }
}

export function recoveryTime(ms:number){
  if(ms<=0)return '体力已满';
  const sec=Math.ceil(ms/1000);
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+' 后恢复 1 点';
}
export function albumCategories(cards:AnimalCard[]){
  const groups=new Map<string,{id:string;name:string;collected:number;total:number}>();
  for(const a of cards){
    const id=a.categoryId||a.category;if(!id)continue;
    const group=groups.get(id)??{id,name:a.category,collected:0,total:0};
    group.total++;if(a.collected)group.collected++;
    groups.set(id,group);
  }
  return [...groups.values()];
}
function wrapped(c:Ctx,message:string,x:number,y:number,width:number,size=14,row=20,color=secondary,align:CanvasTextAlign='left'){
  c.font='500 '+size+'px system-ui,sans-serif';
  let line='';
  for(const ch of message){
    if(line&&c.measureText(line+ch).width>width){label(c,line,x,y,size,color,500,align);line='';y+=row;}
    line+=ch;
  }
  if(line)label(c,line,x,y,size,color,500,align);
  return y+row;
}
function control(s:Panel,r:Rect,text:string,action?:ViewAction,primary=false){
  const active=!!action;
  s.c.save();if(!active)s.c.globalAlpha=.55;
  webButton(s.c,r,text,primary?'#72c749':'#fff6dd',primary?'#fff':'#6a583e',14,primary?'#409542':'#c4a26d',3,12,primary?'#559f3f':'#d2b784');
  s.c.restore();if(action)s.target(r,action);
}
function line(c:Ctx,x:number,y:number,w:number){
  c.strokeStyle='#d9e4d4';c.lineWidth=1;c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.stroke();
}
declare const __WECHAT_DEV_ADS__:boolean;
export function economyPanel(s:Panel,scroll?:PanelScroll){
  const {c,m,w,h}=s,e=m.economy;
  const headings:Partial<Record<ViewModel['screen'],string>>={
    settings:'设置',rules:'玩法说明',energy:e?.energy.value===0?'体力不足':'补充体力',
    rewards:'图鉴分类收集奖励',rescue:'还有机会！',advert:m.economy?.simulatedAds?'测试广告':'激励视频', 'exit-confirm':'退出当前挑战？'
  };
  const heights:Partial<Record<ViewModel['screen'],number>>={settings:(m.canExportAds?329:281)+(m.modalBase==='play'?42:0),rules:343,rewards:h-28,energy:280,rescue:300,advert:248,'exit-confirm':e?.rescue.chargeOnExit?158:136};
  const viewport=s.viewport??box(0,0,w,h);
  surface(c,viewport,0,'rgba(20,35,29,.80)');
  const natural=['settings','rules'].includes(m.screen)?342:m.screen==='rescue'?344:m.screen==='exit-confirm'?320:494;
  const width=Math.min(natural,w*.95),height=Math.min(h-14,heights[m.screen]??280);
  // The page sits below the WeChat capsule. Centre the modal on the screen
  // itself, constraining it to the safe page only when it would overlap an edge.
  const x=Math.max(0,Math.min(w-width,viewport.x+(viewport.w-width)/2));
  const y=Math.max(7,Math.min(h-height-7,viewport.y+(viewport.h-height)/2));
  const center=x+width/2;
  const pad=18,left=x+pad,inner=width-2*pad,footer=y+height-56;
  surface(c,box(x,y,width,height),22,'#fff7df','#ffe2a3',3,'#93734a',5);
  if(m.screen==='rescue')s.picture?.(art('lifering'),box(center-24,y+12,48,48));
  label(c,headings[m.screen]??'',center,y+(m.screen==='rescue'?73:m.screen==='settings'||m.screen==='energy'?63:28),Math.min(22,w*.062),green,700,'center');
  const videoWidth=inner*panelAction.widthRatio;
  const videoBox=(at:number,height:number)=>box(center-videoWidth/2,at,videoWidth,height);
  const close=(a:ViewAction={type:'back'})=>control(s,box(center-32,footer,64,44),'关闭',a);
  const pair=(first:string,a:ViewAction|undefined,second:string,b:ViewAction)=>{
    const gap=10;
    c.font='650 13px system-ui,sans-serif';
    const bw=Math.min((inner-gap)/2,Math.max(88,Math.ceil(Math.max(c.measureText(first).width,c.measureText(second).width))+16));
    control(s,box(center-gap/2-bw,footer,bw,44),first,a);
    control(s,box(center+gap/2,footer,bw,44),second,b);
  };
  if(m.screen==='settings'){
    s.picture?.(art('settings'),box(center-21,y+9,42,42));
    for(const [i,kind] of (['music','sound','haptics'] as const).entries()){
      const on=kind==='music'?m.music!==false:kind==='sound'?m.sound:m.haptics!==false,ry=y+78+i*37,r=box(left,ry,inner,34);
      label(c,kind==='music'?'背景音乐':kind==='sound'?'游戏音效':'震动反馈',left+8,ry+17,15,theme.ink,700);
      const tx=left+inner-51;
      surface(c,box(tx,ry+6,44,23),12,on?'#72bb4e':'#a4adb3');
      surface(c,box(tx+(on?22:3),ry+8,19,19),10,'#fff8e4');
      s.target(r,{type:kind});
    }
    if(playerDiagnostics&&m.canExportAds)control(s,box(center-80,y+194,160,36),'导出测试记录',{type:'export-ad-events'});
    label(c,'微信小游戏 V'+WECHAT_GAME_VERSION,center,y+(m.canExportAds?250:207),12,secondary,500,'center');
    if(m.modalBase==='play'){
      control(s,box(center-95,footer-43,190,34),'退出挑战',{type:'home'});
    }
    control(s,m.modalBase==='play'?box(center-95,footer,190,40):box(left,footer,inner,40),'完成',{type:'back'},true);return;
  }
  if(m.screen==='rules'){
    const lines=['三行四列：从每列最上方选择捕捉球。','按颜色捕捉：球的数字表示剩余容量。','同色像素从暴露的外层飞入对应的球。','五个槽位：未装满的球会留在槽中。','绑定球须双双露出，并有两个空槽。','捕捉完所有像素，即可收集对应动物。'];
    const row=(footer-y-60)/lines.length;
    lines.forEach((text,i)=>{
      const ry=y+52+i*row;
      surface(c,box(left,ry,inner,row-4),9,'#f2f9ec');
      label(c,text,left+8,ry+(row-4)/2,Math.min(14,(inner-16)/text.length),secondary,500);
    });
    pair('重新体验捕捉',{type:'practice-book'},'关闭',{type:'back'});return;
  }
  if(!e){wrapped(c,'运营存档尚未读取。',left,y+72,inner);close();return;}
  const centered=(message:string,at:number,size=14)=>wrapped(c,message,center,at,inner,size,20,secondary,'center');
  const adLabel=e.simulatedAds?'测试广告':'▷ 视频';
  switch(m.screen){
    case 'energy':{
      const n=e.energy;
      const amount=Math.max(0,Math.min(n.adAmount,n.maximum-n.value));
      s.picture?.(art('bolt'),box(center-23,y+7,46,46));
      label(c,n.enabled?'体力 '+n.value+' / '+n.maximum:'体力限制已关闭',center,y+94,19,green,700,'center');
      label(c,n.enabled?recoveryTime(n.remainingMs):'免费挑战',center,y+119,14,secondary,500,'center');
      centered('本次可恢复 '+amount+' 点 · 今日已用 '+n.adUsed+' / '+n.adDailyLimit+' 次',y+147);
      if(n.value===0)centered('免费关卡和已通关关卡仍可挑战。',y+169,12);
      control(s,videoBox(footer+8-34-panelAction.gap-panelAction.depth,34),adLabel+'补充体力 +'+amount,n.enabled&&n.value<n.maximum&&n.adUsed<n.adDailyLimit?{type:'ad',scene:'energy'}:undefined,true);
      control(s,videoBox(footer+8,34),'稍后再说',{type:'back'});break;
    }
    case 'rewards':{
      const rows=e.milestones.filter(v=>!m.categoryId||v.categoryId===m.categoryId);
      const top=y+64,bottom=footer-9,narrow=inner<300;
      const heights=rows.map(r=>r.reward.length>18?(narrow?118:105):75);
      let pos=top-(scroll?.extent(heights.reduce((a,b)=>a+b,0),bottom-top)??0);
      c.save();c.beginPath();c.moveTo(left,top);c.lineTo(left+inner,top);c.lineTo(left+inner,bottom);c.lineTo(left,bottom);c.closePath();c.clip();
      rows.forEach((r,i)=>{
        const start=pos;pos+=heights[i];if(pos<=top||start>=bottom)return;
        const cy=(start+pos)/2;
        const text=r.name+' '+r.collected+'/'+r.count+' · '+r.reward;
        wrapped(c,text,left,cy-(r.reward.length>18?22:0),inner-85,14,20,green);
        const button=box(left+inner-73,cy-21,70,42),id:ViewAction|undefined=r.status==='available'?{type:'claim-milestone',id:r.id}:undefined;
        // Only expose the visible part of a partially clipped claim button.
        const clipTarget:ActionTarget=(rect,a)=>{const by=Math.max(rect.y,top),bt=Math.min(rect.y+rect.h,bottom);if(bt>by)s.target({...rect,y:by,h:bt-by},a);};
        control({...s,target:clipTarget},button,r.status==='claimed'?'已领取':r.status==='locked'?'未达成':'领取奖励',id);
        line(c,left,pos,inner);
      });c.restore();close();break;
    }
    case 'rescue':{
      const r=e.rescue;
      const slots=m.runtime?.slots??[],full=slots.length>0&&slots.every(Boolean);
      slotRing(c,center-36,y+123,23,'rescue');slotRing(c,center+36,y+123,23,'rescue');
      centered(full?'捕捉槽位已满！':r.reason||'当前没有可继续的捕捉操作。',y+163);
      centered('观看视频，解锁2个救援槽位，继续挑战！',y+188,13);
      control(s,videoBox(footer-35-panelAction.gap-panelAction.depth,35),'▷ 看视频继续捕捉',r.available?{type:'ad',scene:'revive'}:undefined,true);
      pair('重新挑战',{type:'rescue-exit',destination:'retry'},'返回首页',{type:'rescue-exit',destination:'home'});break;
    }
    case 'exit-confirm':
      centered('退出后将结束本次挑战。',y+60);
      if(e.rescue.chargeOnExit)centered('退出已开始的挑战将扣除 1 点体力。',y+82,13);
      pair('继续挑战',{type:'cancel-exit'},'退出挑战',{type:'confirm-exit'});break;
    case 'advert':{
      if(!__WECHAT_DEV_ADS__){centered('视频准备中…',y+81);close({type:'close-ad'});break;}
      const text=m.adState==='loading'?'正在加载测试广告…':m.adState==='playing'?'测试广告播放中':m.adState==='rewarded'?'完整观看，奖励已发放。':m.adState==='closed'?'已提前关闭，未发放奖励。':m.adState==='unavailable'?'广告暂不可用。':'广告播放失败，未发放奖励。';
      label(c,text,center,y+71,16,green,650,'center');
      centered('仅供开发验收。完整观看后可领取'+(m.adScene==='revive'?'本局救援':m.adScene==='energy'?'体力':m.adScene?toolNames[m.adScene]:'奖励')+'。',y+101,13);
      if(m.adState==='loading'||m.adState==='playing'){
        control(s,box(left,y+143,inner,34),'模拟失败',{type:'sim-fail'});
        pair('完整观看',m.adState==='playing'&&m.adReady?{type:'sim-complete'}:undefined,'提前关闭',{type:'sim-close'});
      }else close({type:'close-ad'});break;
    }
  }
}
