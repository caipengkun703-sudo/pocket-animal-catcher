import {chromium} from 'playwright-core'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {cpus} from 'node:os'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const out=resolve(root,'trial/evidence')
mkdirSync(out,{recursive:true})
const path=f=>resolve(root,f)
const read=f=>JSON.parse(readFileSync(path(f),'utf8'))
const save=(f,j)=>writeFileSync(resolve(out,f),JSON.stringify(j,null,2)+'\n')
const hash=f=>createHash('sha256').update(readFileSync(path(f))).digest('hex')
const session=await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']})
const errors=[],calls=[]
const env={environment:'Windows Chrome headless offline mobile viewport emulation, not a device test',cpu:cpus()[0].model,version:session.version()}
async function open(f,width=390,height=844,dpr=2) {
 const c=await session.newContext({viewport:{width,height},deviceScaleFactor:dpr,offline:true,hasTouch:true})
 const page=await c.newPage()
 page.setDefaultTimeout(6500)
 page.on('pageerror',e=>{console.log(String(e));errors.push(String(e))})
 page.on('request',r=>{if(/^https?:/.test(r.url()))calls.push(r.url())})
 const dev=await c.newCDPSession(page)
 await dev.send('Performance.enable')
 const heap=async(gc=false)=>{if(gc)await dev.send('HeapProfiler.collectGarbage');return (await dev.send('Performance.getMetrics')).metrics.find(m=>m.name==='JSHeapUsedSize').value}
 await page.goto(pathToFileURL(path(f)).href)
 await page.waitForSelector('#field[data-level]')
 return {c,page,field:page.locator('#field'),dev,heap}
}

const rows=read('analysis/roster.json')
try{
 for(const i of [1,2,3,4,5,0]) {
  const batch='Batch0'+i, f=i?'batches/'+batch+'.html':'index.html'
  const picked=rows.filter(s=>!i||Math.ceil(s.order/25)===i)
  const {page,c,heap}=await open(f,1440,900,1)
  const before=await heap(true)
  const checks=await page.evaluate(async picks=>{
    const q=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s))
    const input=(s,v)=>{q(s).value=v;q(s).dispatchEvent(new Event('change'))}
    const click=s=>q(s).click(),tab=t=>click('[data-tab="'+t+'"]')
    const rows=[]
    for(let i=0;i<picks.length;i++) {
      const p=picks[i],verify=(ok,key)=>{if(!ok)throw Error(p.id+' '+key)}
      input('#jump',String(i))
      for(const mode of ['old','new']){
        click('[data-mode="'+mode+'"]')
        const d=q('#field').dataset
        verify(d.level===p.id&&d.status==='play'&&d.mode===mode&&d.flyMs==='180'&&q('#title').textContent===p.name,'switch')
        const row={id:p.id,mode,initMs:+d.initMs,pixels:+d.remaining,canvas:JSON.parse(d.canvas)}
        tab('proof');row.steps=all('.path span').length
        tab('difficulty');verify(!/NaN|undefined/.test(q('#panel').innerText),'metrics')
        tab('art')
        if(mode==='new'){
          const imgs=all('#panel img')
          await Promise.all(imgs.map(x=>x.decode()))
          row.images=imgs.map(x=>[x.naturalWidth,x.naturalHeight])
          verify(imgs.length===4&&row.images[2][0]===512&&row.images[3][0]===512,'HD')
          click('#inspect')
          row.phone=[0,1,2,3].map(index=>{
           input('#device',String(index))
           return all('#gallery canvas').map(e=>+e.dataset.unit)
          })
          click('[data-size=native]')
          verify(all('#gallery canvas').every((el,j)=>el.width===imgs[j].naturalWidth&&el.height===imgs[j].naturalHeight),'matrix')
          click('#done')
        }
        rows.push(row)
      }
    }
    return rows
  },picked)
  for(const r of checks){
    const info=read('data/'+r.mode+'/'+r.id+'.stats.json')
    assert.equal(r.steps,info.steps);assert.equal(r.pixels,info.pixels)
    if(r.phone)assert.ok(r.phone.flat().every(n=>n>0))
  }
  const after=await heap(true)
  const themes=await page.evaluate(()=>{
    const t=document.querySelector('#theme'),j=document.querySelector('#jump')
    const sizes={}
    for(const key of [...t.options].map(x=>x.value).reverse()){
      t.value=key;t.dispatchEvent(new Event('change'));sizes[key]=j.options.length
      if(j.value==='')throw Error('empty selection')
    }
    return sizes
  })
  if(!i)for(const name of ['家养','森林','草原','海洋','动物园'])assert.equal(themes[name],25)
  await page.locator('#blind').click()
  assert.equal(await page.locator('#title').innerText(),'猜猜是谁')
  assert.equal(await page.locator('#panel img').count(),2)
  assert.equal(await page.locator('#theme').isDisabled(),true)
  assert.equal(await page.locator('#samples img').count(),0)
  await page.locator('#jump').selectOption('0')
  await page.locator('[data-tab=review]').click()
  await page.selectOption('#opinion','需要复测')
  await page.fill('#memo','自动化测试，仅用于校验独立存储')
  await page.click('#save')
  assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),['pocket-animal.stage2.2.pixel-review.1'])
  const download=page.waitForEvent('download')
  await page.click('#export')
  const items=JSON.parse(readFileSync(await (await download).path(),'utf8'))
  assert.equal(items.length,picked.length);assert.equal(items[0].result,'需要复测')
  await page.reload()
  await page.click('[data-tab=review]')
  assert.equal(await page.inputValue('#opinion'),'需要复测')
  if(!i){
    await page.selectOption('#jump','49')
    await page.click('[data-tab=art]')
    await page.waitForTimeout(350)
    await page.screenshot({path:resolve(out,'desktop.png')})
  }
  await c.close()
  assert.deepEqual(errors,[]);assert.deepEqual(calls,[])
  save(i?batch+'.json':'browser.json',{...env,file:f,hash:hash(f),before,after,themes,checks,calls,errors,pass:true})
  console.log(f,checks.length,themes)
 }
 for(const [width,height] of [[360,640],[375,667],[390,844],[393,852],[430,932]]){
  const {c,page}=await open('index.html',width,height)
  await page.selectOption('#jump','124')
  const limits=await page.evaluate(()=>['#jump','#title','#journal-button','#field','#bottom'].map(k=>{
    const b=document.querySelector(k).getBoundingClientRect()
    return {k,x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}
  }))
  console.log(width,limits.at(-1))
  assert.ok(limits.every(l=>l.w>0&&l.x>=-1&&l.y>=-1&&l.right<=width+1&&l.bottom<=height+1))
  await page.waitForTimeout(180)
  await page.screenshot({path:resolve(out,'mobile-'+width+'.png')})
  await page.tap('#journal-button')
  await page.tap('#inspect')
  await page.tap('[data-size=native]')
  await page.tap('#done')
  await page.tap('#close')
  await page.tap('#blind')
  await page.selectOption('#jump','11')
  await page.tap('[data-column="'+read('data/new/R012.proof.json').path[0]+'"]')
  assert.equal(await page.getAttribute('#field','data-step'),'1')
  await c.close()
 }
 assert.deepEqual(errors,[]);assert.deepEqual(calls,[])
 console.log('OK')
}finally{await session.close()}

