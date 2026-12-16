import {art,theme,homeSpacing} from './rc2-theme';
import {animals,islands} from '../art/rc2/visuals.json';
import {homeLayout,HomeVisit} from './home-scene';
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
  s.picture(art(kind),box(r.x+5,r.y+4,r.w-10,r.h-8));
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
function homeIsland(category:string){
  if(category==='prehistoric'||category==='insect')return art('scenes/'+category);
  return (islands as Record<string,string>)[category];
}
export function homeImages(a?:AnimalCard){
  const paths=['sky','logo','bolt','book','settings','map','album'].map(art);
  if(a){
    const category=a.categoryId||(animals as Record<string,string>)[a.animalId];
    const island=homeIsland(category);
    if(island)paths.push(island);
    if(a.portrait)paths.push(a.portrait);
  }
  return paths;
}
export function homeScreen(s:Front,visit:HomeVisit,now:number,clubSnapshot=false){
  const {c,w,h,m}=s;
  const featured=visit.featured;
  const biome=featured&&(featured.categoryId||(animals as Record<string,string>)[featured.animalId]);
  const layout=homeLayout(w,h,featured?.animalId,biome);
  const header=homeHeaderLayout(w,m.screen==='home' && (!!m.gameClubShown||clubSnapshot));
  if(clubSnapshot&&header.club){
    const tile=header.club;
    s.picture('assets/ui/game-club-home.png',{...tile,h:tile.h*72/45});
  }
  const power=m.economy?.energy;
  if(power){
    const r=header.energy,cy=r.y+r.h/2,remaining=power.enabled&&power.remainingMs>0;
    surface(c,r,15,'#fffaf0');
    const narrow=r.w<90;
    s.picture(art('bolt'),box(r.x+3,cy-14,27,27));
    centered(c,power.enabled?power.value+'/'+power.maximum:'免费',r.x+r.w/2,cy-(remaining?7:0),narrow?14:17,'#242821',700);
    if(remaining)centered(c,recoveryTime(power.remainingMs),r.x+r.w/2,cy+12,narrow?8:9,'#506a55',500);
    if(power.enabled){centered(c,'+',r.x+r.w-15,cy,18,'#60806a',500);s.target(r,{type:'energy'});}
  }
  for(const kind of ['book','settings'] as const){
    const r=header[kind],cx=r.x+r.w/2;
    surface(c,r,r.w/3,'#fffaf0');
    s.picture(art(kind==='book'?'book':'settings'),box(r.x+5,r.y+4,r.w-10,r.h-8));
    centered(c,kind==='book'?'玩法':'设置',cx,r.y+r.h*60.5/45,r.w/3,'#486650',500);
    s.target({...r,h:r.h*72/45},{type:kind==='book'?'rules':'settings'});
  }
  const stage=(m.resumable?m.cards.find(a=>a.levelId===m.resumeLevelId):undefined)??m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
  const {x,width,gap,animal,island,logo,start,btnH,linkH,links,caption}=layout,mid=w/2;
  s.picture(art('logo'),logo);
  const a=visit.featured;
  if(a){
    const key=a.categoryId||(animals as Record<string,string>)[a.animalId];
    const scene=homeIsland(key);
    if(scene)s.picture(scene,island);
    // Read just the selected gallery key each frame. Never keep a previous animal
    // as a fallback while a subpackage or image decoder is still in flight.
    const motion=visit.motion(now);
    const lift=homeSpacing.float*(1+motion.breath)+homeSpacing.tapLift*motion.jump;
    if(a.portrait)s.picture(a.portrait,{...animal,y:animal.y-lift});
    s.target(layout.animalInk,{type:'pet'});
    if(visit.choiceCount>1)for(const dir of [-1,1] as const){
      const r=box(dir<0?8:w-42,layout.arrowY,34,38);
      webButton(c,r,dir<0?'‹':'›','#fff9e4','#43758a',24,'#7ba5b1',2,14);
      s.target(r,{type:'cycle-animal',direction:dir});
    }
    centered(c,a.name,mid,caption,layout.nameSize,'#263e50',500);
  }
  centered(c,'已捕捉 '+visit.collected+' / '+m.cards.length,mid,caption+homeSpacing.countOffset,12,'#394b57',400);
  action(s,box(x,start,width,btnH),m.resumable?'继续上次挑战':'开始捕捉',m.resumable?{type:'resume'}:{type:'start',levelId:stage.levelId},
    '#70cd42','#fff',Math.min(21,w*.052),'#286e2d',5,17,'#499734');
  const gw=(width-gap)/2;
  const actions=[['关卡选择','levels','map','#ffdc83','#795225','#b4863b'],['我的动物','album','album','#dcbaf5','#6d447a','#8f6eac']] as const;
  actions.forEach(([title,type,icon,bg,fg,shadow],i)=>{
    const r=box(x+i*(gw+gap),links,gw,linkH),cx=r.x+r.w/2;
    surface(c,r,15,bg,shadow,1,shadow,4);s.target(r,{type});
    const size=Math.min(30,linkH*.48);
    s.picture(art(icon),box(cx-size/2,r.y+3,size,size));
    centered(c,title,cx,r.y+linkH*.75,Math.min(15,linkH*.28),fg,800);
  });
}
export function stageTitle(a:AnimalCard){return String(a.sortOrder??a.level.order).padStart(3,'0')+' · '+a.name;}
