import {homeHeaderLayout} from './game-club';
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
export function headerIcon(s:Front,r:Rect,kind:'book'|'settings'){
  surface(s.c,r,12,'#fffaf2','#b1ccb6',1,'#b3d6b7',2);
  drawSymbol(s.c,kind,r.x+r.w/2,r.y+r.h/2,Math.min(25,r.h*.64));
  s.target(r,{type:kind==='book'?'rules':'settings'});
}
export function energyBadge(s:Front,r:Rect,compact=false){
  const energy=s.m.economy?.energy;
  if(!energy)return;
  const {c}=s,cy=r.y+r.h/2;
  surface(c,r,Math.min(15,r.h/2),'#fffaf2','#b1ccb6');
  drawSymbol(c,'energy',r.x+(compact?12:16),cy,compact?16:21);
  const recovery=energy.enabled&&energy.remainingMs>0;
  label(c,energy.enabled?energy.value+' / '+energy.maximum:'免费',r.x+(compact?24:32),cy-(recovery?7:0),compact?12:16,olive,750);
  if(recovery)label(c,compact?recoveryTime(energy.remainingMs).split(' ')[0]:recoveryTime(energy.remainingMs),r.x+(compact?24:32),cy+(compact?7:10),compact?9:10,'#527762',500);
  if(energy.enabled){
    centered(c,'+',r.x+r.w-(compact?9:14),cy,compact?15:21,'#408c62',700);
    s.target(r,{type:'energy'});
  }
}
export function frontHeader(s:Front){
  const w=s.w;
  energyBadge(s,box(12,6,Math.min(151,w-130),44));
  headerIcon(s,box(w-108,6,44,44),'book');
  headerIcon(s,box(w-56,6,44,44),'settings');
}
export function homeScreen(s:Front){
  const {c,w,h,m}=s;
  const header=homeHeaderLayout(w,m.screen==='home' && !!m.gameClubShown);
  const power=m.economy?.energy;
  if(power){
    const r=header.energy,cy=r.y+r.h/2,remaining=power.enabled&&power.remainingMs>0;
    surface(c,r,15,'#fffaf0');
    const narrow=r.w<90;
    drawSymbol(c,'homeBolt',r.x+(narrow?13:20),cy,18);
    centered(c,power.enabled?power.value+'/'+power.maximum:'免费',r.x+r.w/2,cy-(remaining?7:0),narrow?14:17,'#242821',700);
    if(remaining)centered(c,recoveryTime(power.remainingMs),r.x+r.w/2,cy+12,narrow?8:9,'#506a55',500);
    if(power.enabled){centered(c,'+',r.x+r.w-15,cy,18,'#60806a',500);s.target(r,{type:'energy'});}
  }
  for(const kind of ['book','settings'] as const){
    const r=header[kind],cx=r.x+r.w/2;
    surface(c,r,r.w/3,'#fffaf0');
    drawSymbol(c,kind==='book'?'homeBook':'homeGear',cx,r.y+r.h/2,r.w*.49);
    centered(c,kind==='book'?'玩法':'设置',cx,r.y+r.h*60.5/45,r.w/3,'#486650',500);
    s.target({...r,h:r.h*72/45},{type:kind==='book'?'rules':'settings'});
  }
  const stage=(m.resumable?m.cards.find(a=>a.levelId===m.resumeLevelId):undefined)??m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
  const captured=m.cards.filter(x=>x.collected),featured=captured.find(x=>x.animalId===m.lastAnimalId)??captured[captured.length-1]??stage;
  const x=12,width=w-2*x,mid=w/2,gap=12,frameGap=18;
  const btnH=h<510?45:52,size=Math.min(42,w*.093);
  const titleInset=Math.min(44,w*.11),artInset=titleInset+size*.65+8;
  const actionsH=frameGap+btnH*2+gap,topClear=86,bottomClear=12,artPadding=15;
  const side=Math.max(0,Math.min(w*.66,h-topClear-bottomClear-actionsH-artInset-artPadding));
  const cardH=artInset+side+artPadding;
  const top=topClear+Math.max(0,(h-topClear-bottomClear-cardH-actionsH)/2);
  const titleY=top+titleInset,artMid=top+artInset+side/2,start=top+cardH+frameGap;
  surface(c,box(x,top,width,cardH),28,'#fffdf2','#8abb99',3,'#9ccba6',7);
  centered(c,'口袋动物捕捉',mid+2,titleY+3,size,'#d2e9b6',800);centered(c,'口袋动物捕捉',mid,titleY,size,'#408c62',800);
  s.picture(featured.collected?featured.portrait:featured.silhouette,box(mid-side/2,artMid-side/2,side,side));
  centered(c,'✦',mid-side*.55,artMid-side*.25,16,'#e5b85a');centered(c,'✧',mid+side*.55,artMid+side*.22,16,'#e5b85a');
  action(s,box(x,start,width,btnH),m.resumable?'继续上次挑战':'开始捕捉',m.resumable?{type:'resume'}:{type:'start',levelId:stage.levelId},'#70bf89','#fff',19,'#438b60',5,15);
  const gw=(width-gap)/2;
  const links=[['关卡选择','levels','map','#ffdf9b','#765c35','#d8b472'],['我的动物','album','paw','#f4dded','#925b7c','#d4b4ce']] as const;
  links.forEach(([title,type,icon,bg,fg,shadow],i)=>{
    const r=box(x+i*(gw+gap),start+btnH+gap,gw,btnH),cx=r.x+r.w/2,cy=r.y+r.h/2;
    surface(c,r,12,bg,undefined,1,shadow,4);s.target(r,{type});
    drawSymbol(c,icon,cx-title.length*7.5-3,cy,16);centered(c,title,cx+10,cy,15,fg,800);
  });
}
export function stageTitle(a:AnimalCard){return String(a.level.order).padStart(3,'0')+' · '+a.name;}
