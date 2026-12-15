import {chromium} from 'playwright-core'
import {readFileSync as read,writeFileSync as write,mkdirSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const base=resolve(process.argv[2]||'D:/AnimalCatcher')
const dir=join(base,'v120-stage4.1-review')
const source=JSON.parse(read(join(base,'animal-catcher-210-v1.2.0-final/index.json'),'utf8')).levels
const status=JSON.parse(read(join(dir,'gallery/index.json'),'utf8')).byAnimalId
const path=f=>join(dir,f), url=f=>pathToFileURL(path(f)).href
const sha=f=>createHash('sha256').update(read(f)).digest('hex')
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({executablePath:chrome,headless:true})
const logs=[],shots=[],leaks=[],errors=[]
const sizes=[[320,568,0,0],[360,640,24,16],[375,667,20,0],[390,844,47,34],[393,852,59,34],[430,932,59,34],[1280,900,0,0]]
const sample=[128,149,152,175]
const groups=['domestic','forest','grassland','ocean','zoo','prehistoric','insect']
mkdirSync(path('previews'),{recursive:true})
let cards=0,detailCount=0,combos=0
async function ready(p){
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,i=>i.decode()))})
}
async function shot(p,name,selector){
 await ready(p)
 const file='previews/'+name+'.png'
 const el=selector?p.locator(selector):p
 await el.screenshot({path:path(file),animations:'disabled'})
 shots.push({file,sha256:sha(path(file)),width:read(path(file)).readUInt32BE(16),height:read(path(file)).readUInt32BE(20)})
}
async function open(w,h,scale=2,mobile=true){
 const p=await browser.newPage({offline:true,viewport:{width:w,height:h},deviceScaleFactor:scale,isMobile:mobile,hasTouch:mobile})
 p.setDefaultTimeout(4500)
 p.on('pageerror',e=>errors.push(String(e)))
 p.on('request',req=>{if(!req.url().startsWith(url('').replace(/\/$/,'')+'/')) leaks.push(req.url())})
 p.on('requestfailed',req=>{if(req.failure()?.errorText!=='net::ERR_ABORTED') errors.push(req.url())})
 await p.goto(url('index.html'))
 return p
}
async function navigate(p,g){
 await p.locator('[data-group="'+g+'"]').click()
 assert.equal(await p.locator('#tabs [aria-pressed=true]').getAttribute('data-group'),g)
 await ready(p)
}
async function mode(p,key){
 if(await p.locator('#more').isVisible()) await p.locator('#more').click()
 await p.locator('[data-mode="'+key+'"]').click()
 await ready(p)
 const expected=key==='full'?210:key==='empty'?0:91
 assert.equal(await p.locator('#total').textContent(),expected+' / 210')
}
async function close(p){await p.locator('.close[data-close]').click()}
async function mobile(w,h,top,bottom){
 const p=await open(w,h,w>810?1:2,w<=810)
 await p.addStyleTag({content:':root{--top:'+top+'px;--bottom:'+bottom+'px}'})
 await ready(p)
 const db=await p.evaluate(()=>window.GALLERY.animals)
 assert.equal(db.length,210)
 for(const [i,a] of db.entries()){
   const b=source[i]
   assert.deepEqual([a.id,a.animalId,a.n,a.levelId,a.pos,a.group,a.name,a.status],[b.id,b.animalId,b.displayOrder,b.levelId,b.categoryOrder,b.category,b.name,status[b.animalId].status])
   assert.equal(a.pixel,'art/pixels/'+a.id+'.png')
   assert.equal(a.hd,a.status==='to_create'?null:'art/animals/'+a.id+'-hd.png')
   assert.equal(a.shadow,a.status==='to_create'?null:'art/animals/'+a.id+'-shadow.png')
 }
 if(w===1280)await shot(p,'desktop')
 else await shot(p,w+'-prehistoric')
 const event=w>810?'click':'tap'
 await p.locator('[data-dir="1"]')[event]()
 assert.equal(await p.locator('#group').textContent(),'昆虫王国')
 if(w===390)await shot(p,'390-insect')
 await p.locator('[data-dir="1"]')[event]()
 assert.equal(await p.locator('#group').textContent(),'家养动物')
 await p.locator('[data-dir="-1"]')[event]()
 assert.equal(await p.locator('#group').textContent(),'昆虫王国')
 let groupsTested=[]
 for(const g of groups){
    await navigate(p,g)
    const measured=await p.evaluate(([top,bottom])=>{
      const q=s=>document.querySelector(s),r=x=>x.getBoundingClientRect()
      const c=q('#cards'),els=[...c.children], t=q('#tabs [aria-pressed=true]'),tabs=r(q('#tabs'))
      const positions=els.map(x=>r(x))
      c.scrollTop=100000
      const tail=r(els.at(-1)).bottom<=r(c).bottom+1
      c.scrollTop=0
      const last=els.at(-1)
      const ok=els.every(x=>{
        const box=r(x),label=r(x.querySelector('.identity')),tag=x.querySelector('em'),pic=r(x.querySelector('img'))
        return box.left>=r(c).left-1&&box.right<=r(c).right+1&&label.left>=box.left&&label.right<=box.right&&
          (!tag||r(tag).bottom<=pic.top+0.5)&&label.top>=pic.bottom-1&&x.scrollWidth<=x.clientWidth+1
      })
      return {labels:ok,tail,rows:new Set(positions.map(x=>Math.round(x.y))).size,
        columns:new Set(positions.map(x=>Math.round(x.x))).size,visibleTab:r(t).left>=tabs.left-1&&r(t).right<=tabs.right+1,
        ids:els.map(x=>Number(x.dataset.no)),heading:q('#group').textContent,
        progress:q('#progress').textContent,owned:els.filter(e=>e.classList.contains('owned')).length,
        safe:r(q('header')).top>=top&&r(c).bottom<=innerHeight-bottom&&document.body.scrollWidth<=innerWidth&&
          r(last).width>76&&r(c).height>=r(last).height}
    },[top,bottom])
    const group=source.filter(x=>x.category===g).sort((a,b)=>a.categoryOrder-b.categoryOrder)
    assert.deepEqual(measured.ids,group.map(x=>x.displayOrder))
    assert.equal(measured.heading,group[0].categoryName)
    assert.equal(measured.progress,'已捕捉 '+measured.owned+' / 30')
    for(const k of ['labels','tail','safe','visibleTab']) assert(measured[k],[w,g,k,JSON.stringify(measured)].join(' '))
    assert.equal(measured.rows,10);assert.equal(measured.columns,3)
    groupsTested.push(measured)
    if(w===390&&g==='zoo'){
      await p.locator('#cards').evaluate(e=>e.scrollTop=e.scrollHeight)
      await shot(p,'390-zoo-end')
    }
    if(w===390&&g==='forest')await shot(p,'390-forest')
    if(w===390&&g==='insect'){
      await p.locator('#cards').evaluate(e=>e.scrollTop=e.scrollHeight)
      await shot(p,'390-insect-end')
    }
 }
 for(const n of sample){
   if(w<=810) await p.locator('#more').tap()
   await p.locator('[data-sample="'+n+'"]')[event]()
   await ready(p)
   assert.equal(await p.locator('#title').textContent(),n+' · '+db[n-1].name)
   const inside=await p.evaluate(([t,b])=>{
     const el=document.querySelector('.sheet'), r=el.getBoundingClientRect()
     return r.top>=t&&r.bottom<=innerHeight-b&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1
   },[top,bottom])
   assert(inside,w+' sample '+n+' detail clipped')
   if(w===390)await shot(p,'detail-'+n)
   for(const key of ['shadow','pixel','hd']){
     await p.locator('[data-view="'+key+'"]')[event]()
     assert.equal(await p.locator('.portrait img').getAttribute('src'),db[n-1][key])
     if(w===390&&key==='shadow') await shot(p,'locked-'+n)
   }
   const total=async()=>parseInt(await p.locator('#total').textContent())
   const last=await total(), btn=p.locator('.card[data-no="'+n+'"]'), owned=await btn.evaluate(b=>b.classList.contains('owned'))
   await p.locator('[data-flip]')[event]()
   assert.equal(await total(),last+(owned?-1:1))
   assert.equal(await btn.locator('img').getAttribute('src'),owned?db[n-1].shadow:db[n-1].hd)
   if(w===390)await shot(p,'card-'+n+(owned?'-shadow':'-hd'),'.card[data-no="'+n+'"]')
   await btn[event]()
   await p.locator('[data-flip]')[event]()
   assert.equal(await total(),last)
   if(w===390)await shot(p,'card-'+n+(owned?'-hd':'-shadow'),'.card[data-no="'+n+'"]')
 }
 for(const g of ['prehistoric','insect']){
   if(w<=810) await p.locator('#more').tap()
   await p.locator('#panel [data-scene="'+g+'"]')[event]()
   for(const n of [0,...sample.filter(n=>db[n-1].group===g)]){
     await p.locator('[data-actor="'+n+'"]')[event]()
     await ready(p)
     assert.equal(await p.locator('.stage img').count(),n?2:1)
     if(n)assert.equal(await p.locator('.stage .actor').getAttribute('src'),db[n-1].hd)
     assert(await p.evaluate(()=>{const e=document.querySelector('.sheet');return e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1}),w+' floating island clipped')
     if(w===390)await shot(p,'island-'+(n||g))
   }
   await p.locator('[data-jump]')[event]()
   assert.equal(await p.locator('#group').textContent(),g==='insect'?'昆虫王国':'史前动物')
 }
 if(w===390){
   await p.locator('#more').tap();await shot(p,'390-panel');await p.locator('#shut').tap()
 }
 if(w===390||w===1280){
   for(const m of ['empty','full']){
     await mode(p,m)
     for(const g of groups){
       await navigate(p,g)
       assert.equal(await p.locator('#progress').textContent(),'已捕捉 '+(m==='full'?30:0)+' / 30')
       const res=await p.evaluate(async m=>{
         const q=s=>document.querySelector(s)
         const results=[]
         for(const b of document.querySelectorAll('.card')){
            const n=Number(b.dataset.no), a=window.GALLERY.animals[n-1]
            const expected=a.hd?(m==='full'?a.hd:a.shadow):a.pixel
            if(b.querySelector('img').getAttribute('src')!==expected||!!b.querySelector('.draft')===!!a.hd) throw Error('card '+n)
            b.click()
            const portrait=q('.portrait img')
            await portrait.decode()
            if(!portrait.naturalWidth||portrait.getAttribute('src')!==expected||q('#title').textContent!==n+' · '+a.name) throw Error('detail '+n)
            if(!a.hd&&(!q('.note').textContent.includes('占位')||q('[data-flip]')))throw Error('unmarked draft')
            q('.close[data-close]').click()
            results.push(n)
         }
         return results
       },m)
       cards+=res.length;detailCount+=res.length;combos++
       assert.deepEqual(res,groupsTested[groups.indexOf(g)].ids)
     }
   }
   await mode(p,'demo')
   await p.reload();assert.equal(await p.locator('#total').textContent(),'91 / 210')
   assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0])
 }
 if(w===390||w===1280){
   await p.goto(url('review.html'));await ready(p)
   const all=await p.locator('#compare article').count()
   assert.equal(all,4)
   if(w===1280){
     await p.setViewportSize({width:1150,height:1300})
     await shot(p,'style-comparison','#board');await shot(p,'two-islands','#lands')
   }
   assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
   await p.locator('#compare article a').first().click()
   await ready(p);assert.equal(await p.locator('#title').textContent(),'128 · 迅猛龙')
   await close(p)
 }
 await p.close()
 logs.push({width:w,height:h,top,bottom,groups:groupsTested})
 console.log('PASS',w,h)
}
const rotated=[]
async function landscape(w,h,side,bottom){
 const p=await open(w,h)
 await p.addStyleTag({content:':root{--left:'+side+'px;--right:'+side+'px;--bottom:'+bottom+'px}'})
 for(const g of groups){
   await navigate(p,g)
   assert(await p.locator('#progress').isVisible())
   assert(await p.evaluate(()=>{const list=document.querySelector('#cards'); list.scrollTop=list.scrollHeight
     return list.lastElementChild.getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom+1&&list.scrollWidth<=list.clientWidth+1&&list.clientHeight>=list.lastElementChild.clientHeight}))
 }
 await shot(p,w+'-landscape')
 await mode(p,'full')
 await p.locator('#more').tap()
 assert.equal(await p.locator('.inner').evaluate(e=>e.scrollTop),0)
 await p.locator('#shut').tap()
 assert.equal(await p.evaluate(()=>document.activeElement?.id),'more')
 await p.locator('.card[data-no="210"]').tap()
 assert.equal(await p.locator('#title').textContent(),'210 · 水黾')
 await p.locator('.lavender').tap()
 assert(await p.locator('#layer').isHidden())
 rotated.push({width:w,height:h,side,bottom,groups:groups.length,panelReset:true})
 await p.close()
 console.log('PASS rotated',w,h)
}
try{
 for(const size of [[667,375,0,0],[844,390,44,21]]) await landscape(...size)
 for(const size of sizes) await mobile(...size)
 assert.deepEqual(leaks,[]);assert.deepEqual(errors,[])
 const result={platform:'Offline headless Chromium viewport simulation',browser:browser.version(),cards,detailCount,combos,logs,rotated,shots,errors,leaks}
 write(path('reports/preview-check.json'),JSON.stringify(result,null,2)+'\n')
 console.log('PASS',cards,detailCount,shots.length,errors.length)
}finally{await browser.close()}
