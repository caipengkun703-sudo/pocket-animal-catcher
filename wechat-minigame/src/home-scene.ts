import {circle, label, roundPath, star, type Ctx} from './paint';
import {surface} from './web-paint';
import type {AnimalCard, Rect} from './view-model';

export const HOME_JUMP_MS=620;
const phrases=['今天也一起玩吧！','很高兴见到你！','你来啦！','再陪我一会儿吧。'];
export const meadowPath='assets/ui/home-meadow.jpg';

export class HomeVisit {
  private cards?:AnimalCard[];
  private arrived=false;
  featured?:AnimalCard;
  collected=0;
  private started=-Infinity;
  private message='';
  constructor(private random= Math.random){}
  enter(cards:AnimalCard[]){
    if(this.arrived&&this.cards===cards)return;
    this.cards=cards;this.arrived=true;
    const owned=cards.filter(a=>a.collected);
    this.collected=owned.length;
    this.featured=owned.length?owned[Math.floor(this.random()*owned.length)]:(cards.find(a=>a.animalId==='animal-domestic-001')??(cards[0]?.categoryId==='zoo'?cards[0]:undefined));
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

export function homeLayout(w:number,h:number){
  const gap=12,x=12,width=w-2*x,btnH=Math.min(52,Math.max(38,h*.081));
  const title=Math.min(38,w*.09),inset=title+20,footer=Math.min(65,Math.max(21,h*.075));
  const cardTop=84,actions=46+btnH*2+27+footer;
  const side=Math.max(35,Math.min(w*.67,h-cardTop-actions-inset-12));
  const cardH=inset+side+12;
  const top=cardTop+Math.max(0,(h-cardTop-actions-cardH)*.48);
  const card={x,y:top,w:width,h:cardH},animal={x:(w-side)/2,y:top+inset,w:side,h:side};
  return {card,animal,title,gap,x,width,btnH,start:top+cardH+46,links:top+cardH+46+btnH+27};
}

function leaf(c:Ctx,x:number,y:number,s:number,col:string,dir=1){
  c.beginPath();c.moveTo(x,y);
  c.quadraticCurveTo(x+dir*s*.25,y-s,x+dir*s,y-s*.76);
  c.quadraticCurveTo(x+dir*s*.97,y-s*.04,x,y);c.fillStyle=col;c.fill();
}
function daisy(c:Ctx,x:number,y:number,r:number){
  for(let i=0;i<5;i++){const a=i*Math.PI*.4;circle(c,x+Math.sin(a)*r*.75,y+Math.cos(a)*r*.75,r*.55,'#fff9de');}
  circle(c,x,y,r*.44,'#e3ad54');
}
export function pageNature(c:Ctx,w:number,h:number,layout:ReturnType<typeof homeLayout>){
  // These decorations stay below the native toolbar and outside all controls.
  const sky=Math.max(74,(layout.card.y+64)/2);
  for(const [x,y,s] of [[w*.18,sky-2,7],[w*.80,sky+2,5]]){
    for(let i=0;i<3;i++)circle(c,x+i*s,y+(i===1?-2:0),s*(i===1?1:.75),'#e9f6e9');
  }
  leaf(c,19,sky+5,10,'#b4d8b8');leaf(c,25,sky+8,7,'#c4dfb8');
  const rise=Math.min(22,Math.max(8,(h-layout.links-layout.btnH-7)*.5));
  for(const dir of [1,-1]){
    const edge=dir===1?0:w,px=(a:number)=>edge+dir*a;
    c.beginPath();c.moveTo(edge,h-rise*.6);
    c.quadraticCurveTo(px(26),h-rise*1.4,px(59),h-rise*.43);
    c.quadraticCurveTo(px(87),h-rise*.04,px(117),h);c.lineTo(edge,h);c.closePath();c.fillStyle='#ccdeb0';c.fill();
    leaf(c,px(13),h-3,rise*.8,'#9ebf91',dir);leaf(c,px(43),h-2,rise*.5,'#accb9b',-dir);
    daisy(c,px(dir===1?37:23),h-rise*.62,Math.min(4,rise*.23));
    daisy(c,px(72),h-rise*.25,2.6);
  }
  const mx=w-49,my=h-rise*.57;
  surface(c,{x:mx-1.5,y:my,w:3,h:6},1.5,'#f9e7ba');
  c.beginPath();c.arc(mx,my,5.3,Math.PI,Math.PI*2);c.closePath();c.fillStyle='#d68c69';c.fill();
  circle(c,mx-1.5,my-2.4,.85,'#fff7da');
}
function meadowLife(c:Ctx,card:Rect,t:number){
  const {x,y,w,h}=card;
  for(let i=0;i<2;i++){
    const phase=t/(3400+i*860)+i*2.7;
    leaf(c,x+w*(i?.89:.08)+5*Math.sin(phase),y+h*(i?.34:.50)+5*Math.cos(phase),7,'#94b781',i?-1:1);
  }
  const phase=t/1260,bx=x+w*.82+7*Math.sin(phase),by=y+h*.65+4*Math.cos(phase*.74);
  const wing=4+1.1*Math.cos(t/140);
  leaf(c,bx,by,wing+1,'#efab67',-1);leaf(c,bx,by,wing+1,'#f8c980');circle(c,bx,by,1.1,'#936d4d');
  for(let i=0;i<2;i++)star(c,x+w*(i?.14:.9),y+h*(i?.68:.23),2.2+Math.sin(phase+i)*1.1,'#fff9ce');
}
export function animalScene(c:Ctx,layout:ReturnType<typeof homeLayout>,visit:HomeVisit,now:number,
  lookup:(path:string)=>CanvasImageSource|null|undefined,picture:(path:string,box:Rect)=>boolean){
  const {card,animal,title}=layout,mid=card.x+card.w/2;
  surface(c,card,24,'#fffdf2','#8abb99',2,'#a3c8a3',4);
  c.save();roundPath(c,card.x+1,card.y+1,card.w-2,card.h-2,23);c.clip();
  const image=lookup(meadowPath) as HTMLImageElement|undefined;
  if(image){const iw=image.width||900,ih=image.height||675;
    const factor=Math.max(card.w/iw,card.h/ih);
    c.drawImage(image,mid-iw*factor/2,card.y+(card.h-ih*factor)/2,iw*factor,ih*factor);
  }
  meadowLife(c,card,now);
  const titleY=card.y+title*.74+5;
  label(c,'口袋动物捕捉',mid+1,titleY+2,title,'#f7f6c9',800,'center');
  label(c,'口袋动物捕捉',mid,titleY,title,'#397e59',800,'center');
  const {jump,breath,bubble}=visit.motion(now),side=animal.w;
  if(visit.featured){
    const scale=1+.009*breath,dy=side*.065*jump+1.4*breath;
    const size=side*scale;
    picture(visit.featured.portrait,{x:mid-size/2,y:animal.y+side-size-dy,w:size,h:size});
  }
  if(bubble){
    const width=bubble.length*12+18,bx=mid+card.w*.12-width/2,by=animal.y-11;
    surface(c,{x:bx,y:by,w:width,h:23},11,'#fffaf0','#d3dcb8');
    c.beginPath();c.moveTo(bx+14,by+21);c.lineTo(bx+17,by+28);c.lineTo(bx+26,by+21);c.fillStyle='#fffaf0';c.fill();
    label(c,bubble,bx+width/2,by+12,12,'#496e53',650,'center');
  }
  c.restore();
}
