import {label, type Ctx} from './paint';
import {surface, webButton} from './web-paint';
import type {ActionTarget} from './web-front';
import type {AnimalCard, Rect, Tool, ViewAction, ViewModel} from './view-model';

const toolNames:Record<Tool,string>={undo:'撤销',extra:'增加槽位',grab:'随手拿',net:'捕捉网'};
const green='#264b31', secondary='#496344';
const box=(x:number,y:number,w:number,h:number)=>({x,y,w,h});
type Panel={c:Ctx;w:number;h:number;m:ViewModel;target:ActionTarget};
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
function wrapped(c:Ctx,message:string,x:number,y:number,width:number,size=14,row=20,color=secondary){
  c.font='500 '+size+'px system-ui,sans-serif';
  let line='';
  for(const ch of message){
    if(line&&c.measureText(line+ch).width>width){label(c,line,x,y,size,color);line='';y+=row;}
    line+=ch;
  }
  if(line)label(c,line,x,y,size,color);
  return y+row;
}
function control(s:Panel,r:Rect,text:string,action?:ViewAction,primary=false){
  const active=!!action;
  s.c.save();if(!active)s.c.globalAlpha=.55;
  webButton(s.c,r,text,primary?'#387447':'#fff',primary?'#fff':'#234f31',13,undefined,0,9,primary?'#387447':'#9bb892');
  s.c.restore();if(action)s.target(r,action);
}
function line(c:Ctx,x:number,y:number,w:number){
  c.strokeStyle='#d9e4d4';c.lineWidth=1;c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.stroke();
}
export function economyPanel(s:Panel,scroll?:PanelScroll){
  const {c,m,w,h}=s,e=m.economy;
  const headings:Partial<Record<ViewModel['screen'],string>>={
    checkin:'七日累计签到',inventory:'道具背包',energy:e?.energy.value===0?'体力不足':'补充体力',
    rewards:'图鉴分类收集奖励',rescue:'挑战受阻 · 失败救援',advert:'测试广告', 'exit-confirm':'退出当前挑战？'
  };
  const heights:Partial<Record<ViewModel['screen'],number>>={checkin:438,inventory:435,rewards:h-28,energy:220,rescue:205,advert:248,'exit-confirm':190};
  surface(c,box(0,0,w,h),0,'rgba(20,35,29,.80)');
  const natural=m.screen==='inventory'?(e?.simulatedAds?276:245):m.screen==='rescue'?(e?.simulatedAds?316:270):494;
  const width=Math.min(natural,w*.95),height=Math.min(h-14,heights[m.screen]??280),x=(w-width)/2,y=(h-height)/2;
  const pad=18,left=x+pad,inner=width-2*pad,footer=y+height-56;
  surface(c,box(x,y,width,height),18,'#fffdf4','#b8c9b4');
  label(c,headings[m.screen]??'',left,y+33,Math.min(22,w*.062),green,700);
  const close=(a:ViewAction={type:'back'})=>control(s,box(left+3,footer-4,50,42),'关闭',a);
  const pair=(first:string,a:ViewAction|undefined,second:string,b:ViewAction)=>{
    const bw1=Math.min(inner*.61,first.length*14+22),bw2=Math.min(inner-bw1-9,second.length*14+21);
    control(s,box(left+3,footer-4,bw1,43),first,a);
    control(s,box(left+bw1+10,footer-4,bw2,43),second,b);
  };
  if(!e){wrapped(c,'运营存档尚未读取。',left,y+72,inner);close();return;}
  const adLabel=e.simulatedAds?'测试广告':'广告';
  switch(m.screen){
    case 'energy':{
      const n=e.energy;
      label(c,n.enabled?'体力 '+n.value+' / '+n.maximum:'体力限制已关闭',left,y+74,19,green,700);
      label(c,n.enabled?recoveryTime(n.remainingMs):'免费挑战',left,y+103,14,secondary);
      wrapped(c,'每次恢复 '+n.adAmount+' 点 · 今日已用 '+n.adUsed+' / '+n.adDailyLimit+' 次',left,y+132,inner);
      if(n.value===0)wrapped(c,'免费关卡和已通关关卡仍可挑战。',left,y+159,inner,13);
      pair(adLabel+'补充体力',n.enabled&&n.value<n.maximum&&n.adUsed<n.adDailyLimit?{type:'ad',scene:'energy'}:undefined,'关闭',{type:'back'});break;
    }
    case 'inventory':{
      const row=(footer-y-58)/4,buttonWidth=e.simulatedAds?120:98;
      for(const [i,t] of (Object.keys(toolNames) as Tool[]).entries()){
        const cy=y+60+(i+.5)*row;
        label(c,toolNames[t]+' × '+m.inventory[t],left,cy,16,green,600);
        control(s,box(left+inner-buttonWidth,cy-22,buttonWidth,44),adLabel+'获取 +1',{type:'ad',scene:t});
        line(c,left,cy+row*.49,inner);
      }
      close();break;
    }
    case 'checkin':{
      const sign=e.signIn;
      label(c,'累计签到 '+sign.count+' 天 · 中断不重置 · '+(sign.claimedToday?'今天已领取':'今天可领取'),left,y+76,13,secondary);
      const gap=(footer-y-134)/7;
      for(const [i,reward] of sign.rewards.entries()){
        const cy=y+110+i*gap,upcoming=i===sign.count%7;
        wrapped(c,'第'+(i+1)+'天：'+reward+(upcoming?' · 下次领取':''),left,cy,inner,13,18);
      }
      pair(sign.claimedToday?'今天已领取':'领取今日签到',sign.claimedToday?undefined:{type:'claim-signin'},'关闭',{type:'back'});break;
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
      const textY=wrapped(c,r.reason||('观看'+adLabel+'可将两颗未完成球移至救援区。'),left,y+76,inner);
      wrapped(c,'本局复活 '+r.used+' / '+r.limit+' · '+(r.chargeable?'放弃后扣 1 体力':'本关免费，不扣体力'),left,textY+13,inner,14);
      pair('观看'+adLabel+'复活',r.available?{type:'ad',scene:'revive'}:undefined,'放弃挑战',{type:'abandon'});break;
    }
    case 'exit-confirm':
      wrapped(c,e.rescue.chargeable?'退出已开始的挑战将扣除 1 点体力。':'退出后将结束本次挑战。',left,y+76,inner);
      pair('继续挑战',{type:'cancel-exit'},'退出挑战',{type:'confirm-exit'});break;
    case 'advert':{
      const text=m.adState==='loading'?'正在加载测试广告…':m.adState==='playing'?'测试广告播放中':m.adState==='rewarded'?'完整观看，奖励已发放。':m.adState==='closed'?'已提前关闭，未发放奖励。':m.adState==='unavailable'?'广告暂不可用。':'广告播放失败，未发放奖励。';
      label(c,text,left,y+76,16,green,650);
      wrapped(c,'仅供开发验收。完整观看后可领取'+(m.adScene==='revive'?'本局救援':m.adScene==='energy'?'体力':m.adScene?toolNames[m.adScene]:'奖励')+'。',left,y+105,inner,13);
      if(m.adState==='loading'||m.adState==='playing'){
        control(s,box(left,y+143,inner,34),'模拟失败',{type:'sim-fail'});
        pair('完整观看',m.adState==='playing'&&m.adReady?{type:'sim-complete'}:undefined,'提前关闭',{type:'sim-close'});
      }else close({type:'close-ad'});break;
    }
  }
}
