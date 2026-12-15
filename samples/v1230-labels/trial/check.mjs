import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {badgeForScore} from '../../../game/level-badges.mjs'

const review=new URL('../../v1230/',import.meta.url), evidence=new URL('./evidence/',import.meta.url)
const dir=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../',import.meta.url)
const rows=JSON.parse(readFileSync(new URL('review/dashboard.json',review),'utf8')).map(r=>({
  id:r.id,order:r.order,name:r.name,base:badgeForScore(r.V2),alt:r.option&&badgeForScore(r.option.V2),hash:r.fingerprint,altHash:r.option?.fingerprint,
}))
const browser=await chromium.launch({channel:'chrome',headless:true})
const log={browser:browser.version(),runtime:'Offline headless Windows Chrome. Taps via touch simulation. No actual device test.',sha256:createHash('sha256').update(readFileSync(new URL('play.html',dir))).digest('hex'),errors:[],layouts:[]}
const context=await browser.newContext({offline:true,hasTouch:true,viewport:{width:1440,height:900},deviceScaleFactor:1})
const p=await context.newPage()
const pic=async filename=>{if(!process.argv[2])await p.screenshot({path:fileURLToPath(new URL(filename+'.png',evidence))})}
p.on('pageerror',e=>log.errors.push(e.message))
p.on('requestfailed',r=>log.errors.push(r.url().slice(0,128)))
p.on('request',r=>{if(/^https?:/.test(r.url()))log.errors.push('online request')})
p.setDefaultTimeout(6500)
if(!process.argv[2])mkdirSync(evidence,{recursive:true})
try{
 await p.goto(new URL('play.html?level=10',dir).href)
 await p.waitForSelector('#field[data-level]')
 await p.waitForFunction(()=>document.fonts.status==='loaded')
 log.versions=await p.evaluate(list=>{
  const tested=[]
  const jump=document.querySelector('#jump'),d=document.querySelector('#field').dataset
  for(const [i,r] of list.entries()){
   jump.value=String(i)
   jump.dispatchEvent(new Event('change'))
   const tile=document.querySelector('[data-id='+r.id+']')
   for (const state of r.alt?['candidate','original']:['candidate']){
    document.querySelector('[data-mode='+state+']').click()
    const expect=state==='candidate'&&r.alt||r.base
    const check=(pass,key)=>{if(!pass)throw Error(r.id+' / '+state+' / '+key)}
    check(tile.getAttribute('aria-current')==='true'&&tile.querySelector('b').textContent===r.name,'name')
    const tag=tile.querySelector('em')
    check(tag.textContent===expect.label&&tag.dataset.difficulty===String(expect.rank),'label')
    check(tag.style.getPropertyValue('--badge-fg')===expect.ink&&tag.style.getPropertyValue('--badge-bg')===expect.fill,'color')
    check(jump.options[i].text.endsWith(expect.label+' · '+r.name)&&jump.dataset.difficulty===String(expect.rank),'option')
    check(d.level===r.id&&d.mode===state&&d.status==='play'&&d.free==='5'&&d.flyMs==='180','game')
    check(document.querySelector('#chart').getAttribute('href')==='index.html?level='+r.order,'link')
    document.querySelector('[data-tab=proof]').click()
    check(document.querySelector('#panel code').innerText===(state==='candidate'&&r.altHash||r.hash),'proof')
    tested.push([r.id,state,expect.label])
   }
  }
  return tested
 },rows)
 assert.equal(log.versions.length,133)
 log.filters=await p.evaluate(()=>{
  const theme=document.querySelector('#theme'),jump=document.querySelector('#jump'),counts={}
  for(const opt of [...theme.options].reverse()){
   theme.value=opt.value;theme.dispatchEvent(new Event('change'))
   counts[opt.value]=jump.options.length
   for(const o of jump.options){
    const b=document.querySelectorAll('.sample')[Number(o.value)]
    if(b.hidden||!o.text.includes(b.querySelector('em').textContent))throw Error('filter '+opt.value)
   }
  }
  return counts
 })
 assert.equal(Object.keys(log.filters).length,11)
 assert.equal(log.filters.switch,8)
 await p.selectOption('#theme','switch')
 await p.selectOption('#jump','39')
 await p.click('[data-mode=original]')
 assert.equal(await p.innerText('[data-id=R040] em'),rows[39].base.label)
 await p.click('[data-mode=candidate]')
 assert.equal(await p.innerText('[data-id=R040] em'),rows[39].alt.label)
 await p.click('[data-tab=art]')
 await p.waitForTimeout(300)
 await pic('desktop')
 await p.selectOption('#theme','')
 assert.equal(await p.innerText('[data-id=R001] em'),rows[0].base.label)
 await p.selectOption('#jump','124')
 assert.equal(await p.getAttribute('#field','data-mode'),'candidate')
 for(const [width,height] of [[320,568],[360,640],[375,667],[390,844],[393,852],[430,932],[686,768],[768,860],[1001,768],[1080,810],[1380,900]]){
   await p.setViewportSize({width,height})
   await p.waitForTimeout(100)
   const sizes=await p.evaluate(()=>{
    const $=s=>document.querySelector(s)
    const out={width:innerWidth,height:innerHeight}
    function assertOK(k,val){if(!val)throw Error(k+' on '+innerWidth)}
    for(const select of [$('#theme'),$('#jump')]){
     const c=document.createElement('canvas').getContext('2d')
     const style=getComputedStyle(select)
     c.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily
     const max=Math.max(...Array.from(select.options,o=>c.measureText(o.text).width))
     const usable=select.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-17
     out[select.id]=[Math.round(max),Math.round(usable)]
     assertOK(select.id+' '+out[select.id],max<=usable+1)
    }
    const tags=[...document.querySelectorAll('#samples .sample em')].filter(b=>b.getBoundingClientRect().height)
    out.visibleTags=tags.length
    for(const t of tags){
     const r=t.getBoundingClientRect(),tile=t.closest('.sample').getBoundingClientRect()
     const n=t.parentNode.querySelector('b').getBoundingClientRect()
     assertOK('badge fit',r.left>=tile.left&&r.right<=tile.right&&r.top>=n.bottom-0.1&&r.bottom<=tile.bottom+0.1&&n.left>=tile.left&&n.right<=tile.right)
    }
    assertOK('all badges accounted',tags.length===(innerWidth>685?125:0))
    assertOK('no horizontal overflow',document.documentElement.scrollWidth<=innerWidth)
    return out
   })
   log.layouts.push(sizes)
   if(width===360)await pic('small-long-name')
 }
 await p.setViewportSize({width:390,height:844})
 await p.selectOption('#theme','switch')
 await p.selectOption('#jump','9')
 await p.tap('[data-mode=candidate]')
 await pic('mobile')
 const proof=JSON.parse(readFileSync(new URL('proposals/data/R010.proof.json',review)))
 await p.tap('[data-column="'+proof.path[0]+'"]')
 assert.equal(await p.getAttribute('#field','data-step'),'1')
 await p.tap('#restart')
 assert.equal(await p.getAttribute('#field','data-step'),'0')
 assert.equal(await p.getAttribute('#field','data-mode'),'candidate')
 assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0)
 log.touch={firstPick:true,restart:true}
 // Exercise each approved queue, beginning from a fresh link and clicking the proof columns on actual animation frames.
 async function replay(r){
   const page=await context.newPage()
   await page.setViewportSize({width:390,height:844})
   page.on('pageerror',e=>log.errors.push(e.message))
   page.on('requestfailed',r=>log.errors.push(r.url().slice(0,128)))
   const proof=JSON.parse(readFileSync(new URL('proposals/data/'+r.id+'.proof.json',review)))
   assert.equal(proof.fingerprint,r.altHash)
   try{
    await page.goto(new URL('play.html?level='+r.order,dir).href)
    await page.waitForSelector('#field[data-level]')
    assert.equal(await page.getAttribute('#field','data-mode'),'candidate')
    assert.equal(await page.getAttribute('#field','data-level'),r.id)
    const played=await page.evaluate(expected=>new Promise((resolve,reject)=>{
     const d=document.querySelector('#field').dataset,cols=[...document.querySelectorAll('[data-column]')],t=performance.now()
     let last=-1000
     function tick(now){
      if(now-t>90000)return reject(Error(d.level+' timeout step '+d.step))
      if(d.status!=='play')return resolve({id:d.level,status:d.status,steps:+d.step,remaining:+d.remaining})
      const i=+d.step,s=expected[i]
      if(+d.free===0&&cols.some(b=>!b.disabled))return reject(Error('full'))
      if(s&&cols[s.c].dataset.legal==='true'&&now-last>=100){
       cols[s.c].click()
       if(+d.step!==i+1||+d.remaining!==s.left||d.chosen!==s.chosen)return reject(Error('step mismatch '+i))
       last=now
      }
      requestAnimationFrame(tick)
     }
     requestAnimationFrame(tick)
    }),proof.frames.slice(1).map((f,i)=>({c:proof.path[i],left:f.remainingPixels,chosen:f.selected.map(x=>x.id).sort((a,b)=>a-b).join(',')})))
    assert.deepEqual(played,{id:r.id,status:'win',steps:proof.path.length,remaining:0})
    console.log(played)
    return played
   }finally{await page.close()}
 }
 log.replays=[]
 const queue=rows.filter(r=>r.alt)
 for(let n=0;n<queue.length;n+=4)log.replays.push(...await Promise.all(queue.slice(n,n+4).map(replay)))
 assert.equal(log.replays.length,8)
 assert.deepEqual(log.errors,[])
 if(!process.argv[2])writeFileSync(new URL('checks.json',evidence),JSON.stringify(log,null,2)+'\n')
 console.log(log.versions.length,'selections',log.layouts.length,'screens',log.filters,log.touch)
}finally{await browser.close()}
