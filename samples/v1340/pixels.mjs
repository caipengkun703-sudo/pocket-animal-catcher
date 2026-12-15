// Lossless native game asset export. Only render 12x pixel tiles missing from Stage 3.3.
// Node.js 24 built-ins. No image resampling library and no palette conversion.
import {deflateSync,inflateSync,crc32} from 'node:zlib'
import assert from 'node:assert/strict'
const sig=Buffer.from([137,80,78,71,13,10,26,10])
const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function block(type,data){
 const stream=Buffer.concat([Buffer.from(type),data])
 return Buffer.concat([uint(data.length),stream,uint(crc32(stream))])
}
export function export12(a){
 const w=a.rows[0].length*12,h=a.rows.length*12
 const raw=Buffer.alloc((w*4+1)*h),colors=a.palette.map(s=>parseInt(s.substring(1)+'FF',16))
 for(let y=0;y<h;y++){
  const row=a.rows[Math.floor(y/12)]
  for(let x=0;x<w;x++){
   const cell=row[Math.floor(x/12)]
   if(cell!=='.')raw.writeUInt32BE(colors[+cell],(w*4+1)*y+x*4+1)
  }
 }
 return Buffer.concat([sig,block('IHDR',Buffer.concat([uint(w),uint(h),Buffer.from([8,6,0,0,0])])),block('IDAT',deflateSync(raw)),block('IEND',Buffer.alloc(0))])
}
function paeth(a,b,c){
 const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c)
 return pa<=pb&&pa<=pc?a:pb<=pc?b:c
}
function unpack(b,w,h){
 assert(b.subarray(0,8).equals(sig))
 let i=8,head=false,end=false
 const parts=[]
 while(i<b.length){
  const n=b.readUInt32BE(i),type=b.toString('ascii',i+4,i+8),d=b.subarray(i+8,i+8+n)
  assert(!end&&i+12+n<=b.length)
  assert.equal(crc32(b.subarray(i+4,i+8+n)),b.readUInt32BE(i+8+n))
  if(type==='IHDR'){
   assert(!head&&i===8)
   assert.equal(d.readUInt32BE(0),w);assert.equal(d.readUInt32BE(4),h)
   assert.deepEqual([...d.subarray(8)],[8,6,0,0,0]);head=true
  }else if(type==='IDAT')parts.push(d)
  else if(type==='IEND')end=true
  i+=12+n
 }
 assert(head&&end&&parts.length>0)
 const stride=4*w,bits=inflateSync(Buffer.concat(parts),{maxOutputLength:(stride+1)*h})
 assert.equal(bits.length,(stride+1)*h)
 const out=Buffer.alloc(stride*h)
 let k=0,j=0
 for(let y=0;y<h;y++){
  const kind=bits[k++]; assert(kind<=4)
  for(let x=0;x<stride;x++){
   const a=x>=4?out[j-4]:0,c=x>=4&&y?out[j-stride-4]:0,up=y?out[j-stride]:0
   const predictor=kind===0?0:kind===1?a:kind===2?up:kind===3?(a+up)>>1:paeth(a,up,c)
   out[j++]=(bits[k++]+predictor)&255
  }
 }
 return out
}
export function pixels(a,bytes,k,name){
 const w=a.rows[0].length*k,h=a.rows.length*k
 const data=unpack(bytes,w,h)
 const colors=a.palette.map(s=>{assert(/^#[A-Fa-f0-9]{6}$/.test(s));return parseInt(s.slice(1),16)*256+255})
 assert.equal(new Set(colors).size,6)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const c=a.rows[Math.floor(y/k)][Math.floor(x/k)]
  if(data.readUInt32BE((y*w+x)*4)!==(c==='.'?0:colors[+c]))throw Error(name+' raster mismatch at '+x+','+y)
 }
 return data
}
