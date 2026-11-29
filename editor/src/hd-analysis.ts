import type {NativeRaster} from './native-png';
import {lab,deltaE00} from './palette-distance';
export type Rect={x:number;y:number;w:number;h:number};
export type Grid={stepX:number;stepY:number;offsetX:number;offsetY:number};
export const hex=(rgb:number)=>'#'+rgb.toString(16).padStart(6,'0');
export const rgbAt=(d:Uint8ClampedArray,i:number)=>d[i]*65536+d[i+1]*256+d[i+2];
export const binOf=(r:number,g:number,b:number)=>((r>>3)<<10)|((g>>3)<<5)|(b>>3);
const gcd=(a:number,b:number):number=>b?gcd(b,a%b):a;
const mod=(a:number,b:number)=>((a%b)+b)%b;
function edge(d:Uint8ClampedArray,i:number,j:number){
 const a=d[i+3],b=d[j+3];
 if(Math.abs(a-b)>96)return 1;
 if(Math.min(a,b)<64)return 0;
 return Math.max(Math.abs(d[i]-d[j]),Math.abs(d[i+1]-d[j+1]),Math.abs(d[i+2]-d[j+2]))>36?1:0;
}
function axis(weights:Float64Array,changes:Uint8Array){
 const positions:number[]=[];
 for(let i=1;i<changes.length;i++)if(changes[i])positions.push(i);
 let period=0;for(const x of positions)period=gcd(period,x-positions[0]);
 if(period>=2&&positions.length>=2)return {step:period,offset:positions[0]%period,exact:true,score:1};
 const n=weights.length,total=weights.reduce((a,b)=>a+b,0);
 let best={step:Math.max(1,Math.round(n/32)),offset:0,score:0,exact:false};
 if(!total)return best;
 for(let step=5;step<=Math.min(256,Math.floor(n/4));step++){
  const bins=new Float64Array(step);
  for(let x=1;x<n;x++)bins[x%step]+=weights[x];
  const radius=Math.min(3,Math.max(1,Math.round(step*.06))),chance=(2*radius+1)/step;
  let peak=0,phase=0;
  for(let p=0;p<step;p++){let mass=0;for(let j=-radius;j<=radius;j++)mass+=bins[mod(p+j,step)];
   if(mass>peak){peak=mass;phase=p;}}
  const score=(peak/total-chance)/(1-chance);
  if(score<.45||score<best.score-.006)continue;
  let support=0;
  for(let x=phase;x<n;x+=step){
   let w=0;for(let k=Math.max(1,x-radius);k<=Math.min(n-1,x+radius);k++)w+=weights[k];
   if(w>total*.007)support++;
  }
  if(support>=4)best={step,offset:phase,exact:false,score};
 }
 return best;
}
type Color={rgb:number;weight:number;lab:number[]};
export function analyseSource(r:NativeRaster){
 const {width:w,height:h,rgba:d}=r,weights=new Float64Array(32768),sr=weights.slice(),sg=weights.slice(),sb=weights.slice();
 const ex=new Float64Array(w),ey=new Float64Array(h),cx=new Uint8Array(w),cy=new Uint8Array(h);
 const exact=new Map<number,number>();let binary=true,minX=w,minY=h,maxX=-1,maxY=-1;
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
  const a=d[i+3],rgb=rgbAt(d,i);
  if(a){const bin=binOf(d[i],d[i+1],d[i+2]);weights[bin]+=a;sr[bin]+=d[i]*a;sg[bin]+=d[i+1]*a;sb[bin]+=d[i+2]*a;
   if(exact.size<=6)exact.set(rgb,(exact.get(rgb)??0)+a);
   if(a!==255)binary=false;
   if(a>=8){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  }
  if(x){const j=i-4;ex[x]+=edge(d,i,j);if(d[j+3]!==a||(a&&rgbAt(d,j)!==rgb))cx[x]=1;}
  if(y){const j=i-w*4;ey[y]+=edge(d,i,j);if(d[j+3]!==a||(a&&rgbAt(d,j)!==rgb))cy[y]=1;}
 }
 // Each bin is represented by a real source sample nearest its alpha-weighted centre.
 const reps=new Uint32Array(32768),distance=new Float64Array(32768).fill(Infinity);
 for(let k=0;k<weights.length;k++)if(weights[k]){sr[k]/=weights[k];sg[k]/=weights[k];sb[k]/=weights[k];}
 for(let i=0;i<d.length;i+=4){if(!d[i+3])continue;const k=binOf(d[i],d[i+1],d[i+2]);
  const e=(d[i]-sr[k])**2+(d[i+1]-sg[k])**2+(d[i+2]-sb[k])**2;
  if(e<distance[k]){distance[k]=e;reps[k]=rgbAt(d,i);}
 }
 const exactColors=exact.size<=6;
 const candidates=exactColors?[...exact].map(([rgb,weight])=>({rgb,weight})):
  Array.from(weights,(_,k)=>k).filter(k=>weights[k]).sort((a,b)=>weights[b]-weights[a]).slice(0,384).map(k=>({rgb:reps[k],weight:weights[k]}));
 const groups:Color[]=[];
 for(const item of candidates.sort((a,b)=>b.weight-a.weight)){
  const color={...item,lab:lab(hex(item.rgb))};
  const near=exactColors?undefined:groups.find(g=>deltaE00(g.lab,color.lab)<11);
  if(near)near.weight+=item.weight;else groups.push(color);
 }
 const x=axis(ex,cx),y=axis(ey,cy),exactGrid=binary&&exactColors&&x.exact&&y.exact;
 const bounds:Rect=maxX<0?{x:0,y:0,w,h}:{x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1};
 return {bounds,grid:{stepX:x.step,stepY:y.step,offsetX:x.offset,offsetY:y.offset},exactGrid,
  estimated:x.score>=.62&&y.score>=.62,groups,weights,reps,exactColors,
  extras:[...new Set([...candidates.map(c=>c.rgb),...exact.keys()])],sourceSlots:Math.min(6,exact.size)};
}
export type Analysis=ReturnType<typeof analyseSource>;
export function extractPalette(a:Analysis,locks:(string|null)[]=Array(6).fill(null)){
 const result=locks.map(v=>v?.toLowerCase()??null),used=result.filter((v):v is string=>!!v);
 const fallback=['#101e36','#fff5e1','#f93665','#e58116','#8174d7','#1cc3ad'];
 for(let i=0;i<6;i++)if(!result[i]){
  const taken=used.map(lab);let best:Color|undefined,score=-1;
  for(const c of a.groups){if(used.includes(hex(c.rgb)))continue;
   const apart=taken.length?Math.min(...taken.map(t=>deltaE00(t,c.lab))):35;
   const rank=Math.sqrt(c.weight)*Math.min(1,apart/32)**3;
   if(rank>score){best=c;score=rank;}
  }
  const additional=best?undefined:a.extras.find(rgb=>!used.includes(hex(rgb)));
  result[i]=best?hex(best.rgb):additional!==undefined?hex(additional):fallback.find(v=>!used.includes(v))!;
  used.push(result[i]!);
 }
 return result as string[];
}
export function gridExtent(rect:Rect,g:Grid){
 const col=Math.floor((rect.x-g.offsetX)/g.stepX),row=Math.floor((rect.y-g.offsetY)/g.stepY);
 return {x:g.offsetX+col*g.stepX,y:g.offsetY+row*g.stepY,
  w:Math.ceil((rect.x+rect.w-g.offsetX)/g.stepX)-col,h:Math.ceil((rect.y+rect.h-g.offsetY)/g.stepY)-row};
}
