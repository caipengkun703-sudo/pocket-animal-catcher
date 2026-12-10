import {palePixel,paleEdges} from './polish-paint';
import type {AnimalCard,Rect} from './view-model';
import type {Ctx} from './paint';

export type LayerFactory=(width:number,height:number)=>HTMLCanvasElement|null;
/** One device-pixel-aligned texture. Only cells whose color or exposure changed get repainted. */
export class BoardTexture {
  private layer:HTMLCanvasElement|null=null;
  private draw:CanvasRenderingContext2D|null=null;
  private previous:number[]=[];
  private bottom:number[]=[];
  private identity='';
  private xEdges:number[]=[];
  private yEdges:number[]=[];
  private failed=false;
  private snapshot:readonly number[]|null=null;
  constructor(private factory?:LayerFactory){}
  release(){
    if(this.layer){this.layer.width=1;this.layer.height=1;}
    this.draw=null;this.snapshot=null;this.identity='';this.previous=[];this.bottom=[];
    this.xEdges=[];this.yEdges=[];
  }
  paint(ctx:Ctx,a:AnimalCard,grid:readonly number[],area:Rect,origin:{x:number;y:number},dpr:number,immutable=false) {
    if(!this.factory||this.failed)return false;
    const left=Math.round((origin.x+area.x)*dpr),top=Math.round((origin.y+area.y)*dpr);
    const width=Math.round((origin.x+area.x+area.w)*dpr)-left,height=Math.round((origin.y+area.y+area.h)*dpr)-top;
    const cols=a.level.board.width,rows=a.level.board.height,key=[a.levelId,width,height,cols,rows,dpr].join(':');
    if(key!==this.identity){
      try{
        if(!this.layer)this.layer=this.factory(width,height);
        if(!this.layer){this.failed=true;return false;}
        this.layer.width=width;this.layer.height=height;this.draw=this.layer.getContext('2d');if(!this.draw){this.failed=true;return false;}
      }catch{this.failed=true;return false;}
      this.xEdges=Array.from({length:cols+1},(_,i)=>Math.round((origin.x+area.x+i*area.w/cols)*dpr)-left);
      this.yEdges=Array.from({length:rows+1},(_,i)=>Math.round((origin.y+area.y+i*area.h/rows)*dpr)-top);
      this.previous=Array(grid.length).fill(-1);this.bottom=Array(cols).fill(-1);this.identity=key;this.snapshot=null;
    }
    const c=this.draw!;
    if(!immutable||grid!==this.snapshot)for(let col=0;col<cols;col++){
      let lowest=-1;for(let row=rows-1;row>=0;row--){if(grid[row*cols+col]>=0){lowest=row;break;}}
      const old=this.bottom[col];this.bottom[col]=lowest;
      for(let row=0;row<rows;row++){
        const i=row*cols+col,color=grid[i];
        if(this.previous[i]===color && (row===lowest)===(row===old))continue;
        this.previous[i]=color;
        const x=this.xEdges[col],y=this.yEdges[row],w=this.xEdges[col+1]-x,h=this.yEdges[row+1]-y;
        if(color<0){c.clearRect(x,y,w,h);continue;}
        c.fillStyle=a.level.palette[color];c.fillRect(x,y,w,h);
        if(palePixel(a.level.palette[color])){paleEdges(c,x,y,w,h);continue;}
        if(w>=4*dpr&&h>=4*dpr){
          const edge=Math.max(1,Math.round(Math.min(w,h)*.09));
          c.fillStyle='rgba(255,255,255,.34)';c.fillRect(x,y,w,edge);
          c.fillStyle='rgba(0,22,36,.22)';c.fillRect(x,y+h-edge,w,edge);
          if(row===lowest){c.strokeStyle='rgba(47,74,90,.32)';c.lineWidth=1;c.strokeRect(x+.5,y+.5,w-1,h-1);}
        }
      }
    }
    this.snapshot=immutable?grid:null;
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(this.layer!,left/dpr-origin.x,top/dpr-origin.y,width/dpr,height/dpr);ctx.restore();return true;
  }
}
