import type {ViewModel,Viewport} from './view-model';
import type {Ctx} from './paint';
import {irisLimits,timing} from './rc2-theme';

type Direction='enter'|'leave';
type Scenes={source:ViewModel;direction:Direction;requestedAt:number;startedAt:number|null};

function battlePage(m:ViewModel){
  return ['play','win','lose','rescue','exit-confirm'].includes(m.screen)||
    m.screen==='settings'&&m.modalBase==='play';
}

// Compose the two native scenes on the display context. WeChat does not have to expose
// context.canvas, support screen readback, or implement a compound reverse-winding clip.
export class Iris {
  private scenes:Scenes|null=null;
  get active(){return this.scenes!==null;}
  reset(){this.scenes=null;}
  change(from:ViewModel|null,to:ViewModel,now:number){
    if(!from||from.screen===to.screen)return;
    this.reset();
    const entering=from.screen==='home'&&battlePage(to);
    const leaving=battlePage(from)&&to.screen==='home';
    if(!entering&&!leaving)return;
    const source=leaving&&from.runtime?{...from,screen:'play' as const,toast:''}:from;
    this.scenes={source,direction:entering?'enter':'leave',requestedAt:now,startedAt:null};
  }
  compose(c:Ctx,v:Viewport,now:number,target:ViewModel,ready:()=>boolean,
    paint:(scene:ViewModel)=>void){
    const s=this.scenes;
    if(!s)return false;
    if(s.startedAt===null){
      if(!ready()&&now-s.requestedAt<irisLimits.prepareMs){paint(s.source);return true;}
      s.startedAt=now;
    }
    const t=Math.max(0,(now-s.startedAt)/timing.transition);
    if(t>=1){this.reset();return false;}
    const enter=s.direction==='enter',ease=t*t*(3-2*t);
    const x=v.width/2,y=v.height/2,r=(Math.hypot(x,y)+irisLimits.edge)*(enter?ease:1-ease);
    paint(enter?s.source:target);
    if(r>0){
      c.save();
      try{
        c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
        paint(enter?target:s.source);
      }finally{c.restore();}
    }
    return true;
  }
}
