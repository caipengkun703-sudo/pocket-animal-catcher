import {readFileSync} from 'node:fs';
import {importTypeScript} from '../../scripts/v0300/difficulty-audit-save.mjs';

const {GameView}=await importTypeScript('wechat-minigame/src/view.ts');
const level=JSON.parse(readFileSync(new URL('../../examples/v0236-acceptance/loss.json',import.meta.url),'utf8'));
export const card={levelId:'rc2-rescue-test',animalId:'animal-domestic-001',version:1,
  level:{...level,id:'rc2-rescue-test',order:1},name:'小鸡',category:'家养',categoryId:'domestic',
  displayNumber:1,unlocked:true,completed:false,collected:false};
export const viewport={width:390,height:844,top:88,bottom:34,left:0,right:0,pixelRatio:2};
export function board(rescueSlots,extra={}) {
  return {grid:[-1,-1,-1,2],queue:[[],[],[],[]],slots:Array(5).fill(null),rescueSlots,...extra};
}

// Record the native Canvas coordinates of rings, the lower half of each shell,
// and airborne pixels. These are the positions the player actually sees.
function recordingCanvas(){
  const paints=[],pixels=[],shells=[],stack=[],marks=[];
  let circle=null,corners=[];
  const point=(x,y)=>({x:c.originX+x*c.sx,y:c.originY+y*c.sy});
  const c={canvas:{width:780,height:1688},globalAlpha:1,fillStyle:'',shadowBlur:0,shadowColor:'',
    originX:0,originY:0,sx:1,sy:1,measureText:t=>({width:t.length*10}),
    save(){stack.push([this.originX,this.originY,this.sx,this.sy,this.globalAlpha,this.fillStyle,this.shadowBlur,this.shadowColor,this.strokeStyle,this.lineWidth]);},
    restore(){[this.originX,this.originY,this.sx,this.sy,this.globalAlpha,this.fillStyle,this.shadowBlur,this.shadowColor,this.strokeStyle,this.lineWidth]=stack.pop();},
    translate(x,y){this.originX+=x*this.sx;this.originY+=y*this.sy;},
    scale(x,y){this.sx*=x;this.sy*=y;},
    beginPath(){circle=null;corners=[];},
    arc(x,y,r,start,end){circle={...point(x,y),r:r*this.sx,start,end};},
    arcTo(x,y){corners.push(point(x,y));},
    fillText(text,x,y){marks.push({type:'text',text,...point(x,y),color:this.fillStyle});},
    stroke(){
      if(circle&&['#e5b331','#e9b339'].includes(this.strokeStyle)){
        marks.push({type:'rim',...circle,width:this.lineWidth*this.sx,color:this.strokeStyle});
      }
    },
    fill(){
      if(circle){
        const {x,y,r,start,end}=circle;
        if(['#e9b339','#e5b331','#fffdf1','#fff3cf'].includes(this.fillStyle)){
          paints.push({x,y,r,color:this.fillStyle,alpha:this.globalAlpha});
        }
        if(this.fillStyle==='#fffdf6'&&start===0&&end===Math.PI){
          shells.push({x,y,r,alpha:this.globalAlpha});
        }
      }
      if(this.shadowBlur===4&&this.shadowColor===this.fillStyle&&corners.length===4){
        pixels.push({x:(corners[0].x+corners[2].x)/2,y:(corners[0].y+corners[2].y)/2,color:this.fillStyle});
      }
    }
  };
  const ctx=new Proxy(c,{get(o,k){
    if(k in o)return o[k];
    if(k==='createLinearGradient'||k==='createRadialGradient')return undefined;
    return ()=>{};
  }});
  return {ctx,paints,pixels,shells,marks};
}
export function mount(screenSize=viewport){
  const {ctx,paints,pixels,shells,marks}=recordingCanvas(),view=new GameView(ctx,()=>null);
  const model={screen:'play',cards:[card],selectedId:card.levelId,economy:{rescue:{used:1}},
    inventory:{undo:1,net:1,extra:1,grab:1},grabMode:false,sound:true,music:true};
  function draw(state,now,screen='play',overrides={}){
    paints.length=0; pixels.length=0; shells.length=0; marks.length=0;
    const redraw=view.draw({...model,runtime:state,screen,...overrides},screenSize,now);
    return {redraw,rings:paints.filter(p=>p.color==='#e9b339'),
      normal:paints.filter(p=>p.color==='#fffdf1'||p.color==='#e5b331'),links:paints.filter(p=>p.color==='#fff3cf'),
      picks:view.regions.filter(r=>r.action.type==='pick').map(r=>({...r})),
      shells:shells.slice(),pixels:pixels.slice(),marks:marks.slice(),origin:{x:view.frame.x,y:view.frame.y},
      board:view.geometry.layout.board,queue:view.geometry.layout.queue};
  }
  return {view,draw};
}
export function withSlots(count,balls){
  const queue=[[{id:90,c:0,n:1,bond:91}],[{id:91,c:2,n:1,bond:90}],[],[]];
  return board(balls,{grid:card.level.board.cells.slice(),slots:Array(count).fill(null),queue});
}
