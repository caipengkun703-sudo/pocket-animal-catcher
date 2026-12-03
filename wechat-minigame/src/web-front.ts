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
  const recovery=!compact&&energy.enabled&&energy.remainingMs>0;
  label(c,energy.enabled?energy.value+' / '+energy.maximum:'免费',r.x+(compact?24:32),cy-(recovery?7:0),compact?12:16,olive,750);
  if(recovery)label(c,recoveryTime(energy.remainingMs),r.x+32,cy+10,10,'#527762',500);
  if(energy.enabled){
    centered(c,'+',r.x+r.w-(compact?9:14),cy,compact?15:21,'#408c62',700);
    s.target(r,{type:'energy'});
  }
}
export function frontHeader(s:Front){
  const {w}=s,y=6,side=44,gap=8,right=12;
  energyBadge(s,box(12,y,Math.min(151,w-130),side));
  headerIcon(s,box(w-right-2*side-gap,y,side,side),'book');
  headerIcon(s,box(w-right-side,y,side,side),'settings');
}
export function homeScreen(s:Front){
  const {c,w,h,m}=s;frontHeader(s);
  const stage=(m.resumable?m.cards.find(a=>a.levelId===m.resumeLevelId):undefined)??m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
  const captured=m.cards.filter(x=>x.collected),featured=captured.find(x=>x.animalId===m.lastAnimalId)??captured[captured.length-1]??stage;
  const cardH=Math.min(510,h-72),top=Math.max(62,(h-cardH)/2),mid=w/2,x=29,width=w-2*x;
  surface(c,box(12,top,w-24,cardH),28,'#fffdf2','#8abb99',3,'#9ccba6',7);
  const size=Math.min(42,w*.093),titleY=top+Math.min(53,cardH*.12);
  centered(c,'口袋动物捕捉',mid+2,titleY+3,size,'#d2e9b6',800);centered(c,'口袋动物捕捉',mid,titleY,size,'#408c62',800);
  const btnH=cardH<375?45:52,gap=12,start=top+cardH-2*btnH-gap-23;
  const artTop=titleY+size*.65+8,artBottom=start-15;
  const side=Math.max(28,Math.min(w*.66,artBottom-artTop)),artMid=(artTop+artBottom)/2;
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
