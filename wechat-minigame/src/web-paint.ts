import {contrastInk} from './rc2-theme';
import {circle,label,roundPath,type Ctx} from './paint';
import type {Rect} from './view-model';
import type {SlotKind} from './web-layout';

type Fill=string|CanvasGradient;
const dark='#354039';
export function surface(c:Ctx,r:Rect,radius:number,fill:Fill,stroke?:string,lineWidth=1,shadow?:string,depth=0){
  if(shadow){roundPath(c,r.x,r.y+depth,r.w,r.h,radius);c.fillStyle=shadow;c.fill();}
  const inset=stroke?lineWidth/2:0;
  roundPath(c,r.x+inset,r.y+inset,r.w-2*inset,r.h-2*inset,Math.max(0,radius-inset));
  c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=lineWidth;c.stroke();}
}
export function vertical(c:Ctx,y:number,h:number,top:string,bottom:string):Fill{
  if(!c.createLinearGradient)return top;
  const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,top);g.addColorStop(1,bottom);return g;
}
export function webBall(c:Ctx,x:number,y:number,r:number,color:string,n:number,state:{open?:number;impact?:number}={}){
  const opening=Math.max(0,Math.min(1,state.open??0)),impact=state.impact??0;
  c.save();c.translate(x,y);c.scale(1+impact*.075,1+impact*.075);
  if(opening>.02){
    c.save();c.globalAlpha*=.65*opening;
    c.fillStyle=vertical(c,-r*2.35,r*2.4,'rgba(255,255,255,0)',color);
    c.beginPath();c.moveTo(-r*.9,-r*2.35);c.lineTo(r*.9,-r*2.35);c.lineTo(r*.29,1);c.lineTo(-r*.29,1);c.closePath();c.fill();c.restore();
  }
  c.save();c.shadowColor='rgba(39,58,48,.19)';c.shadowBlur=5;c.shadowOffsetY=3;
  c.beginPath();c.arc(0,0,r-1,0,Math.PI);c.closePath();c.fillStyle=vertical(c,0,r,'#fffdf6','#e4e2d7');c.fill();
  c.shadowColor='transparent';c.lineWidth=2;c.strokeStyle=dark;c.stroke();c.restore();
  c.save();
  c.translate(r*.8,-11*opening);c.rotate?.(opening*19*Math.PI/180);c.translate(-r*.8,0);
  c.beginPath();c.arc(0,0,r-1,Math.PI,Math.PI*2);c.closePath();c.fillStyle=color;c.fill();
  if(c.createRadialGradient){
    const shine=c.createRadialGradient(-r*.39,-r*.7,0,-r*.39,-r*.7,r*.67);shine.addColorStop(0,'rgba(255,255,255,.63)');shine.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=shine;c.fill();
  }
  c.strokeStyle=dark;c.lineWidth=2;c.stroke();
  c.beginPath();c.moveTo(-r+1,-.7);c.lineTo(r-1,-.7);c.lineWidth=2.5;c.stroke();c.restore();
  const cy=7*opening,rr=Math.min(13.5,r*.61)*(1-.1*opening);
  circle(c,0,cy,rr,'#354039');circle(c,0,cy,Math.max(1,rr-2.9),color);
  label(c,String(n),0,cy+.6,Math.min(15,r*.68),contrastInk(color),900,'center');c.restore();
}
const slotColors:Record<SlotKind,string>={normal:'#fffdf1',extra:'#e5b331',rescue:'#e9b339'};
export function slotRing(c:Ctx,x:number,y:number,r:number,kind:SlotKind){
  c.save();c.shadowColor='rgba(54,95,110,.20)';c.shadowBlur=r*.13;c.shadowOffsetY=r*.11;
  circle(c,x,y,r,slotColors[kind]);c.restore();
  if(kind==='extra')circle(c,x,y,r*.90,'#ffe49a');
  else if(kind==='rescue')circle(c,x,y,r*.934,'#fff6d7');
  circle(c,x,y,r*.84,vertical(c,y-r,2*r,'#91bdce','#dfedf0') as string);
}
// Painted after the shell so the outer rim also reads during its opening and completion pulse.
export function occupiedBonusRim(c:Ctx,x:number,y:number,r:number,kind:'extra'|'rescue'){
  c.save();c.lineWidth=r*.10;c.strokeStyle=slotColors[kind];
  c.beginPath();c.arc(x,y,r-c.lineWidth/2,0,Math.PI*2);c.stroke();c.restore();
}
export function webButton(c:Ctx,r:Rect,text:string,bg:string,fg:string,size=15,shadow?:string,depth=4,radius=12,border?:string){
  const glossy=!!shadow && depth>0 && /^#[0-9a-f]{6}$/i.test(bg);
  const tint=glossy?'#'+[1,3,5].map(i=>Math.round(parseInt(bg.slice(i,i+2),16)*.78+255*.22).toString(16).padStart(2,'0')).join(''):bg;
  surface(c,r,radius,glossy?vertical(c,r.y,r.h,tint,bg):bg,border,1,shadow,depth);
  label(c,text,r.x+r.w/2,r.y+r.h/2+.5,size,fg,shadow?800:650,'center');
}
