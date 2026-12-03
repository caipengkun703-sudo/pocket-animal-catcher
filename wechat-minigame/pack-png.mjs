import {crc32,deflateSync,inflateSync} from 'node:zlib';
import assert from 'node:assert/strict';

// Only replace the zlib transport of the existing scanlines. Keep IHDR,
// ancillary chunks (including colour metadata), filters and every sample byte.
export function packPng(source){
  const parts=[],images=[];
  for(let i=8;i<source.length;){
    const length=source.readUInt32BE(i);
    const end=i+length+12;
    assert(end<=source.length,'Truncated source PNG');
    const name=source.toString('ascii',i+4,i+8);
    if(name==='IDAT'){
      images.push(source.subarray(i+8,end-4));
      if(images.length===1)parts.push(null);
    }else parts.push(source.subarray(i,end));
    i=end;
  }
  assert(images.length>0,'Missing PNG image data');
  const filtered=inflateSync(Buffer.concat(images));
  const payload=deflateSync(filtered,{level:9});
  const chunk=Buffer.alloc(12+payload.length);
  chunk.writeUInt32BE(payload.length);
  chunk.write('IDAT',4,'ascii');
  payload.copy(chunk,8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
  const result=Buffer.concat([source.subarray(0,8),...parts.map(part=>part??chunk)]);
  return result.length<source.length?result:source;
}
