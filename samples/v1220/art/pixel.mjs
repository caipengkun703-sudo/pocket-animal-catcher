// Native six-index editor raster compiler. Run with the level's art JSON on stdin.
import { readFileSync,writeFileSync } from 'node:fs';
import {crc32,deflateSync} from 'node:zlib';
const data=JSON.parse(readFileSync(0,'utf8').trim()),{rows,palette}=data;
const name=process.argv[2]||data.id,path=ext=>new URL(name+ext,import.meta.url);
const u=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(type,bytes){const block=Buffer.concat([Buffer.from(type),bytes]);return Buffer.concat([u(bytes.length),block,u(crc32(block))])}
function pixels(scale){
 const w=rows[0].length*scale,h=rows.length*scale;
 const stream=Buffer.alloc((w*4+1)*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const cell=rows[Math.floor(y/scale)][Math.floor(x/scale)];
 if(cell!=='.')stream.writeUInt32BE(parseInt(palette[cell].slice(1)+'FF',16),1+(4*w+1)*y+4*x)
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([u(w),u(h),Buffer.from([8,6,0,0,0])])),chunk('IDAT',deflateSync(stream)),chunk('IEND',Buffer.alloc(0))])
}
writeFileSync(path('.png'),pixels(1));writeFileSync(path('-large.png'),pixels(12));
writeFileSync(path('.json'),JSON.stringify(data,null,2)+'\n');
