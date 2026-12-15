// Run from checkout. Uses an offline Chromium page and no real player state.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const here=dirname(fileURLToPath(import.meta.url)),dir=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher')
const out=join(dir,'v120-stage4.1-art-review/ui')
const manifest=JSON.parse(readFileSync(join(out,'assets/manifest.json'),'utf8'))
assert.equal(manifest.layoutOnly,false)
const index=join(dir,'animal-catcher-175-v1.2.0-final/reports/final-175.json')
const bytes=p=>readFileSync(p),sha=p=>createHash('sha256').update(bytes(p)).digest('hex')
assert.equal(sha(index),manifest.sourceHash)
for(const [path,h] of manifest.assets)assert.equal(sha(join(out,path)),h,path)
const db=JSON.parse(bytes(index)),result={frozenIndex:sha(index),host:'Offline desktop browser, simulated viewports only',files:manifest.assets.length,reviewImages:[128,149,152,175],views:[]}
for(const path of ['assets/app.js','assets/data.js','style.css','index.html']){
 result[path]=sha(join(out,path))
 assert(!/localStorage|sessionStorage|indexedDB|wx\.|adunit-|userCloudStorage|https?:\/\/|fetch\(/i.test(bytes(join(out,path)).toString()))
}
const url=pathToFileURL(join(out,'index.html')).href
const browser=await chromium.launch({channel:'chrome',headless:true})
result.browser=browser.version()
const checks=join(out,'checks')
mkdirSync(checks,{recursive:true})
async function visit(width,height){
 const context=await browser.newContext({viewport:{width,height},offline:true,isMobile:width<800,hasTouch:width<800,deviceScaleFactor:width===390?2:1})
 const p=await context.newPage(),errors=[]
 p.setDefaultTimeout(4500)
 p.on('request',req=>{if(!req.url().startsWith('file:'))errors.push(req.url())})
 p.on('requestfailed',req=>{if(req.failure()?.errorText!=='net::ERR_ABORTED')errors.push(req.url()+' '+req.failure()?.errorText)})
 p.on('pageerror',e=>errors.push(e.message))
 const run=async action=>p.evaluate(action=>{
   const button=[...document.querySelectorAll('[data-act="'+action+'"]')].find(x=>x.getBoundingClientRect().width>0)||document.querySelector('[data-act="'+action+'"]')
   if(!button)throw Error('Missing action '+action)
   button.click()
 },action)
 const shot=async(name,condition=width===390)=>{
  if(condition){
    await p.evaluate(async()=>{await Promise.all([...document.images].map(x=>x.decode()))})
    await p.waitForTimeout(600)
    await p.screenshot({path:join(checks,width+'-'+name+'.png')})
  }
 }
 const assertFits=async selector=>{
   const dims=await p.evaluate(sel=>{const box=document.querySelector(sel),r=box.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,box.clientWidth,box.scrollWidth,box.clientHeight,box.scrollHeight]},selector)
   const [l,t,r,b,w,sw,h,sh]=dims
   assert(l>=-1&&t>=-1&&r<=width+1&&b<=height+1&&sw<=w+1&&sh<=h+1,width+' '+selector+' '+dims.join('/'))
 }
 try{
  await p.goto(url)
  await p.waitForSelector('[aria-label="赤狐"]')
  const data=await p.evaluate(()=>ART_REVIEW.data)
  if(width===1366)await p.evaluate(async()=>{
    const files=ART_REVIEW.data.flatMap(a=>[a.pixel,a.portrait,a.silhouette]).filter(Boolean)
    for(let i=0;i<files.length;i+=18) await Promise.all(files.slice(i,i+18).map(async file=>{
      const img=new Image();img.src=file;await img.decode();if(!(img.naturalWidth>0&&img.naturalHeight>0))throw Error(file)
    }))
  })
  for(const [n,a] of data.entries()){
    const f=db.levels[n]
    assert.deepEqual([a.name,a.id,a.n,a.animalId,a.levelId,a.categoryId,a.badge.label,a.score,a.fingerprint],[f.name,f.id,f.displayOrder,f.animalId,f.levelId,f.category,f.label,f.V2,f.fingerprint])
  }
  if(width===390||width===1366){await p.waitForTimeout(850);await shot('home',true)}
  await p.click('#targets [data-act=levels]')
  await shot('levels',width===390||width===320)
  const inspect=await p.evaluate(groups=>{
   const get=s=>document.querySelector(s),many=s=>Array.from(document.querySelectorAll(s)),act=a=>get('#atlas [data-act="'+a+'"]').click()
   const l=[],a=[],problems=[]
   function check(ok,...args){if(!ok)problems.push(args)}
   function testGroup(c,album){
    act('cat-'+c.code)
    const current=get('.tab[aria-selected=true]').getBoundingClientRect(),rail=get('.railbody').getBoundingClientRect()
    check(current.left>=rail.left-1&&current.right<=rail.right+1,c.code,'visible')
    check(current.width>=49&&current.height>=37,c.code,'target size')
    check(get('.hero h2').textContent===c.name,c.code,'title')
    const group=many(album?'.animal':'.stone')
    check(group.length===25,c.code,'count')
    const grid=get('#viewport').getBoundingClientRect(),railEnd=get('.rail').getBoundingClientRect().bottom
    for(const [k,item] of group.entries()){
      const n=c.displayOrders[k],entry=ART_REVIEW.data[n-1]
      check(item.dataset.act===(album?'detail-':'stage-')+n,c.code,n,'order')
      if(album){
        a.push(n)
        const actual=item.querySelector('img').getAttribute('src')
        check(actual===(entry.portrait?(n<=127?entry.portrait:entry.silhouette):entry.pixel),n,'img')
        check(!!item.querySelector('.draft')===!entry.portrait,n,'draft')
        check(item.querySelector('span').getBoundingClientRect().height<26,n,'text wrapping')
      }else{
        l.push(n)
        const r=item.getBoundingClientRect(),stat=item.querySelector('small').getBoundingClientRect()
        check(r.top>railEnd&&r.left>=grid.left&&r.right<=grid.right&&r.bottom<=get('.locate').getBoundingClientRect().top-3,n,'tile')
        check(stat.bottom<=r.bottom+1&&stat.width<=r.width,n,'tile overflow')
        check(item.querySelector('strong').textContent==String(n)&&item.querySelector('.tag').textContent===entry.badge.label,n,'labels')
      }
    }
   }
   for(const c of groups)testGroup(c,false)
   document.querySelector('#targets [data-act=album]').click()
   for(const c of groups)testGroup(c,true)
   return {levels:l.length,animals:a.length,problems}
  },db.categories)
  assert.deepEqual(inspect,{levels:175,animals:175,problems:[]},width+' '+JSON.stringify(inspect.problems.slice(0,4)))
  await shot('insects')
  await p.click('[data-act=left]')
  await p.waitForSelector('.tab[data-act=cat-prehistoric][aria-selected=true]')
  await shot('prehistoric',width===390||width===1366)
  await run('detail-129');await assertFits('.panel')
  assert.equal(await p.locator('.panel .draft').count(),1)
  await run('close')
  for(const [i,n] of [128,149,152,175].entries()){
   if(width<860)await p.click('.shelf-toggle')
   await p.click('[data-act=review-'+n+']')
   await assertFits('.panel')
   assert.equal(await p.locator('.specimen img').getAttribute('src'),data[n-1].portrait)
   await shot('detail-'+n)
   if(width<860)await p.click('.shelf-toggle')
   await p.click('#options [data-act=shadow-'+n+']')
   assert.equal(await p.locator('.specimen img').getAttribute('src'),data[n-1].silhouette)
   await assertFits('.panel')
   if(n===152)await shot('shadow-'+n)
   await p.click('.panel [data-act=win-'+n+']')
   assert.equal(await p.locator('.specimen img').getAttribute('src'),data[n-1].portrait)
   await assertFits('.panel')
   assert.equal(await p.locator('.bar span').textContent(),String(128+i)+' / 175')
   if(n===175||n===128)await shot('win-'+n)
   await p.click('.panel [data-act=home]')
   await p.waitForSelector('[aria-label="赤狐"]')
   if(width<860)await p.click('.shelf-toggle')
   await p.click('#options [data-act=show-'+n+']')
   await p.waitForSelector('#targets [aria-label="'+data[n-1].name+'"]')
   if(width===390||width===320||width===1366&&n===152){await p.waitForTimeout(800);await shot('island-'+n,true)}
   await p.click('#targets [data-act=pet]')
   await p.click('#targets [data-act=album]')
   await run('detail-'+n)
   assert.equal(await p.locator('.specimen img').getAttribute('src'),data[n-1].portrait)
   await run('win-'+n)
   assert.equal(await p.locator('.bar span').textContent(),String(128+i)+' / 175')
   await p.click('.panel [data-act=home]')
  }
  await run('complete')
  await p.waitForSelector('#targets [aria-label="赤狐"]')
  await run('levels')
  assert.equal(await p.locator('.bar span').textContent(),'175 / 175')
  await run('reset')
  await p.waitForSelector('#targets [aria-label="赤狐"]')
  await run('start')
  await assertFits('.panel')
  assert.equal(await p.locator('.panel h3').textContent(),data[127].name)
  await run('win-128')
  await run('stage-129')
  assert.equal(await p.locator('.panel h3').textContent(),data[128].name)
  await p.reload()
  await p.waitForSelector('#targets [aria-label="赤狐"]')
  await p.click('#targets [data-act=levels]')
  assert.equal(await p.locator('.bar span').textContent(),'127 / 175')
  assert.deepEqual(errors,[])
  return {width,height,...inspect,reviewCycles:4,unlockAndRepeat:true,allCollected:true,profileReset:true,networkRequests:0,errors}
 } finally {await context.close()}
}
try{
 const views=[[1366,820],[320,568],[360,640],[375,667],[390,844],[393,852],[430,932],[768,1024]]
 for(let idx=0;idx<views.length;idx+=3){console.log(views.slice(idx,idx+3));result.views.push(...await Promise.all(views.slice(idx,idx+3).map(x=>visit(...x))))}
 writeFileSync(join(checks,'report.json'),JSON.stringify(result,null,2)+'\n')
 console.log('Passed',result.views.length)
}finally{await browser.close()}
