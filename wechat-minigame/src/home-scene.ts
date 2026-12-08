import type {AnimalCard, Rect} from './view-model';

export const HOME_JUMP_MS=620;
const phrases=['今天也一起玩吧！','很高兴见到你！','你来啦！','再陪我一会儿吧。'];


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
  cycle(direction:number){
    const owned=this.cards?.filter(a=>a.collected)??[];
    if(owned.length<2)return false;
    const at=owned.findIndex(a=>a.animalId===this.featured?.animalId);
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

export function homeLayout(w:number,h:number){
  const gap=w*.05,width=w*.75,x=(w-width)/2;
  const btnH=Math.min(76,Math.max(42,h*.095)),linkH=Math.min(62,Math.max(36,h*.079));
  const links=h-linkH-9,start=links-Math.max(9,h*.015)-btnH;
  const caption=start-44,top=75,logoH=Math.min(w*.20,(caption-top)*.22);
  const artTop=top+logoH+3,room=Math.max(58,caption-artTop-4);
  const iw=Math.min(w*.98,room*1.74),ih=iw*.64,ground=caption-7-ih*.39;
  const island={x:(w-iw)/2,y:ground-ih*.53,w:iw,h:ih};
  const side=Math.min(w*.60,Math.max(35,ground-artTop+6));
  const animal={x:(w-side)/2,y:ground-side*.95,w:side,h:side};
  return {card:{x:0,y:top,w,h:caption-top},animal,island,logo:{x:w*.07,y:top-10,w:w*.86,h:logoH+14},
    caption,gap,x,width,btnH,linkH,start,links};
}
