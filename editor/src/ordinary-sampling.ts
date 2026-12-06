import {maskBackground,convertImageData,type ImageConversionOptions} from './image-conversion';
import type {Rect} from './image-geometry';
type Context=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
export function ordinaryMask(ctx:Context,w:number,h:number,opts:ImageConversionOptions){
 const source=ctx.getImageData(0,0,w,h),masked=maskBackground(source.data,w,h,opts);
 for(let i=0;i<masked.mask.length;i++)if(masked.mask[i])source.data[4*i+3]=0;
 ctx.putImageData(source,0,0);return masked.warnings;
}
export function ordinarySample(ctx:Context,image:CanvasImageSource,n:number,plan:{source:Rect;destination:Rect},opts:ImageConversionOptions,rows=n){
 const {source:s,destination:d}=plan;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(image,s.x,s.y,s.w,s.h,d.x,d.y,d.w,d.h);
 return convertImageData(ctx.getImageData(0,0,n,rows),{...opts,background:'alpha'});
}
