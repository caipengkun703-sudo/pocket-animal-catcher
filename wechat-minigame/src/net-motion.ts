import {drawSymbol} from './web-symbols';
import type {Ctx} from './paint';
import type {Rect} from './view-model';

// Same three clocks as useNet() in game/game.js. Only committed plan indices are accepted.
const stagger=85,shrink=300,sweep=1250;
export class NetMotion{
  private task:{pixels:number[];color:number;start:number}|null=null;
  private lastCue=-1;
  begin(pixels:readonly number[],color:number,now:number){
    this.task=pixels.length?{pixels:[...pixels],color,start:now}:null;this.lastCue=-1;
  }
  reset(){this.task=null;}
  get resolvedAt(){return this.task?this.task.start+this.task.pixels.length*stagger:0;}
  active(now:number){
    return !!this.task&&now-this.task.start<Math.max(sweep,stagger*(this.task.pixels.length-1)+shrink);
  }
  pending(grid:number[],now:number){
    if(!this.active(now))return grid;
    const {start,pixels,color}=this.task!,delay=now-start;
    // Keep future removals on screen while their corresponding visual cue is still pending.
    const display=grid.slice();for(let i=0;i<pixels.length;i++)if(delay<i*stagger)display[pixels[i]]=color;
    return display;
  }
  draw(c:Ctx,area:Rect,cols:number,rows:number,palette:string[],now:number,cue:()=>void){
    if(!this.task)return;
    if(!this.active(now)){this.reset();return;}
    const {start,pixels,color}=this.task,elapsed=now-start;
    const tick=Math.floor(elapsed/(stagger*2));
    if(tick!==this.lastCue&&elapsed<=stagger*(pixels.length-1)){cue();this.lastCue=tick;}
    c.save();
    const sizeX=area.w/cols,sizeY=area.h/rows;
    for(let i=0;i<pixels.length;i++){
      const t=(elapsed-i*stagger)/shrink;if(t<0||t>=1)continue;
      const k=pixels[i],scale=1-.85*t;
      c.fillStyle=palette[color];c.globalAlpha=1-t;
      c.fillRect(area.x+((k%cols)+(1-scale)/2)*sizeX,area.y+(Math.floor(k/cols)+(1-scale)/2)*sizeY-12*t,sizeX*scale,sizeY*scale);
    }
    if(elapsed<sweep){
      const t=Math.max(0,elapsed/sweep),p=t<.3?t/.3:t<.8?(t-.3)/.5:(t-.8)/.2;
      const dy=t<.3?-70*(1-p):t<.8?18*p:18-42*p;
      const scale=t<.3?.7+.5*p:t<.8?1.2-.2*p:1-.3*p;
      c.globalAlpha=t<.3?p:t<.8?1:1-p;
      drawSymbol(c,'net',area.x+area.w/2,area.y+area.h*.12+30+dy,58*scale);
    }
    c.restore();
  }
}
