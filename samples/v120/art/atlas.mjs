// Compile transparent originals into game-sized 512x512 color/alpha-matched sprite pairs.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync} from 'node:fs'
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage()
 for (const [index,file] of process.argv.slice(2).entries()){
 const {hd,mask,w,h}=await page.evaluate(async src=>{
 const raw=new Image();raw.src=src;await raw.decode()
 const cv=document.createElement('canvas');cv.width=cv.height=512;const c=cv.getContext('2d')
 const k=512/Math.max(raw.width,raw.height)
 c.imageSmoothingQuality='high'
 c.drawImage(raw,(512-raw.width*k)/2,(512-raw.height*k)/2,raw.width*k,raw.height*k)
 // Remove near-transparent alpha noise outside the contour; retain the soft edge.
 const rgba=c.getImageData(0,0,512,512)
 for(let j=3;j<rgba.data.length;j+=4){
   const a=rgba.data[j]
   rgba.data[j]=a<=12?0:a>=245?255:a
 }
 c.putImageData(rgba,0,0)
 const hd=cv.toDataURL()
 c.globalCompositeOperation='source-in';c.fillStyle='#2B4056';c.fillRect(0,0,512,512)
 return {hd,mask:cv.toDataURL(),w:raw.width,h:raw.height}
 },'data:image/png;base64,'+readFileSync(file).toString('base64'))
 for(const [role,src] of Object.entries({hd,shadow:mask}))writeFileSync(new URL('S0'+(index+1)+'-'+role+'.png',import.meta.url),Buffer.from(src.split(',')[1],'base64'))
 console.log(index+1,w,h)
 }
}finally{await browser.close()}
