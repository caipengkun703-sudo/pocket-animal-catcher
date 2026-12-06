import type {NativeRaster} from './native-png';
import {binOf,gridExtent,hex,rgbAt,type Analysis,type Grid,type Rect} from './hd-analysis';
import {lab,deltaE00} from './palette-distance';
export type Method='nearest'|'vote'|'grid';
export type Board={size:number;height?:number;cells:number[];palette:string[];count:number;counts:number[]};
type Accent={x:number;y:number;label:number;area:number;rim:number};
// Small, enclosed, high-contrast islands can disappear even when their source colour is common (eye highlights).
function enclosedAccents(r:NativeRaster,labels:Uint8Array,light:number[]){
 const {width:w,height:h}=r,visited=new Uint8Array(labels.length),queue=new Int32Array(labels.length),accents:Accent[]=[],rimCounts=new Uint32Array(7);
 for(let start=0;start<labels.length;start++){
  if(visited[start]||!labels[start]||r.rgba[start*4+3]<128)continue;
  const label=labels[start];let head=0,tail=1,sumX=0,sumY=0,edges=0,contrast=0;rimCounts.fill(0);
  visited[start]=1;queue[0]=start;
  while(head<tail){
   const p=queue[head++],x=p%w,y=Math.floor(p/w);sumX+=x;sumY+=y;
   for(let dir=0;dir<4;dir++){
    const n=dir===0?(x?p-1:-1):dir===1?(x+1<w?p+1:-1):dir===2?p-w:p+w;
    const other=n<0||n>=labels.length||r.rgba[n*4+3]<128?0:labels[n];
    if(other!==label){edges++;rimCounts[other]++;if(other&&Math.abs(light[label-1]-light[other-1])>=30)contrast++;}
    else if(!visited[n]){visited[n]=1;queue[tail++]=n;}
   }
  }
  if(!edges||contrast/edges<.85||tail<labels.length*.00009||tail>labels.length*.018)continue;
  const cx=sumX/tail,cy=sumY/tail;let near=Infinity,anchor=start;
  for(let i=0;i<tail;i++){const p=queue[i],d=(p%w-cx)**2+(Math.floor(p/w)-cy)**2;if(d<near){near=d;anchor=p;}}
  accents.push({x:anchor%w+.5,y:Math.floor(anchor/w)+.5,label,area:tail,rim:rimCounts.indexOf(Math.max(...rimCounts))});
 }
 return accents.sort((a,b)=>b.area-a.area);
}
export function classify(r:NativeRaster,a:Analysis,palette:string[]){
 if(palette.length!==6||palette.some(v=>!/^#[\da-f]{6}$/i.test(v)))throw Error('调色板需要六个 RGB 颜色');
 const labs=palette.map(lab),colors=palette.map(c=>parseInt(c.slice(1),16));
 function nearest(rgb:number){const same=colors.indexOf(rgb);if(same>=0)return same;
  const value=lab(hex(rgb));let best=0,d=Infinity;labs.forEach((l,i)=>{const v=deltaE00(value,l);if(v<d){best=i;d=v;}});return best;
 }
 const byBin=new Uint8Array(32768);
 a.weights.forEach((w,k)=>{if(w)byBin[k]=nearest(a.reps[k]);});
 const exact=new Map((a.exactColors?a.groups.map(c=>c.rgb):colors).map(rgb=>[rgb,nearest(rgb)]));
 const labels=new Uint8Array(r.width*r.height),population=new Float64Array(6);let total=0;
 for(let p=0,i=0;p<labels.length;p++,i+=4){const d=r.rgba,alpha=d[i+3];if(!alpha)continue;
  const k=exact.get(rgbAt(d,i))??byBin[binOf(d[i],d[i+1],d[i+2])];
  labels[p]=k+1;population[k]+=alpha;total+=alpha;
 }
 return {labels,population:population.map(v=>total?v/total:0),accents:enclosedAccents(r,labels,labs.map(l=>l[0]))};
}
type Field={width:number;height:number;labels:Uint8Array;alpha?:Uint8ClampedArray};
function centre(field:Field,x:number,y:number){
 x=Math.floor(x);y=Math.floor(y);if(x<0||y<0||x>=field.width||y>=field.height)return 0;
 const p=y*field.width+x;return !field.alpha||field.alpha[4*p+3]>=128?field.labels[p]:0;
}
function vote(field:Field,x0:number,y0:number,x1:number,y1:number,boost:Float64Array,ink=0,outline?:Uint8Array,index=0){
 const left=Math.ceil(x0-.5),top=Math.ceil(y0-.5),right=Math.ceil(x1-.5),bottom=Math.ceil(y1-.5);
 if(left===right||top===bottom)return centre(field,(x0+x1)/2,(y0+y1)/2);
 const counts=new Float64Array(7);let visible=0;
 for(let y=Math.max(0,top);y<Math.min(field.height,bottom);y++)for(let x=Math.max(0,left);x<Math.min(field.width,right);x++){
  const p=y*field.width+x,label=field.labels[p];if(!label)continue;
  const weight=field.alpha?field.alpha[p*4+3]:255;counts[label]+=weight;visible+=weight;
 }
 const area=255*(right-left)*(bottom-top),inkPresent=ink&&counts[ink]>=.17*area&&counts[ink]>=.24*visible;
 if(outline&&inkPresent)outline[index]=ink;
 if(!visible||visible<area*(inkPresent ? .37 : .5))return 0;
 let best=1;for(let k=2;k<=6;k++)if(counts[k]*boost[k-1]>counts[best]*boost[best-1])best=k;
 return best;
}
function sample(field:Field,rect:Rect,size:number,method:Method,boost:Float64Array,ink=0,accents:Accent[]=[],rows=size){
 const unit=Math.max(rect.w/size,rect.h/rows),left=rect.x+(rect.w-size*unit)/2,top=rect.y+(rect.h-rows*unit)/2;
 const cells:number[]=[],counts=Array<number>(6).fill(0),outline=new Uint8Array(size*rows);
 for(let y=0;y<rows;y++)for(let x=0;x<size;x++){
  const sx=left+unit*x,sy=top+unit*y;
  const label=method==='nearest'?centre(field,sx+unit/2,sy+unit/2):vote(field,sx,sy,sx+unit,sy+unit,boost,ink,outline,y*size+x);
  cells.push(label-1);
 }
 if(method==='vote'){
  for(let i=0;i<cells.length;i++)if(outline[i]&&cells[i]>=0){
   const x=i%size,y=Math.floor(i/size);
   if(!x||!y||x===size-1||y===rows-1||cells[i-1]<0||cells[i+1]<0||cells[i-size]<0||cells[i+size]<0)cells[i]=ink-1;
  }
  for(const a of accents){
   const x=Math.floor((a.x-left)/unit),y=Math.floor((a.y-top)/unit);
   if(x<0||y<0||x>=size||y>=rows||a.area<unit*unit*.10)continue;
   if(ink&&a.rim===ink&&a.area<4*unit*unit){
    // Preserve the surrounding ink only in neighbours with measured ink support.
    for(let yy=Math.max(0,y-1);yy<=Math.min(rows-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(size-1,x+1);xx++){
     const j=yy*size+xx;if(outline[j]===ink&&cells[j]===a.label-1)cells[j]=ink-1;
    }
   }
   const i=y*size+x;if(cells[i]>=0)cells[i]=a.label-1;
  }
 }
 for(const k of cells)if(k>=0)counts[k]++;
 return {size,height:rows,cells,counts,count:counts.reduce((a,b)=>a+b,0)};
}
export function makeSampler(r:NativeRaster,mapped:ReturnType<typeof classify>,rect:Rect,g:Grid,palette:string[],features:boolean){
 if(![g.stepX,g.stepY].every(n=>Number.isInteger(n)&&n>=1)||![g.offsetX,g.offsetY].every(Number.isInteger))throw Error('网格尺寸及偏移必须是有效整数');
 const field:Field={width:r.width,height:r.height,labels:mapped.labels,alpha:r.rgba};
 const boost=mapped.population.map(freq=>features&&freq>0?1+Math.max(0,1-freq/.12)*.85:1);
 const light=palette.map(c=>lab(c)[0]),ordered=[...light].sort((a,b)=>a-b);
 const ink=features&&ordered[0]<35&&ordered[1]-ordered[0]>14?light.indexOf(ordered[0])+1:0;
 const plain=new Float64Array(6).fill(1),ext=gridExtent(rect,g);let gridField:Field|undefined;
 function render(size:number,method:Method,rows=size):Board{
  if(![size,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=64))throw Error('目标边长须为 1～64 的整数');
  if(method!=='grid')return {...sample(field,rect,size,method,boost,ink,features?mapped.accents:[],rows),palette};
  if(ext.w*ext.h>65536)throw Error('网格过密，请增加色块宽高或改用多数投票');
  if(!gridField){
   const labels=new Uint8Array(ext.w*ext.h);
   for(let y=0;y<ext.h;y++)for(let x=0;x<ext.w;x++){
    const l=ext.x+x*g.stepX,t=ext.y+y*g.stepY;
    labels[y*ext.w+x]=vote(field,Math.max(l,rect.x),Math.max(t,rect.y),Math.min(l+g.stepX,rect.x+rect.w),Math.min(t+g.stepY,rect.y+rect.h),plain);
   }
   gridField={width:ext.w,height:ext.h,labels};
  }
  return {...sample(gridField,{x:0,y:0,w:ext.w,h:ext.h},size,'vote',boost,0,[],rows),palette};
 }
 return {render,ext};
}
export function exactReconstruction(r:NativeRaster,board:Board,rect:Rect,g:Grid){
 const ext=gridExtent(rect,g);if(ext.w!==board.size||ext.h!==(board.height??board.size))return false;
 const palette=board.palette.map(s=>parseInt(s.slice(1),16));
 for(let y=0,i=0;y<r.height;y++)for(let x=0;x<r.width;x++,i+=4){
  const inside=x>=rect.x&&y>=rect.y&&x<rect.x+rect.w&&y<rect.y+rect.h;
  const k=inside?board.cells[Math.floor((y-ext.y)/g.stepY)*board.size+Math.floor((x-ext.x)/g.stepX)]:-1;
  if(k===-1?r.rgba[i+3]!==0:r.rgba[i+3]!==255||rgbAt(r.rgba,i)!==palette[k])return false;
 }
 return true;
}
