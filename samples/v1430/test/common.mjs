import {chromium} from 'playwright-core'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const out=process.env.PAC_OUT||'D:/AnimalCatcher/v120-stage4.3-final'
export const base=out+'/animal-catcher-210-art-v1.2.0-final'
const audit=JSON.parse(fs.readFileSync(base+'/art/manifest.json'))
const url=name=>pathToFileURL(out+'/'+name).href
const errors=[]
async function launch(){
  return chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-precise-memory-info','--no-first-run','--disable-extensions']})
}
async function open(browser,name='index.html',width=390,height=844){
  const p=await browser.newPage({viewport:{width,height},offline:true,deviceScaleFactor:1,reducedMotion:'reduce',acceptDownloads:false})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())})
  p.on('requestfailed',r=>{if(r.failure().errorText!=='net::ERR_ABORTED')errors.push(r.url()+' '+r.failure().errorText)})
  await p.goto(url(name),{waitUntil:'domcontentloaded'})
  return p
}
async function ready(p){
  return p.evaluate(async()=>{
    const raf=()=>new Promise(f=>requestAnimationFrame(f))
    await raf()
    const images=Array.from(document.querySelectorAll('img[src]'))
    await Promise.all(images.map(img=>img.decode()))
    await raf();await raf()
    return {end:performance.now(),loaded:images.length,decodedBytes:images.reduce((s,i)=>s+i.naturalWidth*i.naturalHeight*4,0)}
  })
}
async function go(p,id){
  const start=await p.evaluate(id=>{
    const t=performance.now()
    document.querySelector('[data-group="'+id+'"]').click()
    return t
  },id)
  const m=await ready(p)
  return {...m,ms:m.end-start}
}
const json=(name,x)=>fs.writeFileSync(out+'/reports/'+name+'.json',JSON.stringify(x,null,2)+'\n')
export {out,fs,audit,url,errors,launch,open,ready,go,json,assert}
