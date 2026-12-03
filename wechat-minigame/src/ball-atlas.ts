import type {LayerFactory} from './board-texture';
import type {Ctx} from './paint';
import {webBall} from './web-paint';

/** CSS opacity applies once to the whole sphere. Cache static queue spheres on one transparent atlas. */
export class BallAtlas {
  private layer:HTMLCanvasElement|null=null;
  private context:CanvasRenderingContext2D|null=null;
  private cell=0;
  private slots=new Map<string,number>();
  private next=0;
  private unavailable=false;
  constructor(private create?:LayerFactory){}
  release(){
    if(this.layer){this.layer.width=1;this.layer.height=1;}
    this.context=null;this.slots.clear();this.cell=0;this.next=0;
  }
  draw(c:Ctx,x:number,y:number,r:number,color:string,n:number,dpr:number){
    if(!this.create||this.unavailable){webBall(c,x,y,r,color,n);return;}
    const pad=7,size=Math.ceil((r+pad)*2*dpr);
    if(this.cell!==size){
      try{
        this.layer??=this.create(size*6,size*4);if(!this.layer)throw Error('no layer');
        this.layer.width=size*6;this.layer.height=size*4;this.context=this.layer.getContext('2d');
        if(!this.context)throw Error('no 2D layer');
      }catch{this.unavailable=true;webBall(c,x,y,r,color,n);return;}
      this.cell=size;this.next=0;this.slots.clear();
    }
    const key=color+'/'+n;let slot=this.slots.get(key);
    if(slot===undefined){
      slot=this.next;this.next=(slot+1)%24;
      for(const [name,used] of this.slots){if(used===slot){this.slots.delete(name);break;}}
      this.slots.set(key,slot);const px=slot%6*size,py=Math.floor(slot/6)*size,layer=this.context!;
      layer.clearRect(px,py,size,size);layer.save();layer.translate(px+size/2,py+size/2);layer.scale(dpr,dpr);
      webBall(layer,0,0,r,color,n);layer.restore();
    }
    const side=size/dpr;
    c.drawImage(this.layer!,slot%6*size,Math.floor(slot/6)*size,size,size,x-side/2,y-side/2,side,side);
  }
}
