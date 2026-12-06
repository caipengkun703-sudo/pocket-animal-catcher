import {decodeNativePng,type NativeRaster} from './native-png';
import {analyseSource,extractPalette,gridExtent,type Analysis,type Grid,type Rect} from './hd-analysis';
import {classify,makeSampler,exactReconstruction,type Board,type Method} from './hd-sampling';
import {decodeSafely,parseImageHeader,MAX_UPLOAD_BYTES} from './safe-image';
import {fullCrop,imagePlan} from './image-geometry';
import {ordinaryMask,ordinarySample} from './ordinary-sampling';
import type {ImageConversionOptions} from './image-conversion';

export type Settings={size:number;height?:number;method:Method;grid:Grid;trim:boolean;features:boolean;palette:string[];compare:boolean};
export type Ready={width:number;height:number;rgba:Uint8ClampedArray;grid:Grid;estimated:boolean;exact:boolean;bounds:Rect;palette:string[];sourcePalette:string[];natural:{w:number;h:number}};
export type Result={board:Board;sizes:Board[];methods:{name:string;board:Board}[];verified:boolean;ext:{w:number;h:number};rect:Rect};
let file:File,source:NativeRaster,analysis:Analysis,previous='',labels:ReturnType<typeof classify>,ordinary:OffscreenCanvas|undefined;
const defaults:ImageConversionOptions={background:'corners',tolerance:44,alphaThreshold:80,paletteMode:'extract',existingPalette:['#101e36','#fff5e1','#f93665','#e58116','#8174d7','#1cc3ad']};
async function original(f:File):Promise<NativeRaster>{
 if(f.size>MAX_UPLOAD_BYTES)throw Error('高清图片最大 10 MB');
 const h=parseImageHeader(new Uint8Array(await f.slice(0,262144).arrayBuffer()),f.size);
 if(h.width*h.height>8388608||Math.max(h.width,h.height)>8192)throw Error('高清模式支持最多 8388608 像素、单边 8192；请先裁剪原图');
 if(h.format==='png')return decodeNativePng(new Uint8Array(await f.arrayBuffer()),8388608);
 const bitmap=await createImageBitmap(f,{imageOrientation:'from-image'});
 try{const c=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=c.getContext('2d')!;
  ctx.drawImage(bitmap,0,0);return {width:c.width,height:c.height,rgba:ctx.getImageData(0,0,c.width,c.height).data};
 }finally{bitmap.close();}
}
async function legacy(size:number,height=size):Promise<Board>{
 if(!ordinary){const {bitmap}=await decodeSafely(file);
  try{ordinary=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=ordinary.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(bitmap,0,0);ordinaryMask(ctx,ordinary.width,ordinary.height,defaults);}
  finally{bitmap.close();}
 }
 const result=ordinarySample(new OffscreenCanvas(size,height).getContext('2d',{willReadFrequently:true})!,ordinary,size,imagePlan(fullCrop(),ordinary.width,ordinary.height,size,'contain',height),defaults,height);
 return {...result,size,height,counts:result.palette.map((_,k)=>result.cells.filter(c=>c===k).length)};
}
self.onmessage=async({data})=>{
 try{
  if(data.kind==='open'){
   file=data.file;source=await original(file);analysis=analyseSource(source);
   const full={x:0,y:0,w:source.width,h:source.height};
   const palette=extractPalette(analysis);
   const info:Ready={width:source.width,height:source.height,rgba:source.rgba,grid:analysis.grid,estimated:analysis.estimated,exact:analysis.exactGrid,
    bounds:analysis.bounds,palette,sourcePalette:palette.slice(0,analysis.sourceSlots),natural:gridExtent(full,analysis.grid)};
   self.postMessage({kind:'ready',info});return;
  }
  if(data.kind==='extract'){self.postMessage({kind:'palette',id:data.id,palette:extractPalette(analysis,data.locks)});return;}
  const s:Settings=data.settings,key=s.palette.join('');
  if(key!==previous){labels=classify(source,analysis,s.palette);previous=key;}
  const rect=s.trim?analysis.bounds:{x:0,y:0,w:source.width,h:source.height};
  const sampler=makeSampler(source,labels,rect,s.grid,s.palette,s.features);
  const board=sampler.render(s.size,s.method,s.height);
  const verified=s.method==='grid'&&exactReconstruction(source,board,rect,s.grid);
  const result:Result={board,verified,ext:sampler.ext,rect,methods:[],sizes:[]};
  if(s.compare){
   for(const method of ['nearest','vote','grid'] as const){
    if(method==='grid'&&sampler.ext.w*sampler.ext.h>65536)continue;
    result.methods.push({name:{nearest:'最近邻',vote:'色块投票',grid:'网格还原'}[method],board:method===s.method?board:sampler.render(s.size,method,s.height)});
   }
   result.methods.push({name:'普通转换 · 默认参数',board:await legacy(s.size,s.height)});
   result.sizes=[...new Set([22,26,28,32,s.size])].map(n=>n===s.size?board:sampler.render(n,s.method));
  }
  self.postMessage({kind:'result',id:data.id,result});
 }catch(e){self.postMessage({kind:'error',id:data.id,message:(e as Error).message});}
};
