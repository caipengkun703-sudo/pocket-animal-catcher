import {drawSymbol} from './web-symbols';
import {label, type Ctx} from './paint';
import {surface,webButton} from './web-paint';
import {recoveryTime} from './economy-panels';
import type {Rect,ViewAction,ViewModel,AnimalCard} from './view-model';
export type ActionTarget=(r:Rect,action:ViewAction)=>void;
export type Picture=(path:string,box:Rect)=>boolean;
type Front={c:Ctx;w:number;h:number;target:ActionTarget;picture:Picture;m:ViewModel};
const olive='#527e63';
const box=(x:number,y:number,w:number,h:number)=>({x,y,w,h});
function action(s:Front,r:Rect,title:string,id:ViewAction,bg:string,fg:string,size:number,shadow?:string,depth=4,radius=12,border?:string){
  webButton(s.c,r,title,bg,fg,size,shadow,depth,radius,border);s.target(r,id);
}
function centered(c:Ctx,t:string,x:number,y:number,size:number,col:string,wt=600){label(c,t,x,y,size,col,wt,'center');}
function leaf(c:Ctx,x:number,y:number){
  c.save();c.translate(x,y);c.beginPath();c.moveTo(0,5);c.quadraticCurveTo(-1,-2,3,-5);c.strokeStyle='#4c7545';c.lineWidth=1.7;c.stroke();
  c.beginPath();c.moveTo(1,-2);c.quadraticCurveTo(2,-10,9,-7);c.quadraticCurveTo(8,-1,1,-2);c.fillStyle='#92c86b';c.fill();
  c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(-7,0,-8,-7);c.quadraticCurveTo(-2,-8,0,0);c.fillStyle='#a8d873';c.fill();c.restore();
}
export function frontHeader(s:Front){
  const {c,w,m}=s;leaf(c,21,28);label(c,'森林乐园',35,29,14,olive,800);
  action(s,box(w-135,14,66,30),'♫ 音乐'+(m.music===false?'关':'开'),{type:'music'},'#fffaf2',olive,12,'#b3d6b7',3);
  action(s,box(w-64,14,52,30),'音效'+(m.sound?'开':'关'),{type:'sound'},'#fffaf2',olive,12,'#b3d6b7',3);
}
export function homeScreen(s:Front){
  const {c,w,h,m}=s;frontHeader(s);
  const stage=(m.resumable?m.cards.find(a=>a.levelId===m.resumeLevelId):undefined)??m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
  const captured=m.cards.filter(x=>x.collected),featured=captured.find(x=>x.animalId===m.lastAnimalId)??captured[captured.length-1]??stage;
  const compact=h<=700,top=compact?53:64,baseH=compact?508:657;
  const factor=Math.min(1,(h-top-15)/baseH),x=29,width=w-58;
  c.save();c.translate(0,top);c.scale(1,factor);
  const nested:Front={...s,target:(r,a)=>s.target({...r,y:top+r.y*factor,h:r.h*factor},a)};
  surface(c,box(12,0,w-24,baseH),28,'#fffdf2','#8abb99',3,'#9ccba6',7);
  const mid=w/2,artTop=compact?60:95,artH=compact?80:150;
  if(!compact)centered(c,'✦ 萌宠像素收集 ✦',mid,27,12,'#8caa7c',800);
  const titleY=compact?35:64,size=compact?30:Math.min(44,w*.09);
  centered(c,'动物捕捉器',mid+2,titleY+3,size,'#d2e9b6',800);centered(c,'动物捕捉器',mid,titleY,size,'#408c62',800);
  const side=compact?80:130,artMid=artTop+artH*.50;
  s.picture(featured.collected?featured.portrait:featured.silhouette,box(mid-side/2,artMid-side/2,side,side));
  centered(c,'✦',mid-side*.52,artMid-artH*.25,18,'#e5b85a');centered(c,'✿',mid+side*.55,artMid,18,'#e5b85a');centered(c,'✧',mid-side*.51,artMid+artH*.37,18,'#e5b85a');
  const subtitle=compact?154:262;
  centered(c,captured.length?'最近捕捉：'+featured.name:'选择正式关卡，开启动物收集',mid,subtitle,13,'#6c8e76',400);
  const economy=compact?172:286,eh=compact?72:86;
  surface(c,box(x,economy,width,eh),14,'#f0f6eb','#c4d5bc');
  const energy=m.economy?.energy;
  label(c,energy?.enabled?'体力 '+energy.value+' / '+energy.maximum:'体力未启用',x+11,economy+19,17,'#21593d',700);
  if(energy)label(c,energy.enabled?recoveryTime(energy.remainingMs):'免费挑战',x+width-11,economy+19,12,'#496344',500,'right');
  const inner=x+11,bw=(width-38)/3,row=economy+eh-47;
  if(energy?.enabled)action(nested,box(inner,row,bw,36),'补充体力',{type:'energy'},'#fff','#365e43',12,undefined,0,8,'#9cbe94');
  else webButton(c,box(inner,row,bw,36),'免费挑战','#f8faf5','#7f8f7c',12,undefined,0,8,'#c4d5bc');
  action(nested,box(inner+bw+8,row,bw,36),'道具背包',{type:'inventory'},'#fff','#365e43',12,undefined,0,8,'#9cbe94');
  action(nested,box(inner+2*(bw+8),row,bw,36),'每日签到',{type:'checkin'},'#fff','#365e43',12,undefined,0,8,'#9cbe94');
  const start=economy+eh+13,bHeight=compact?46:54;
  action(nested,box(x,start,width,bHeight),m.resumable?'继续上次挑战':'开始捕捉',m.resumable?{type:'resume'}:{type:'start',levelId:stage.levelId},'#70bf89','#fff',19,'#438b60',5,15);
  const topGrid=start+bHeight+13,gh=compact?44:54,gap=compact?8:11,gw=(width-gap)/2;
  const links:[string,ViewAction,string,string,string][]=[
    ['关卡选择',{type:'levels'},'#ffdf9b','#765c35','#d8b472'],['玩法说明',{type:'rules'},'#d5eaf8','#4b7894','#a9c9dc'],
    ['我的动物',{type:'album'},'#f4dded','#925b7c','#d4b4ce'],['设置',{type:'settings'},'#d5eaf8','#4b7894','#a9c9dc']];
  for(const [i,[title,actionId,bg,fg,shadow]] of links.entries()){
    const r=box(x+(i%2)*(gw+gap),topGrid+Math.floor(i/2)*(gh+gap),gw,gh);
    surface(c,r,12,bg,undefined,1,shadow,4);nested.target(r,actionId);
    const textWidth=title.length*15,cx=r.x+r.w/2,cy=r.y+r.h/2;
    drawSymbol(c,(['map','book','paw','settings'] as const)[i],cx-textWidth/2-3,cy,16);
    centered(c,title,cx+10,cy,15,fg,800);
  }
  centered(c,'已收集 '+captured.length+' / '+m.cards.length+' · 当前开放 '+m.cards.length+' 种动物',mid,topGrid+2*gh+gap+(compact?20:29),12,'#688b73',400);
  c.restore();
}
export function frontPanel(s:Front,title:string,sub:string,panelHeight:number){
  const {c,w,h}=s;frontHeader(s);
  const y=62,hh=Math.min(h-y-63,panelHeight);
  surface(c,box(12,y,w-24,hh),22,'#fffdf4','#a4cfad',3,'#c3d9ba',5);
  if(title==='设置')drawSymbol(c,'settings',w/2-35,y+36,23);
  centered(c,title,w/2+(title==='设置'?12:0),y+36,23,'#478f68',700);
  if(sub)centered(c,sub,w/2,y+69,13,'#6c8e76',400);
  return {x:29,w:w-58,y:y+95,bottom:y+hh};
}
function back(s:Front,y:number){action(s,box(12,y,s.w-24,43),'返回',{type:'back'},'#70bf89','#fff',17,'#438b60',4);}
export function settingsScreen(s:Front){
  const r=frontPanel(s,'设置','首页右上角可分别切换音乐和音效。',Math.min(s.h-128,445)),{c,m}=s;
  const rows:[string,ViewAction][]=[['背景音乐：'+(m.music===false?'关':'开'),{type:'music'}],['游戏音效：'+(m.sound?'开':'关'),{type:'sound'}]];
  rows.forEach(([name,id],i)=>action(s,box(r.x,r.y+i*53,r.w,44),name,id,'#fff','#344e40',15,undefined,0,10,'#bccdbd'));
  surface(c,box(r.x,r.y+112,r.w,55),13,'#f2f9ec');centered(c,'游戏进度自动保存在当前微信的本机存储中。',s.w/2,r.y+139,13,'#527762',500);
  surface(c,box(r.x,r.y+182,r.w,46),10,'#fffdf4','#b7cabc');
  label(c,'本地存档',r.x+12,r.y+205,14,'#344e40',700);
  label(c,'已通关 '+m.cards.filter(a=>a.completed).length+' / '+m.cards.length,r.x+r.w-12,r.y+205,13,'#527762',500,'right');
  if(r.bottom>r.y+285){surface(c,box(r.x,r.y+241,r.w,43),12,'#f2f9ec');label(c,'百关资源随小游戏安装，可离线继续挑战。',r.x+12,r.y+262,13,'#527762',500);}
  label(c,'微信小游戏 V0.26.2',r.x,r.bottom-21,14,'#344e40',500);
  back(s,r.bottom+13);
}
export function infoScreen(s:Front){
  const lines=['三行四列：从每列最上方选择捕捉球。','按颜色捕捉：球的数字表示剩余容量。','同色像素从暴露的外层飞入对应的球。','五个槽位：未装满的球会留在槽中。','绑定球须双双露出，并有两个空槽。','捕捉完所有像素，即可收集对应动物。'];
  const r=frontPanel(s,'玩法说明','',54+lines.length*50+22);
  lines.forEach((t,i)=>{const y=r.y-30+i*48;surface(s.c,box(r.x,y,r.w,39),12,'#f2f9ec');label(s.c,t,r.x+12,y+20,14,'#527762',500);});back(s,r.bottom+13);
}
export function stageTitle(a:AnimalCard){return String(a.level.order).padStart(3,'0')+' · '+a.name;}
