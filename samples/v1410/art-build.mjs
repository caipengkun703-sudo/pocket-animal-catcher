// Project format adapter. Keep the transparent master unchanged. The lock-view
// sprite uses the exact rendered alpha plane just like the five existing samples.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {deflateSync,crc32} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const here=dirname(fileURLToPath(import.meta.url))
const base=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher')
const frozen=join(base,'animal-catcher-175-v1.2.0-final')
const out=join(base,'v120-stage4.1-art-review/art')
const sha=b=>createHash('sha256').update(b).digest('hex')
const source=readFileSync(join(frozen,'reports/final-175.json'))
assert.equal(sha(source),'6f77d2e486c8e110801fe7600971fba4e3ac807698b20633c48de41e4f34e771')
const db=JSON.parse(source).levels
const save=(file,v)=>{mkdirSync(dirname(file),{recursive:true});writeFileSync(file,v)}
const item=(file,b)=>{save(join(out,file),b);return {file,bytes:b.length,sha256:sha(b)}}
function uint(x){const k=Buffer.alloc(4);k.writeUInt32BE(x);return k}
function chunk(key,v){const buf=Buffer.concat([Buffer.from(key),v]);return Buffer.concat([uint(v.length),buf,uint(crc32(buf))])}
function png(w,h,pix){
 const rows=[]
 for(let j=0;j<h;j++)rows.push(Buffer.from([0]),pix.subarray(j*w*4,(j+1)*w*4))
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(w),uint(h),Buffer.from([8,6,0,0,0])])),chunk('IDAT',deflateSync(Buffer.concat(rows),{level:9})),chunk('IEND',Buffer.alloc(0))])
}
const ids=['N01','N21','N23','N45','prehistoric','insect']
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const page=await browser.newPage({offline:true})
 const result=[]
 for(const [i,id] of ids.entries()){
  const animal=i<4,level=animal?db.find(e=>e.id===id):null
  const master=join(here,'masters',id+'.png')
  if(!existsSync(master)&&process.argv.includes('--partial'))continue
  const raw=readFileSync(master)
  const v=await page.evaluate(async({url,animal})=>{
   const img=new Image();img.src=url;await img.decode()
   const iw=img.width,ih=img.height
   const cv=document.createElement('canvas');cv.width=iw;cv.height=ih
   const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0)
   const bounds=(pix,w,h,cutoff)=>{
     let left=w,right=-1,top=h,bottom=-1
     for(let n=0;n<w*h;n++){
       if(pix[n*4+3]<cutoff)continue
       const x=n%w,y=Math.floor(n/w)
       left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
     }
     return [left,top,right-left+1,bottom-top+1]
   }
   const box=bounds(ctx.getImageData(0,0,iw,ih).data,iw,ih,12)
   const [x,y,w,h]=box,scale=animal?488/Math.max(w,h):960/w
   const W=animal?512:966,H=animal?512:Math.ceil(scale*h)+6
   const sheet=document.createElement('canvas');sheet.width=W;sheet.height=H
   const c=sheet.getContext('2d',{willReadFrequently:true})
   c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high'
   c.drawImage(img,(W-w*scale)/2-x*scale,(H-h*scale)/2-y*scale,iw*scale,ih*scale)
   const data=c.getImageData(0,0,W,H).data
   // Quantize near-zero and near-opaque alpha (within 2% of endpoints). No recoloring or stretching.
   let opaque=0
   for(let k=0;k<data.length;k+=4){
     if(data[k+3]<5)data.fill(0,k,k+4)
     if(data[k+3]>=250){data[k+3]=255;opaque++}
   }
   let chunks=[]
   for(let k=0;k<data.length;k+=8192)chunks.push(String.fromCharCode(...data.subarray(k,k+8192)))
   return {iw,ih,box,W,H,visible:bounds(data,W,H,1),opaque,pixels:btoa(chunks.join(''))}
  },{animal,url:'data:image/png;base64,'+raw.toString('base64')})
  const {W,H,pixels,visible,box}=v
  const body=Buffer.from(pixels,'base64')
  assert.equal(body.length,W*H*4)
  console.log(id,v.iw,v.ih,'->',W,H,visible)
  assert(visible[0]>0&&visible[1]>0&&visible[0]+visible[2]<W&&visible[1]+visible[3]<H&&v.opaque>W*H*.1,id+' border check')
  const record={id,name:level?.name||(id==='insect'?'昆虫王国':'史前世界'),master:item('masters/'+id+'.png',raw),sourceSize:[v.iw,v.ih],alphaBounds:box,size:[W,H],visible,render:item(animal?'animals/'+id+'-hd.png':'islands/'+id+'.png',png(W,H,body))}
  if(animal){
   assert.equal(level.displayOrder,[128,149,152,175][i])
   const pixels=readFileSync(join(frozen,level.art.pixel.file))
   assert.equal(sha(pixels),level.art.pixel.sha256)
   const flat=Buffer.from(body),alpha=Buffer.alloc(W*H)
   for(let k=0;k<flat.length;k+=4)if(flat[k+3]){
    flat[k]=43;flat[k+1]=64;flat[k+2]=86
    alpha[k/4]=flat[k+3]
   }
   Object.assign(record,{animalId:level.animalId,levelId:level.levelId,order:level.displayOrder,levelFingerprint:level.fingerprint,pixel:item('pixels/'+id+'.png',pixels),previewMask:item('animals/'+id+'-shadow.png',png(W,H,flat)),alphaSha256:sha(alpha)})
  }else record.family=id==='insect'?'昆虫王国':'史前动物'
  result.push(record)
 }
 if(result.length===6)save(join(out,'manifest.json'),JSON.stringify({base:'animal-catcher-175-v1.2.0-final',indexSha256:sha(source),stage:'4.1',status:'review',art:result},null,2)+'\n')
}finally{await browser.close()}
