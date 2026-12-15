import type { Rect } from './view-model';

/** Fixed-size virtual rows in the same logical pixels as the canvas and touch events. */
export class CardList {
  constructor(readonly columns = 3) {}
  stride = 119;
  top = 58;
  private offset = 0;
  private left = 12;
  private cardWidth = 106;
  private gap = 7;
  configure(left:number,top:number,cardWidth:number,stride:number,gap:number){
    this.left=left;this.top=top;this.cardWidth=cardWidth;this.stride=stride;this.gap=gap;
  }
  private count = 0;
  private bottom = 0;

  resize(count:number,height:number,bottomInset=12) {
    this.count=count;this.bottom=height-bottomInset;
    this.offset=Math.min(this.offset,this.maxOffset);
  }
  get height(){return Math.max(0,this.bottom-this.top);}
  get maxOffset() {
    return Math.max(0,Math.ceil(this.count/this.columns)*this.stride - this.height);
  }
  get progress() { return this.maxOffset===0?0:this.offset/this.maxOffset; }
  scroll(distance:number) {
    if(!Number.isFinite(distance))return false;
    const next=Math.min(this.maxOffset,Math.max(0,this.offset+distance));
    const moved=next!==this.offset;this.offset=next;return moved;
  }
  locate(index:number) {
    const row=Math.floor(Math.max(0,index)/this.columns);
    // The current stage is near the top, with the preceding row providing context.
    this.offset=Math.min(this.maxOffset,Math.max(0,row-1)*this.stride);
  }
  visible() {
    const result:{index:number;box:Rect;hit:Rect}[]=[];
    const start=Math.floor(this.offset/this.stride);
    const end=Math.min(Math.ceil(this.count/this.columns),Math.ceil((this.offset+this.height)/this.stride));
    for(let row=start;row<end;row++)for(let col=0;col<this.columns;col++){
      const index=row*this.columns+col;if(index>=this.count)break;
      const box={x:this.left+col*(this.cardWidth+this.gap),y:this.top+row*this.stride-this.offset,w:this.cardWidth,h:this.stride-this.gap};
      const y=Math.max(this.top,box.y),h=Math.min(this.bottom,box.y+box.h)-y;
      if(h>0)result.push({index,box,hit:{...box,y,h}});
    }
    return result;
  }
}
