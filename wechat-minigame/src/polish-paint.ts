import {theme} from './rc2-theme';
import type {Ctx} from './paint';
import type {Rect} from './view-model';
export const uiFont='system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
// Measured from the shipped 510×229 alpha image: visible X bounds [2,508),
// longest opaque centre span [40,150). Excludes the tails and flying confetti.
export const ribbonCenter={x:255/510,y:95/229};
export function victoryTitle(c:Ctx,text:string,b:Rect){
  c.save(); c.font='700 22px '+uiFont;c.textBaseline='alphabetic';c.textAlign='left';c.fillStyle='#855015';
  const m=c.measureText(text),x=b.x+b.w*ribbonCenter.x,y=b.y+b.h*ribbonCenter.y;
  const has=Number.isFinite(m.actualBoundingBoxAscent)&&m.actualBoundingBoxAscent+m.actualBoundingBoxDescent>0&&Number.isFinite(m.actualBoundingBoxRight)&&Number.isFinite(m.actualBoundingBoxLeft);
  if(has)c.fillText(text,x-(m.actualBoundingBoxRight-m.actualBoundingBoxLeft)/2,y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  else {c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y);}
  c.restore();
}
function luminance(hex:string){
 const a=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return a[0]*.2126+a[1]*.7152+a[2]*.0722;
}
const background=luminance(theme.board), cache=new Map<string,boolean>();
export function palePixel(rgb:string){
 if(cache.has(rgb))return cache.get(rgb)!;
 const y=luminance(rgb),on=(Math.max(y,background)+.05)/(Math.min(y,background)+.05)<1.28;
 cache.set(rgb,on);return on;
}
export function paleEdges(c:Ctx,x:number,y:number,w:number,h:number){
 const u=Math.min(w,h),edge=u*.055,depth=u*.095;
 c.fillStyle='rgba(200,186,159,.76)';c.fillRect(x,y+h-depth,w,depth);
 c.fillStyle='rgba(200,186,159,.26)';c.fillRect(x+edge,y+h-depth*1.6,w-2*edge,depth*.6);
 c.strokeStyle='rgba(201,188,165,.78)';c.lineWidth=edge;c.strokeRect(x+edge/2,y+edge/2,w-edge,h-edge);
}
