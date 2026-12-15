import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {badgeForEntry,badgeForScore} from '../../game/level-badges.mjs'
import {rc2Textures} from '../../wechat-minigame/rc2-assets.mjs'
const here=new URL('./',import.meta.url), root=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):here
const read=f=>readFileSync(new URL(f,here),'utf8')
const raw=JSON.parse(read('../v1230/review/dashboard.json'))
const b=await chromium.launch({channel:'chrome',headless:true})
const result={browser:b.version(),check:'Isolated Chrome touch simulation, 125 candidate cards. Status screenshots use an in-memory test state.',errors:[],views:[],web:null}
const save=async(p,name)=>{if(!process.argv[2])await p.screenshot({path:fileURLToPath(new URL('checks/'+name+'.png',here))})}
const watch=p=>{p.setDefaultTimeout(8000);p.on('pageerror',e=>{result.errors.push(String(e).slice(0,150));console.error(result.errors.at(-1))})}
try{
const p=await b.newPage({offline:true,hasTouch:true})
watch(p)
await p.addInitScript(()=>{
 const draw=CanvasRenderingContext2D.prototype.fillText
 window.labels=[]
 CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
  const mat=this.getTransform()
  if(text==='返回')window.labels=[]
  window.labels.push({text,x:(mat.a*x+mat.e)/devicePixelRatio,y:(mat.d*y+mat.f)/devicePixelRatio})
  return draw.call(this,text,x,y,...args)
 }
})
const data=async()=>p.evaluate(()=>window.labels)
async function tap(text){
 const hit=(await data()).find(x=>x.text===text)
 assert(hit,text)
 const bounds=await p.locator('canvas').boundingBox()
 await p.touchscreen.tap(bounds.x+hit.x,bounds.y+hit.y)
}
const page=n=>new URL('index.html?level='+n,root).href
const screens=[[320,568],[360,640],[375,667],[390,844],[393,852],[430,932],[1250,855]]
for(const [width,height] of screens){
 await p.setViewportSize({width,height})
 await p.goto(page(10))
 await p.waitForFunction(()=>window.labels.length>70)
 await p.waitForTimeout(100)
 let count=0
 for(const [category,tab] of Object.entries({domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'})){
  await tap(tab)
  const text=await data()
  for(const level of raw.filter(x=>x.category===category)){
   const i=text.findIndex(v=>v.text===String(level.order))
   assert(i>=0)
   const badge=badgeForScore((level.option||level).V2)
   assert.equal(text[i+1].text,badge.label)
   assert.equal(text[i+2].text,'可挑战')
   count++
  }
  if(width===390||width===320&&category==='zoo'||width===1250&&category==='forest')await save(p,category+'-'+width)
 }
 assert.equal(count,125)
 await tap('定位当前关')
 const labels=await data(),ix=labels.findIndex(x=>x.text==='10')
 assert(ix>0)
 const box=await p.locator('canvas').boundingBox()
 await p.touchscreen.tap(box.x+labels[ix+1].x,box.y+labels[ix+1].y)
 await p.waitForSelector('#field[data-level=R010]')
 assert.equal(await p.getAttribute('[data-mode][aria-pressed=true]','data-mode'),'candidate')
 result.views.push({width,height,count,level10:true})
}
if(!process.argv[2]){
 const images=await rc2Textures(),bg={}
 for(const [name,buf] of images)if(name.includes('/scenes/')||name.includes('/island.webp'))bg[name.slice(0,-4)]='data:image/webp;base64,'+buf.toString('base64')
 const cards=raw.map(x=>({levelId:x.levelId,animalId:x.animalId,categoryId:x.category,category:x.category==='forest'?'森林动物':'动物园动物',name:x.name,sortOrder:x.order,level:{order:x.internalOrder},fingerprint:(x.option||x).fingerprint,completed:x.order<40,unlocked:x.order<=40}))
 const fixture=(await build({entryPoints:[fileURLToPath(new URL('select.mjs',here))],define:{__CARDS__:JSON.stringify(cards),__SCENES__:JSON.stringify(bg)},bundle:true,write:false,minify:true,platform:'browser',target:'es2020'})).outputFiles[0].text
 const html=read('select.html').replace('/* SCRIPT */',()=>fixture.replaceAll('</script','<\\/script'))
 await p.route('https://fixture.invalid/**',r=>r.fulfill({contentType:'text/html',body:html}))
 for(const [width,height] of [screens[0],screens[3]]){
  await p.setViewportSize({width,height})
  await p.goto('https://fixture.invalid/index.html?level=40')
  await p.waitForFunction(()=>window.labels.length>70);await p.waitForTimeout(200)
  const labels=await data(),text=labels.map(x=>x.text)
  assert(text.includes('已通关')&&text.includes('可挑战')&&text.includes('未解锁'))
  await save(p,'status-'+width)
  const locked=text.indexOf('未解锁')
  const rect=await p.locator('canvas').boundingBox()
  await p.touchscreen.tap(rect.x+labels[locked-1].x,rect.y+labels[locked-1].y)
  assert(p.url().includes('index.html'))
 }
}
await p.close()
if(process.env.CHECK_PLAYER_DIR){
 const base=process.env.CHECK_PLAYER_DIR
 const w=await b.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'})
 watch(w)
 await w.route('**/*',async route=>{
  const url=new URL(route.request().url())
  if(url.host!=='player.invalid')return route.abort()
  const file=decodeURIComponent(url.pathname.slice(1))||'index.html'
  if(file.includes('..'))return route.abort()
  try{await route.fulfill({path:resolve(base,file)})}catch{await route.abort()}
 })
 await w.goto('https://player.invalid/')
 await w.waitForSelector('#levelCards .level-card:nth-child(125)',{state:'attached',timeout:22000})
 await w.locator('#frontLevels').tap()
 const list=await w.locator('#levelCards .level-card').evaluateAll(entries=>entries.map(e=>[e.dataset.levelId,e.querySelector('.level-difficulty')?.textContent,e.disabled]))
 assert.equal(list.length,125)
 const original=JSON.parse(read('../v1220/analysis/REPORT.json')).records
 for(const [i,[id,tag,disabled]] of list.entries()){
  assert.equal(tag,badgeForScore(original.find(x=>x.levelId===id).old.V2).label)
  assert.equal(disabled,i>0)
 }
 result.web={labels:list.length,locked:list.filter(x=>x[2]).length}
 await w.waitForFunction(()=>[...document.querySelectorAll('#levelCards img')].filter(i=>i.getBoundingClientRect().top<innerHeight).every(i=>i.complete&&i.naturalWidth>0),null,{timeout:15000})
 await save(w,'web-player')
}
assert.deepEqual(result.errors,[])
console.log(result.views.length,'candidate selection sizes;',result.web)
if(!process.argv[2])writeFileSync(new URL('checks/screens.json',here),JSON.stringify(result,null,2)+'\n')
}finally{await b.close()}
