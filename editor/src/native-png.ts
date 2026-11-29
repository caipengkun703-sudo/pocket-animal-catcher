/** Decode PNG samples without canvas compositing, colour management or interpolation.
 * Only the bounded IDAT stream is inflated. Ancillary colour profiles never alter RGB.
 */
export type NativeRaster = {width:number; height:number; rgba:Uint8ClampedArray};
const passes = [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]];
const channels:Record<number,number> = {0:1,2:3,3:1,4:2,6:4};
const crcTable = Uint32Array.from({length:256}, (_,i)=>{
  let c=i;
  for(let b=0;b<8;b++) c=(c>>>1)^((c&1)?0xedb88320:0);
  return c;
});
function check(condition:unknown,message:string):asserts condition {
  if(!condition) throw Error(message);
}
async function inflate(parts:Uint8Array<ArrayBuffer>[],length:number) {
  const reader=new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const bytes=new Uint8Array(length);
  let offset=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      check(offset+value.length<=length,'PNG 解压长度超过声明的尺寸');
      bytes.set(value,offset); offset+=value.length;
    }
    check(offset===length,'PNG 像素数据不完整');
    return bytes;
  } finally { await reader.cancel().catch(()=>{}); }
}
function paeth(a:number,b:number,c:number) {
  const p=a+b-c, da=Math.abs(p-a), db=Math.abs(p-b), dc=Math.abs(p-c);
  return da<=db&&da<=dc?a:db<=dc?b:c;
}
export async function decodeNativePng(bytes:Uint8Array,maxPixels=1048576):Promise<NativeRaster> {
  check(bytes.length<=10*1024*1024,'图片不能超过 10 MB');
  check([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n),'无损入口仅接受 PNG');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let width=0,height=0,depth=0,type=0,interlace=0,ended=false;
  let palette:Uint8Array|undefined, transparency:Uint8Array|undefined;
  const parts:Uint8Array<ArrayBuffer>[]=[];
  for(let at=8;at<bytes.length;) {
    check(at+12<=bytes.length,'PNG 数据块不完整');
    const n=view.getUint32(at),end=at+8+n;
    check(end+4<=bytes.length,'PNG 数据块长度错误');
    const tag=String.fromCharCode(...bytes.subarray(at+4,at+8));
    const data=bytes.subarray(at+8,end);
    let crc=0xffffffff;
    for(let i=at+4;i<end;i++) crc=crcTable[(crc^bytes[i])&255]^(crc>>>8);
    check(((crc^0xffffffff)>>>0)===view.getUint32(end),'PNG 数据校验失败（'+tag+'）');
    check(width||tag==='IHDR','PNG 缺少尺寸头');
    if(tag==='IHDR') {
      check(at===8&&n===13,'PNG 尺寸头无效');
      width=view.getUint32(at+8); height=view.getUint32(at+12);
      depth=data[8]; type=data[9]; interlace=data[12];
      check(width>0&&height>0&&width*height<=maxPixels,'超出当前 PNG 解码像素上限：'+maxPixels);
      check(type in channels && ([0,3].includes(type)?[1,2,4,8,...(type===0?[16]:[])]:[8,16]).includes(depth)
        && data[10]===0&&data[11]===0&&interlace<=1,'不支持的 PNG 编码');
    } else if(tag==='IDAT') parts.push(data.slice());
    else if(tag==='PLTE') {check(n>0&&n<=768&&n%3===0,'PNG 调色板无效'); palette=data;}
    else if(tag==='tRNS') {
      check(type===0?n===2:type===2?n===6:type===3&&!!palette&&n<=palette.length/3,'PNG 透明色无效');
      transparency=data;
    } else if(tag==='acTL') throw Error('原生导入需要静态 PNG，请导出单帧');
    else if(tag==='IEND') {check(n===0&&end+4===bytes.length,'PNG 结束块无效'); ended=true;break;}
    else check((bytes[at+4]&32)!==0,'未知的 PNG 关键块 '+tag);
    at=end+4;
  }
  check(ended&&parts.length&&(type!==3||palette),'PNG 缺少图像数据或调色板');
  const layout=(interlace?passes:[[0,0,1,1]]).map(([x,y,dx,dy])=>{
    const w=Math.max(0,Math.ceil((width-x)/dx)),h=Math.max(0,Math.ceil((height-y)/dy));
    return {x,y,dx,dy,w,h,rowBytes:Math.ceil(w*channels[type]*depth/8)};
  }).filter(p=>p.w&&p.h);
  const stream=await inflate(parts,layout.reduce((n,p)=>n+(p.rowBytes+1)*p.h,0));
  const stride=Math.max(1,Math.ceil(depth*channels[type]/8)), max=2**depth-1;
  const key=transparency&&type!==3?Array.from({length:transparency.length/2},(_,i)=>transparency![i*2]*256+transparency![i*2+1]):null;
  const rgba=new Uint8ClampedArray(width*height*4);
  let offset=0;
  for(const p of layout) {
    let previous=new Uint8Array(p.rowBytes);
    for(let y=0;y<p.h;y++) {
      const filter=stream[offset++];
      check(filter<=4,'PNG 扫描行滤镜无效');
      const row=stream.slice(offset,offset+p.rowBytes); offset+=p.rowBytes;
      for(let i=0;i<row.length;i++) {
        const a=i>=stride?row[i-stride]:0,b=previous[i],c=i>=stride?previous[i-stride]:0;
        row[i]+=filter===1?a:filter===2?b:filter===3?(a+b)>>>1:filter===4?paeth(a,b,c):0;
      }
      const sample=(i:number)=>depth===8?row[i]:depth===16?row[2*i]*256+row[2*i+1]:(row[(i*depth)>>>3]>>>(8-depth-(i*depth%8)))&max;
      for(let x=0;x<p.w;x++) {
        const i=x*channels[type],dst=((p.y+y*p.dy)*width+p.x+x*p.dx)*4;
        if(type===3) {
          const idx=sample(i);
          check(idx*3+2<palette!.length,'PNG 像素调色板索引越界');
          rgba.set(palette!.subarray(idx*3,idx*3+3),dst);
          rgba[dst+3]=transparency?.[idx]??255;
          continue;
        }
        const gray=type===0||type===4;
        const r=sample(i),g=gray?r:sample(i+1),b=gray?r:sample(i+2);
        const keyed=key&&key[0]===r&&(gray||(key[1]===g&&key[2]===b));
        const alpha=keyed?0:type===4||type===6?sample(i+channels[type]-1):max;
        if(!alpha) continue;
        check(depth!==16||[r,g,b].every(v=>v%257===0),'16 位 RGB 无法精确表示为关卡的 8 位颜色，请先处理素材');
        rgba.set([r*255/max,g*255/max,b*255/max,alpha===max?255:Math.max(1,Math.min(254,Math.round(alpha*255/max)))],dst);
      }
      previous=row;
    }
  }
  return {width,height,rgba};
}
