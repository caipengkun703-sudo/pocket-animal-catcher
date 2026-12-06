import type {NativeRaster} from './native-png';
const hex=(rgb:number)=>'#'+rgb.toString(16).padStart(6,'0');
export function inspectRaster(source:NativeRaster) {
  const {rgba,width,height}=source;
  const colors=new Set<number>(),palette:string[]=[];
  let transparent=0,semi=0,opaque=0;
  for(let i=0;i<rgba.length;i+=4) {
    if(rgba[i+3]===0) {transparent++;continue;}
    if(rgba[i+3]!==255) semi++; else opaque++;
    const rgb=rgba[i]*65536+rgba[i+1]*256+rgba[i+2];
    if(!colors.has(rgb)&&palette.length<6) palette.push(hex(rgb));
    colors.add(rgb);
  }
  const problems:string[]=[];
  if(![width,height].every(n=>Number.isInteger(n)&&n>=1&&n<=64)) problems.push('画布宽高必须在 1～64 之间。');
  if(semi) problems.push('发现 '+semi+' 个半透明像素，请先处理透明度。');
  if(colors.size>6) problems.push('有效颜色超过六种，请切换普通图片转换或修改素材。');
  return {transparent,semi,opaque,colors:colors.size,palette,problems};
}
export function nativeBoard(source:NativeRaster, fallback:string[], size=source.width,height=size===source.width?source.height:size) {
  const stats=inspectRaster(source);
  if(stats.problems.length) throw Error(stats.problems.join(' '));
  if(![size,height].every(n=>Number.isInteger(n)&&n>=1&&n<=64)) throw Error('画布边长必须为 1～64 的整数');
  const palette=Array.from(new Set([...stats.palette,...fallback.filter(s=>/^#[0-9a-f]{6}$/i.test(s)).map(s=>s.toLowerCase()),
    '#000000','#ffffff','#ef476f','#118ab2','#ffd166','#06d6a0'])).slice(0,6);
  const cells:number[]=[],counts=Array<number>(6).fill(0);
  for(let y=0;y<height;y++) for(let x=0;x<size;x++) {
    const index=size===source.width&&height===source.height?y*size+x:
      Math.floor((y+.5)*source.height/height)*source.width+Math.floor((x+.5)*source.width/size);
    const i=index*4,d=source.rgba;
    const k=d[i+3]===0?-1:palette.indexOf(hex(d[i]*65536+d[i+1]*256+d[i+2]));
    cells.push(k); if(k>=0) counts[k]++;
  }
  return {size,height,cells,palette,counts,count:counts.reduce((a,b)=>a+b,0)};
}
export function restorePixels(board:{size:number;height?:number;palette:string[];cells:number[]}):NativeRaster {
  const rgba=new Uint8ClampedArray(board.cells.length*4);
  board.cells.forEach((k,i)=>{
    if(k===-1) return;
    const rgb=parseInt(board.palette[k].slice(1),16);
    rgba.set([rgb>>>16,(rgb>>>8)&255,rgb&255,255],i*4);
  });
  return {width:board.size,height:board.height??board.size,rgba};
}
export function comparePixels(a:NativeRaster,b:NativeRaster) {
  let difference=0,maskDifference=0,visible=0,matchingColors=0,total=0;
  for(let y=0;y<Math.max(a.height,b.height);y++) for(let x=0;x<Math.max(a.width,b.width);x++) {
    const inA=x<a.width&&y<a.height,inB=x<b.width&&y<b.height;
    if(!inA&&!inB) continue;
    total++;
    const ai=(y*a.width+x)*4,bi=(y*b.width+x)*4;
    const av=inA&&a.rgba[ai+3]>0,bv=inB&&b.rgba[bi+3]>0;
    if(av||bv) visible++;
    if(av!==bv) maskDifference++;
    const equal=av&&bv&&[0,1,2,3].every(ch=>a.rgba[ai+ch]===b.rgba[bi+ch]);
    if(equal) matchingColors++;
    if(inA!==inB||((av||bv)&&!equal)) difference++;
  }
  return {difference,total,pixelRate:1-difference/total,visibleRate:visible?1-maskDifference/visible:1,
    colorRate:visible?matchingColors/visible:1,transparentRate:1-maskDifference/total};
}
