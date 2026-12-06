export type Crop={x:number;y:number;w:number;h:number};
export type Point={x:number;y:number};
export type Rect={x:number;y:number;w:number;h:number};
export const fullCrop=():Crop=>({x:0,y:0,w:1,h:1});
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function normalizeCrop(c:Crop):Crop{
 if(![c.x,c.y,c.w,c.h].every(Number.isFinite)||c.w<=0||c.h<=0)throw Error('裁剪范围无效');
 const w=clamp(c.w,.000001,1),h=clamp(c.h,.000001,1);
 // Preserve in-range pointer coordinates exactly; subtracting from one first
 // can shift a valid boundary selection by floating-point rounding.
 return {x:c.x<0?0:c.x+w>1?1-w:c.x,y:c.y<0?0:c.y+h>1?1-h:c.y,w,h};
}
export function dragCrop(a:Point,b:Point,imageWidth:number,imageHeight:number):Crop|null{
 if(![a.x,a.y,b.x,b.y].every(Number.isFinite))return null;
 const x1=clamp(a.x,0,1),y1=clamp(a.y,0,1),x2=clamp(b.x,0,1),y2=clamp(b.y,0,1);
 const w=Math.abs(x2-x1),h=Math.abs(y2-y1);
 if(w*imageWidth<1||h*imageHeight<1)return null;
 return normalizeCrop({x:Math.min(x1,x2),y:Math.min(y1,y2),w,h});
}
export const cropControls=(c:Crop)=>({zoom:100/Math.max(c.w,c.h),centerX:(c.x+c.w/2)*100,centerY:(c.y+c.h/2)*100});
export function zoomCrop(c:Crop,value:number):Crop{
 if(!Number.isFinite(value)||value<100||value>100_000_000)throw Error('裁剪缩放超出有效范围');
 const factor=cropControls(c).zoom/value,w=c.w*factor,h=c.h*factor;
 return normalizeCrop({x:c.x+c.w/2-w/2,y:c.y+c.h/2-h/2,w,h});
}
export function centerCrop(c:Crop,axis:'x'|'y',percent:number):Crop{
 if(!Number.isFinite(percent)||percent<0||percent>100)throw Error('裁剪中心须为 0%～100%');
 return normalizeCrop({...c,[axis]:percent/100-(axis==='x'?c.w:c.h)/2});
}
export function containRect(width:number,height:number,size:number,rows=size):Rect{
 if(![width,height,size,rows].every(v=>Number.isFinite(v)&&v>0))throw Error('图像尺寸无效');
 const ratio=Math.min(size/width,rows/height),w=width*ratio,h=height*ratio;
 return {x:(size-w)/2,y:(rows-h)/2,w,h};
}
/** Canvas overlay and conversion both use this exact source/destination plan. */
export function imagePlan(c:Crop,width:number,height:number,size:number,fit:'contain'|'cover',rows=size){
 const normalized=normalizeCrop(c);let source={x:normalized.x*width,y:normalized.y*height,w:normalized.w*width,h:normalized.h*height};
 if(fit==='cover'){
  const scale=Math.min(source.w/size,source.h/rows),w=scale*size,h=scale*rows;source={x:source.x+(source.w-w)/2,y:source.y+(source.h-h)/2,w,h};
  return {source,destination:{x:0,y:0,w:size,h:rows}};
 }
 if(fit!=='contain')throw Error('无效的图像适配模式');
 return {source,destination:containRect(source.w,source.h,size,rows)};
}
export function imagePoint(clientX:number,clientY:number,rect:{left:number;top:number;width:number;height:number},width:number,height:number,allowOutside=false):Point|null{
 const displayed=containRect(width,height,400),x=(clientX-rect.left)/rect.width*400,y=(clientY-rect.top)/rect.height*400;
 const px=(x-displayed.x)/displayed.w,py=(y-displayed.y)/displayed.h;
 if(!allowOutside&&(px<0||py<0||px>1||py>1))return null;
 return {x:clamp(px,0,1),y:clamp(py,0,1)};
}
export function targetRange(min:number,max:number,size:number,height=size){
 if(![size,height].every(n=>Number.isInteger(n)&&n>=1&&n<=64))throw Error('画布边长必须为 1～64 的整数');
 if(!Number.isInteger(min)||!Number.isInteger(max)||min<0||min>max||max>size*height)throw Error(`目标数量须满足 0 ≤ 最小值 ≤ 最大值 ≤ ${size*height}（画布容量）`);
 return {min,max};
}
export function boundedTarget(min:number,max:number,size:number,height=size){const capacity=size*height;return {min:clamp(min,0,capacity),max:clamp(max,clamp(min,0,capacity),capacity)};}
