import {deflateSync,crc32} from 'node:zlib';
export function pngChunk(tag,data){
 const id=Buffer.from(tag),body=Buffer.from(data),size=Buffer.alloc(4),crc=Buffer.alloc(4);
 size.writeUInt32BE(body.length);crc.writeUInt32BE(crc32(Buffer.concat([id,body])));
 return Buffer.concat([size,id,body,crc]);
}
/** Hand-defined encoded scanlines for format-edge fixtures, independent of the application decoder. */
export function png({width=1,height=1,type=6,depth=8,interlace=0,raw=[0,255,255,255,255],extra=[]}={}){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);
 header.set([depth,type,0,0,interlace],8);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',header),
  ...extra.map(([tag,data])=>pngChunk(tag,data)),pngChunk('IDAT',deflateSync(Buffer.from(raw))),pngChunk('IEND',[])]);
}
export function excessColors(){
 return png({width:3,height:3,type:2,raw:Array.from({length:3},(_,y)=>[0,...Array.from({length:3},(_,x)=>[y*3+x,100,200]).flat()]).flat()});
}
