export const MAX_UPLOAD_BYTES=10*1024*1024;
export const MAX_DECODE_EDGE=1536;
export const MAX_SOURCE_PIXELS=100_000_000;
const HEADER_BYTES=256*1024;
export type ImageHeader={width:number;height:number;format:'png'|'jpeg'|'webp';orientation:number};
const invalid=()=>new Error('图片文件头损坏、不完整或格式不受支持，请使用标准 PNG、JPEG 或 WebP');
/** Bounded header parsing; no full-resolution pixel allocation. */
export function parseImageHeader(bytes:Uint8Array,totalBytes=bytes.length):ImageHeader{
 const need=(p:number,n:number)=>{if(p<0||p+n>bytes.length)throw invalid();};
 const u16=(p:number)=>{need(p,2);return bytes[p]*256+bytes[p+1];};
 const u32be=(p:number)=>{need(p,4);return bytes[p]*0x1000000+bytes[p+1]*65536+bytes[p+2]*256+bytes[p+3];};
 const u32le=(p:number)=>{need(p,4);return bytes[p]+bytes[p+1]*256+bytes[p+2]*65536+bytes[p+3]*0x1000000;};
 const u24le=(p:number)=>{need(p,3);return bytes[p]+bytes[p+1]*256+bytes[p+2]*65536;};
 const str=(p:number,n:number)=>{need(p,n);return String.fromCharCode(...bytes.slice(p,p+n));};
 const result=(width:number,height:number,format:ImageHeader['format'],orientation=1)=>{
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw invalid();
  return {width,height,format,orientation};
 };
 if(bytes.length<12)throw invalid();
 if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)){
  need(0,33);if(u32be(8)!==13||str(12,4)!=='IHDR'||bytes[26]!==0||bytes[27]!==0||bytes[28]>1)throw invalid();
  return result(u32be(16),u32be(20),'png');
 }
 if(bytes[0]===255&&bytes[1]===216){
  let p=2,orientation=1;
  while(p<bytes.length){
   if(bytes[p++]!==255)throw invalid();while(p<bytes.length&&bytes[p]===255)p++;
   need(p,1);const marker=bytes[p++];
   if(marker===217||marker===218)break;
   if(marker===216||marker===1||(marker>=208&&marker<=215))continue;
   const length=u16(p);if(length<2||p+length>totalBytes)throw invalid();need(p,length);
   if(marker===0xe1&&length>=16&&str(p+2,6)==='Exif\0\0')orientation=exifOrientation(bytes,p+8,p+length);
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
    if(length<8||bytes[p+7]<1||length<8+3*bytes[p+7])throw invalid();
    const width=u16(p+5),height=u16(p+3);
    return orientation>=5&&orientation<=8?result(height,width,'jpeg',orientation):result(width,height,'jpeg',orientation);
   }
   p+=length;
  }
  throw Error('未在前 256 KB 内找到完整 JPEG 尺寸头；图片可能损坏或元数据过大');
 }
 if(str(0,4)==='RIFF'&&str(8,4)==='WEBP'){
  const end=u32le(4)+8;if(end>totalBytes||end<20)throw invalid();let p=12;
  while(p+8<=Math.min(bytes.length,end)){
   const kind=str(p,4),length=u32le(p+4),start=p+8;
   if(start+length>end)throw invalid();
   if(kind==='VP8X'){
    if(length!==10)throw invalid();need(start,10);
    if(bytes[start]&2)throw Error('暂不支持动画 WebP，请选择静态动物图片');
    return result(1+u24le(start+4),1+u24le(start+7),'webp');
   }
   if(kind==='VP8L'){
    if(length<5)throw invalid();need(start,5);if(bytes[start]!==0x2f||(bytes[start+4]>>5)!==0)throw invalid();
    return result(1+(((bytes[start+2]&0x3f)<<8)|bytes[start+1]),1+(((bytes[start+4]&0x0f)<<10)|(bytes[start+3]<<2)|(bytes[start+2]>>6)),'webp');
   }
   if(kind==='VP8 '){
    if(length<10)throw invalid();need(start,10);
    if((bytes[start]&1)||bytes[start+3]!==0x9d||bytes[start+4]!==1||bytes[start+5]!==0x2a)throw invalid();
    return result((bytes[start+6]|bytes[start+7]<<8)&0x3fff,(bytes[start+8]|bytes[start+9]<<8)&0x3fff,'webp');
   }
   p=start+length+(length%2);
  }
 }
 throw invalid();
}
function exifOrientation(bytes:Uint8Array,start:number,end:number){
 if(start+8>end)return 1;const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),little=bytes[start]===0x49&&bytes[start+1]===0x49;
 if(!little&&!(bytes[start]===0x4d&&bytes[start+1]===0x4d))return 1;
 if(view.getUint16(start+2,little)!==42)return 1;const ifd=start+view.getUint32(start+4,little);
 if(ifd<start||ifd+2>end)return 1;const count=view.getUint16(ifd,little);
 for(let i=0;i<count;i++){const p=ifd+2+i*12;if(p+12>end)break;if(view.getUint16(p,little)===0x112&&view.getUint16(p+2,little)===3&&view.getUint32(p+4,little)===1){const value=view.getUint16(p+8,little);return value>=1&&value<=8?value:1;}}
 return 1;
}
export async function readImageDimensions(file:File):Promise<{width:number;height:number}>{
 const {width,height}=parseImageHeader(new Uint8Array(await file.slice(0,HEADER_BYTES).arrayBuffer()),file.size);return {width,height};
}
export async function decodeSafely(file:File):Promise<{bitmap:ImageBitmap;originalWidth:number;originalHeight:number;sampled:boolean}>{
 if(file.size>MAX_UPLOAD_BYTES)throw Error('图片不得超过 10 MB');if(!file.size)throw Error('图片为空');
 if(file.type&&!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('仅支持 PNG、JPEG、WebP 图片');
 const header=parseImageHeader(new Uint8Array(await file.slice(0,HEADER_BYTES).arrayBuffer()),file.size);
 const mime={png:'image/png',jpeg:'image/jpeg',webp:'image/webp'}[header.format];
 if(file.type&&file.type!==mime)throw Error('图片 MIME 类型与文件头不一致，请重新导出正确格式');
 const {width,height}=header;
 if(width>50000||height>50000||width*height>MAX_SOURCE_PIXELS)throw Error('图片分辨率过高，超过安全处理限制（1 亿像素 / 单边 50000）');
 const factor=Math.min(1,MAX_DECODE_EDGE/Math.max(width,height)),targetWidth=Math.max(1,Math.round(width*factor)),targetHeight=Math.max(1,Math.round(height*factor));
 if(typeof createImageBitmap!=='function')throw Error('当前浏览器不支持缩放解码，请更新浏览器');
 try{
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image',resizeWidth:targetWidth,resizeHeight:targetHeight,resizeQuality:'high'});
  if(bitmap.width!==targetWidth||bitmap.height!==targetHeight){bitmap.close();throw Error('解码尺寸异常');}
  return {bitmap,originalWidth:width,originalHeight:height,sampled:factor<1};
 }catch{throw Error('图片解码失败，文件可能损坏或浏览器不支持此编码，请重新导出 PNG、JPEG 或静态 WebP');}
}
