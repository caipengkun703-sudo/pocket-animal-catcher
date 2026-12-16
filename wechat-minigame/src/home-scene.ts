import expansion from '../art/stage52/bounds.json';
import visible from '../art/rc2/home-bounds.json';
import {homeHeaderLayout} from './game-club';
import {homeSpacing as space} from './rc2-theme';
import type {AnimalCard, Rect} from './view-model';

export const HOME_JUMP_MS=620;
const phrases=['今天也一起玩吧！','很高兴见到你！','你来啦！','再陪我一会儿吧。'];


export class HomeVisit {
  private cards?:AnimalCard[];
  private arrived=false;
  private choices:AnimalCard[]=[];
  get choiceCount(){return this.choices.length;}
  featured?:AnimalCard;
  collected=0;
  private started=-Infinity;
  private message='';
  constructor(private random= Math.random){}
  enter(cards:AnimalCard[]){
    if(this.arrived&&this.cards===cards)return;
    const retained=this.arrived?this.featured?.animalId:undefined;
    this.cards=cards;this.arrived=true;
    const owned=cards.filter(a=>a.collected);
    this.collected=owned.length;
    const fox=cards.find(a=>a.animalId==='animal-forest-001');
    // Content-only builds can count animals without a portrait but may not display them.
    const available=owned.filter(a=>a.portrait!=='');
    this.choices=fox?[fox,...available.filter(a=>a.animalId!==fox.animalId)]:available;
    this.featured=this.choices.find(a=>a.animalId===retained)??this.choices[0];
  }
  cycle(direction:number){
    const owned=this.choices;
    if(owned.length<2)return false;
    const at=owned.findIndex(a=>a.animalId===this.featured?.animalId);
    this.started=-Infinity;
    this.featured=owned[(at+direction+owned.length)%owned.length];return true;
  }
  leave(){this.arrived=false;this.started=-Infinity;this.message='';}
  tap(now:number){
    if(!this.arrived||!this.featured||now-this.started<HOME_JUMP_MS)return false;
    this.started=now;this.message=phrases[Math.floor(this.random()*phrases.length)];return true;
  }
  motion(now:number){
    const age=now-this.started;
    return {jump:age>=0&&age<HOME_JUMP_MS?Math.sin(Math.PI*age/HOME_JUMP_MS):0,
      bubble:age>=0&&age<1850?this.message:'',breath:Math.sin(now/780)};
  }
}


function visibleWithin(bounds:number[], box:Rect):Rect {
  const [l,t,r,b,w,h]=bounds;
  return {x:box.x+box.w*l/w, y:box.y+box.h*t/h, w:box.w*(r-l)/w, h:box.h*(b-t)/h};
}

export function homeLayout(w:number,h:number,id='animal-domestic-001',biome='domestic'){
  const gap=w*.05,width=w*.75,x=(w-width)/2;
  const btnH=Math.min(76,Math.max(42,h*.095)),linkH=Math.min(62,Math.max(36,h*.079));
  const links=h-linkH-9,start=links-Math.max(9,h*.015)-btnH;
  const caption=start-space.nameOffset,nameSize=Math.min(space.captionFontMax,w*.047);
  const header=homeHeaderLayout(w,true);
  const headerBottom=Math.max(header.energy.y+header.energy.h,header.book.y+header.book.h*72/45);
  const top=headerBottom+space.textGap;
  const logoWidth=Math.min(w*.86,(caption-top)*.22*visible.logo[4]/visible.logo[5])*space.logoScale;
  const logo={x:(w-logoWidth)/2,y:top,w:logoWidth,h:logoWidth*visible.logo[5]/visible.logo[4]};
  const sceneTop=logo.y+logo.h+space.logoSceneGap;
  const sceneBottom=caption-nameSize*.65-space.textGap;
  const room=Math.max(1,sceneBottom-sceneTop);
  const ib=(visible.islands as Record<string,number[]>)[biome]??(expansion.islands as Record<string,number[]>)[biome]??visible.islands.domestic;
  const [il,it,ir,ibot,iw,ih]=ib;
  const scale=Math.min(w*space.islandWidth/(ir-il),room*space.islandHeight/(ibot-it));
  const island={x:w/2-(il+ir)*.5*scale,y:sceneBottom-ibot*scale,w:iw*scale,h:ih*scale};
  const islandInk=visibleWithin(ib,island);
  const ground=islandInk.y+islandInk.h*space.islandContact;
  const ab=(visible.animals as Record<string,number[]>)[id]??(expansion.animals as Record<string,number[]>)[id]??[0,0,512,512,512,512];
  const [al,at,ar,abottom,aw,ah]=ab;
  // Fit nontransparent bounds, not the square canvas. Use a single scale and
  // translate the entire original so the lowest visible row rests on the island.
  const portraitScale=Math.min(w*space.portraitMaxWidth/(ar-al),
    (ground-sceneTop)/(abottom-at+ah*space.motionHeadroom));
  const animal={x:w/2-(al+ar)*.5*portraitScale,y:ground-abottom*portraitScale,w:aw*portraitScale,h:ah*portraitScale};
  const animalInk=visibleWithin(ab,animal);
  const arrowY=Math.max(logo.y+logo.h+62,animalInk.y+animalInk.h*.5);
  return {card:{x:0,y:top,w,h:caption-top},animal,island,logo,animalInk,arrowY,islandInk,
    headerBottom,sceneTop,sceneBottom,nameSize,caption,gap,x,width,btnH,linkH,start,links};
}
