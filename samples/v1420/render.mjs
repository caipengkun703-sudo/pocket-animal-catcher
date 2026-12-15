// Format adapter for original, transparent single-animal masters. The same
// 488px long-edge convention and alpha plane as the accepted Stage 4.1 samples.
import {chromium} from 'playwright-core'
import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir,existsSync} from 'node:fs'
import {join} from 'node:path'
import {deflateSync,crc32} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const base=process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher/'
const work=join(base,'v120-stage4.2-work')
const to=join(base,'v120-stage4.2-review')
const frozen=join(base,'animal-catcher-210-v1.2.0-final')
const src=join(work,'masters')
const rows=JSON.parse(read(join(work,'rows.json')))
const ids=read(join(frozen,'gallery/to-create-76.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(',')[4])
assert.equal(new Set(ids).size,76)
assert.deepEqual(rows.map(x=>x.animalId),ids)
const partial=process.argv.includes('--partial'), force=process.argv.includes('--force')
const sha=b=>createHash('sha256').update(b).digest('hex')
const dataFile=join(work,'render.json')
const prev=existsSync(dataFile)?JSON.parse(read(dataFile,'utf8')):[]
function int(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(key,bytes){const data=Buffer.concat([Buffer.from(key),bytes]);return Buffer.concat([int(bytes.length),data,int(crc32(data))])}
function rgba(data){
 const lines=[]
 for(let i=0;i<512;++i)lines.push(Buffer.from([0]),data.subarray(i*2048,(i+1)*2048))
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([int(512),int(512),Buffer.from([8,6,0,0,0])])),chunk('IDAT',deflateSync(Buffer.concat(lines),{level:9})),chunk('IEND',Buffer.alloc(0))])
}
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const log=[]
try {
 const page=await browser.newPage({offline:true})
 for(const row of rows){
  const {id,name,displayOrder:n,animalId}=row
  assert.equal(row.status,'to_create')
  const f=join(src,n+'.png'),promptfile=join(src,n+'.txt')
  if(partial&&(!existsSync(f)||!existsSync(promptfile)))continue
  const raw=read(f),hash=sha(raw)
  const prompt=read(promptfile,'utf8').trim()
  const hd=join(to,'art/animals',id+'-hd.png'),shadow=join(to,'art/animals',id+'-shadow.png')
  const already=prev.find(x=>x.n===n&&x.masterSha===hash&&x.prompt===prompt)
  if(!force&&already&&existsSync(hd)&&existsSync(shadow)&&sha(read(hd))===already.hdSha&&sha(read(shadow))===already.shadowSha){
   log.push(already);continue
  }
  const prepared=await page.evaluate(async data=>{
    const image=new Image()
    image.src='data:image/png;base64,'+data
    await image.decode()
    const {width:w,height:h}=image
    const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
    const source=canvas(w,h);source.drawImage(image,0,0)
    const a=source.getImageData(0,0,w,h).data
    const bbox=(data,w,h,threshold)=>{
      let l=w,r=-1,t=h,b=-1
      const edge=[0,0,0,0]
      for(let i=0;i<w*h;i++){
        const alpha=data[i*4+3];if(alpha<threshold)continue
        const x=i%w,y=Math.floor(i/w)
        l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)
        if(alpha>=125){if(!x)edge[0]++;if(!y)edge[1]++;if(x===w-1)edge[2]++;if(y===h-1)edge[3]++}
      }
      return {l,t,width:r-l+1,height:b-t+1,edge}
    }
    const box=bbox(a,w,h,12),s=488/Math.max(box.width,box.height)
    const final=canvas(512,512)
    final.imageSmoothingEnabled=true;final.imageSmoothingQuality='high'
    final.drawImage(image,(512-s*box.width)/2-s*box.l,(512-s*box.height)/2-s*box.t,s*w,s*h)
    const arr=final.getImageData(0,0,512,512).data
    let opaque=0
    for(let i=0;i<arr.length;i+=4){
      if(arr[i+3]<5)arr.fill(0,i,i+4)
      else if(arr[i+3]>=250){arr[i+3]=255;opaque++}
    }
    const pieces=[]
    for(let x=0;x<arr.length;x+=8192)pieces.push(String.fromCharCode(...arr.subarray(x,x+8192)))
    return {size:[w,h],box,visible:bbox(arr,512,512,1),opaque,pixels:btoa(pieces.join(''))}
  },raw.toString('base64'))
  const {size,box,visible,opaque}=prepared
  const c=Buffer.from(prepared.pixels,'base64');assert.equal(c.length,1048576)
  const mask=Buffer.alloc(c.length),alpha=Buffer.alloc(512*512)
  for(let i=0;i<c.length;i+=4)if(c[i+3]){
    mask[i]=43;mask[i+1]=64;mask[i+2]=86;mask[i+3]=alpha[i/4]=c[i+3]
  }
  const rawImage=rgba(c),masked=rgba(mask)
  write(hd,rawImage);write(shadow,masked)
  log.push({id,n,animalId,name,prompt,masterSha:hash,size,box,visible,opaque,hdSha:sha(rawImage),shadowSha:sha(masked),alphaSha:sha(alpha)})
  console.log(n,name,size.join('x'),box.edge.join('/'),opaque)
 }
 assert.equal(log.length,new Set(log.map(x=>x.masterSha)).size)
 write(dataFile,JSON.stringify(log,null,2)+'\n')
 if(!partial){
  assert.equal(log.length,76)
  for(const v of log)assert(v.visible.edge.every(x=>x===0)&&v.opaque>9500,v.name)
  mkdir(join(to,'reports'),{recursive:true})
  write(join(to,'reports','prompts.json'),JSON.stringify({tool:'Built-in image generation',transparent_background:true,layout:'Stage4.1 512 RGBA / 488 px visible long edge',mask:'#2B4056',art:log},null,2)+'\n')
 }
 console.log(log.length,'converted. Inspect edge flags',log.filter(x=>x.box.edge.some(Boolean)).map(x=>[x.n,x.box.edge]))
}finally{await browser.close()}
