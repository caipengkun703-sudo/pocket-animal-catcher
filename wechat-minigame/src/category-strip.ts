import type {Rect} from './view-model';

const minWidth=44,gap=4;

/** Fit whole buttons by default. A narrow phone can pan to the remaining categories. */
export class CategoryStrip {
  area:Rect={x:0,y:0,w:0,h:0};
  private step=0;
  private offset=0;
  private maxOffset=0;
  private selected=-1;
  get moreLeft(){return this.offset>0;}
  get moreRight(){return this.offset<this.maxOffset;}

  layout(area:Rect,count:number,selected:number,locate=false){
    const visible=Math.max(1,Math.min(count,Math.floor((area.w+gap)/(minWidth+gap))));
    const step=(area.w+gap)/visible;
    const resized=step!==this.step;
    this.area=area;
    this.step=step;
    this.maxOffset=Math.max(0,count-visible)*step;
    this.offset=Math.min(this.maxOffset,this.offset);
    if(resized||locate||selected!==this.selected){
      const first=Math.round(this.offset/step);
      this.offset=Math.max(0,Math.min(selected,Math.max(first,selected-visible+1)))*step;
      this.selected=selected;
    }
  }
  contains(x:number,y:number){
    const r=this.area;
    return this.maxOffset>0&&x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h;
  }
  scroll(distance:number){
    if(!Number.isFinite(distance))return false;
    const next=Math.max(0,Math.min(this.maxOffset,this.offset+distance));
    if(next===this.offset)return false;
    this.offset=next;return true;
  }
  snap(){
    if(!this.step)return false;
    return this.scroll(Math.round(this.offset/this.step)*this.step-this.offset);
  }
  button(index:number){
    const {x,y,w,h}=this.area;
    const box={x:x+index*this.step-this.offset,y,w:this.step-gap,h};
    const left=Math.max(x,box.x),right=Math.min(x+w,box.x+box.w);
    if(right-left<1)return null;
    return {box,hit:{x:left,y,w:right-left,h}};
  }
}
