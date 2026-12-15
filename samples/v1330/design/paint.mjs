// Native six-index pixel pen. The artist specifies each contour on its own grid.
// Coverage is binary. There is no reference-image input or colour quantisation.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=JSON.parse(readFileSync(new URL('../roster.json',import.meta.url)))
export const colors={
 "chick": "271731 9E3F1C FEDD24 FFF2F0 FF8610 F6317F",
 "milk": "1D1222 53688B FFA1AA FFFBED F49A18 9A351B",
 "fox": "1E1430 943014 FF7911 FFF9DE F13C88 597994",
 "bear": "181328 4E6C8B F6B569 FFF3FD D93D66 824914",
 "lion": "260E1B A53416 FF8614 FFEEEB FADB2F B85697",
 "sun": "26132A 954426 FFE032 FFF8F8 FF8612 F43482",
 "blue": "060B20 3A60B4 12B9AD FFFDDF FC4873 AAC2FF",
 "fish": "1D1231 B02C16 FF8811 FFF7F8 FAE049 FA3999",
 "cat": "1D1028 80311C E57D21 FFF1B5 F53379 6879A6",
 "bird": "160925 7553B5 E22A5B FAFFF4 FEBCCB FF9C19",
 "duck": "160E22 9E3E1A 139060 FFF3FF FFB301 3C7AE3",
 "leaf": "14122B 24665E 84CA21 FFFFF3 F03570 FF8D16",
 "sea": "06081D 3863A5 54C2FE FFFFE0 F64267 FF9913",
 "indigo": "0C0521 7351C6 0EB49D FFF6FF EA3270 FFB31A"
}
export function draw(n,tone,traits,compose,scale=1){
 const {id,name,frozen}=db[n-1];assert(!frozen)
 const palette=(colors[tone]||tone).split(/\s+/).map(s=>'#'+s.replace('#',''))
 assert.equal(palette.length,6)
 const cells=new Map(), f=x=>Math.round(x*scale)
 function dot(c,x,y){if(c<0)cells.delete(x+','+y);else cells.set(x+','+y,String(c))}
 function d(c,x,y){dot(c,f(x),f(y))}
 function r(c,x,y,w,h){for(let j=f(y);j<=f(y+h-1);j++)for(let i=f(x);i<=f(x+w-1);i++)dot(c,i,j)}
 function oval(c,x,y,a,b){
 for(let i=Math.floor(x-a);i<=x+a;i++)for(let j=Math.floor(y-b);j<=y+b;j++)
 if(((i-x)/a)**2+((j-y)/b)**2<=1.00001)dot(c,i,j)
 }
 function e(c,x,y,a,b=a){oval(c,f(x),f(y),Math.max(.55,a*scale),Math.max(.55,b*scale))}
 function coords(s){const a=(typeof s==='string'?s.trim().split(/[ ,;]+/).map(Number):s.flat()).map(f);assert(a.length%2===0&&a.every(Number.isFinite));return Array.from({length:a.length/2},(_,i)=>[a[i*2],a[i*2+1]])}
 function line(c,pts,w){
 for(let i=1;i<pts.length;i++){
 const [x,y]=pts[i-1],[u,v]=pts[i],N=Math.max(1,Math.abs(x-u),Math.abs(y-v))
 for(let j=0;j<=N;j++){const X=Math.round(x+(u-x)*j/N),Y=Math.round(y+(v-y)*j/N)
 if(w<=1)dot(c,X,Y);else oval(c,X,Y,w*scale*.5,w*scale*.5)}
 }}
 function l(c,s,w=1){line(c,coords(s),w)}
 function p(c,s){
 const pts=coords(s),xs=pts.map(q=>q[0]),ys=pts.map(q=>q[1])
 for(let j=Math.min(...ys);j<=Math.max(...ys);j++)for(let i=Math.min(...xs);i<=Math.max(...xs);i++){
 let inside=false
 for(let k=0,last=pts.length-1;k<pts.length;last=k++){
 const [x,y]=pts[k],[u,v]=pts[last];if((y>j)!=(v>j)&&i<(u-x)*(j-y)/(v-y)+x)inside=!inside
 }
 if(inside)dot(c,i,j)
 }
 line(c,[...pts,pts[0]],1)
 }
 compose({p,e,l,d,r})
 const dirs=[[1,0],[-1,0],[0,1],[0,-1]],read=k=>k.split(',').map(Number)
 for(const k of [...cells.keys()]){
 const [x,y]=read(k);for(const [i,j] of dirs)if(!cells.has((x+i)+','+(y+j)))dot(0,x+i,y+j)
 }
 const xy=[...cells.keys()].map(read),xs=xy.map(a=>a[0]),ys=xy.map(a=>a[1]),rows=[]
 for(let y=Math.min(...ys);y<=Math.max(...ys);y++){let s='';for(let x=Math.min(...xs);x<=Math.max(...xs);x++)s+=cells.get(x+','+y)??'.';rows.push(s)}
 const bits=new Set(cells.keys()),stack=[xy[0]]
 while(stack.length){const [x,y]=stack.pop();if(bits.delete(x+','+y))for(const [i,j] of dirs)stack.push([x+i,y+j])}
 console.log(id,name,rows[0].length+'x'+rows.length,cells.size,palette.map((_,i)=>rows.join('').split(i).length-1).join(','),bits.size?'ISLAND '+bits.size:'')

 assert(!bits.size&&cells.size>=400&&cells.size<=1000&&palette.every((_,i)=>rows.join('').includes(i)),id+' dimensions/connectivity/palette')
 const data={id,name,palette,rows,traits};emit(data)
}
import {crc32,deflateSync} from 'node:zlib'
function emit(data){
const {rows,palette}=data,name=data.id,path=ext=>new URL('../art/'+name+ext,import.meta.url)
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


}
