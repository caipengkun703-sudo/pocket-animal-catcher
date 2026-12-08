import type {LayerFactory} from './board-texture';
import type {Screen,Viewport} from './view-model';
import type {Ctx} from './paint';
import {timing} from './rc2-theme';

/** The two scenes retain their own logical state. Only the previous rendered frame is captured. */
export class Iris {
  private frame:HTMLCanvasElement|null=null;
  private started:number|null=null;
  private expanding=true;
  private battleSnapshot=false;
  constructor(private factory?:LayerFactory){}
  get active(){return this.started!==null;}
  reset(){if(this.frame){this.frame.width=this.frame.height=1;}this.frame=null;this.started=null;this.battleSnapshot=false;}
  private capture(c:Ctx){
    if(!this.factory||!c.canvas)return false;
    const {width,height}=c.canvas;
    try{this.frame??=this.factory(width,height);if(!this.frame)return false;
      if(this.frame.width!==width||this.frame.height!==height){this.frame.width=width;this.frame.height=height;}
      const layer=this.frame.getContext('2d');if(!layer)return false;layer.clearRect(0,0,width,height);layer.drawImage(c.canvas,0,0);return true;
    }catch{this.reset();return false;}
  }
  change(from:Screen|null,to:Screen,now:number,c:Ctx){
    if(from===to)return;
    const enter=from==='home'&&to==='play';
    const leave=to==='home'&&(from==='play'||this.battleSnapshot&&['exit-confirm','win','lose','rescue','settings'].includes(from??''));
    if(enter||leave){
      if((leave&&this.battleSnapshot&&this.frame)||this.capture(c)){this.expanding=enter;this.started=now;}
    }else if(from==='play'&&to!=='play'){this.reset();this.battleSnapshot=this.capture(c);}
    else if(to==='play'||to==='levels'||to==='album'){this.reset();}
  }
  overlay(c:Ctx,v:Viewport,now:number){
    if(this.started===null||!this.frame)return false;
    const t=Math.max(0,(now-this.started)/timing.transition);
    if(t>=1){this.reset();return false;}
    const ease=t*t*(3-2*t),cx=v.width/2,cy=v.height/2,r=Math.hypot(cx,cy)*(this.expanding?ease:1-ease);
    c.save();c.beginPath();if(this.expanding)c.rect(0,0,v.width,v.height);
    c.moveTo(cx+r,cy);c.arc(cx,cy,r,0,-2*Math.PI,true);c.clip();
    c.drawImage(this.frame,0,0,v.width,v.height);c.restore();return true;
  }
}
