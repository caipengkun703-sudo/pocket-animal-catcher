import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {writeFileSync, existsSync,readFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
const root=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url)
const render=!process.argv[2]
const here=f=>new URL(f,root)
const src=f=>readFileSync(here(f))
const b=await chromium.launch({channel:'chrome',headless:true})
const p=await b.newPage({viewport:{width:1380,height:930},offline:true})
const report={host:b.version(),screen:'Chrome desktop offline',indexSHA256:createHash('sha256').update(src('index.html')).digest('hex'),issues:[],layouts:[],filters:[],links:0,trialLinks:[]}
p.on('pageerror',e=>report.issues.push(String(e)))
p.on('requestfailed',r=>report.issues.push(r.url()))
p.on('request',r=>{if(/^https?:/.test(r.url()))report.issues.push(r.url())})
p.setDefaultTimeout(5000)
const shot=async(name,opts={})=>{if(render)await p.screenshot({path:fileURLToPath(here('review/'+name)),...opts})}
const open=async f=>p.goto(here(f).href)
try{
 await p.setViewportSize({width:1700,height:850})
 await open('index.html?print=1')
 await p.waitForSelector('#printPlots svg')
 assert.equal(await p.locator('#printPlots svg').count(),5)
 await shot('125关难度曲线.png',{fullPage:true})
 await p.setViewportSize({width:1380,height:930})
 await open('index.html')
 await p.waitForSelector('#chart svg')
 await shot('overview.jpg',{quality:92})
 const links=await p.evaluate(()=>{
 const links=new Set(Array.from(document.links,x=>x.href))
 for(let i=1;i<=125;i++){
  act(i)
  if(!document.querySelector('#where').textContent.includes(' '+i+' /'))throw Error('level '+i)
  for(const a of document.links)links.add(a.href)
 }
 return [...links]
 })
 for(const f of links){assert(existsSync(new URL(f)),f)}
 report.links=links.length
 for(let i=0;i<5;i++){
  await p.locator('#modes button').nth(i).click()
  const plot=await p.locator('#chart svg').innerHTML()
  assert(plot.includes('polyline')&&!/NaN|undefined/.test(plot))
  await p.locator('#filters button').nth(i).click()
  report.filters.push(await p.locator('#rows tr[data-n]').count())
 }
 assert.deepEqual(report.filters,[125,8,32,10,10])
 await p.locator('#filters button').nth(0).click()
 await p.fill('#search','土豚')
 await p.locator('#rows button').click()
 assert((await p.innerText('#where')).includes(' 84 /'))
 await p.locator('#chart').press('ArrowLeft')
 assert((await p.innerText('#where')).includes(' 83 /'))
 for (const [width,height] of [[360,640],[375,667],[390,844],[393,852],[430,932],[900,735],[1260,800]]){
 await p.setViewportSize({width,height});await open('index.html?level=40')
 const l=await p.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,link:document.querySelector('.acts a+a').getBoundingClientRect().width,loaded:[...document.images].filter(i=>i.naturalWidth>0).length}))
 report.layouts.push(l)
 assert(l.width===l.doc&&l.link>80&&l.loaded===126,JSON.stringify(l))
 if(width===390)await shot('mobile.jpg',{quality:93})
 }
 for(const n of [10,16,34,40,52,60,84,93]){
 for(const m of ['old','new']){
 await open('index.html?level='+n)
 await p.locator('.acts a').nth(m==='old'?0:1).click()
 await p.waitForSelector('#field[data-level]')
 const id=await p.locator('#field').getAttribute('data-level')
 const mode=await p.getAttribute('[data-mode][aria-pressed=true]','data-mode')
 assert.equal(id,'R'+String(n).padStart(3,'0')); assert.equal(mode,m)
 report.trialLinks.push({id,mode})
 }}
 assert.deepEqual(report.issues,[])
 console.log('ok',report.links,report.trialLinks.length,report.layouts.length)
 if(render)writeFileSync(here('review/browser.json'),JSON.stringify(report,null,2)+'\n')
}finally{await b.close()}
