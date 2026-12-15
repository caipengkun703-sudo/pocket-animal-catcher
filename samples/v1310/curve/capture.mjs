import {chromium} from 'playwright-core'
import {readFileSync as read} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const here=fileURLToPath(new URL('.',import.meta.url))
process.chdir(here)
const url=new URL('./index.html',import.meta.url).href
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const [width,height] of [[1440,900],[1024,768],[390,844],[360,640]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:width===1440?Number(process.env.CURVE_RES||2):1,offline:true})
  const p=await ctx.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await p.goto(url);await p.evaluate(()=>document.fonts.ready)
  assert.deepEqual(errors,[])
  assert.equal(await p.locator('[data-n]').count(),175)
  assert.equal(await p.locator('.alternate:visible').count(),7)
  assert.equal(await p.locator('.tile').count(),7)
  assert.equal(await p.locator('#observed button').count(),3)
  assert(await p.evaluate(()=>[...document.images].every(i=>i.naturalWidth)))
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  if(width===1440){
    await p.evaluate(()=>document.body.classList.add('static'))
    await p.screenshot({path:'curve-175.png',fullPage:true})
    await p.evaluate(()=>document.body.classList.remove('static'))
    const saved=read('curve-175.png')
    console.log('PNG',saved.readUInt32BE(16),saved.readUInt32BE(20))
    assert.equal(await p.evaluate(()=>JSON.parse(document.querySelector('#dataset').textContent).csv),read('curve-175.csv','utf8'))
    const download=p.waitForEvent('download');await p.click('#file')
    const file=await download
    const stream=await file.createReadStream(),chunks=[]
    for await(const chunk of stream)chunks.push(chunk)
    assert.deepEqual(Buffer.concat(chunks),read('curve-175.csv'))
  }
  for(const [value,name] of [['1','小鸡'],['159','蚂蚁'],['S01','三角龙'],['N04','棘龙'],['天牛','天牛'],['175','光明女神蝶']]){
   await p.fill('#find',value);await p.press('#find','Enter')
   assert((await p.locator('#details').innerText()).includes(name))
   assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  }
  assert(await p.locator('#next').isDisabled())
  await p.click('#previous')
  assert.equal(await p.inputValue('#find'),'174')
  await p.fill('#find','176');await p.click('#go')
  assert(await p.isVisible('#problem'))
  await p.click('[data-go="159"]')
  assert.equal(await p.inputValue('#find'),'159')
  assert((await p.locator('#details').innerText()).includes('43.5 → 41'))
  await p.click('#toggle')
  assert.equal(await p.locator('.alternate:visible').count(),0)
  await p.click('#toggle')
  assert.equal(await p.locator('.alternate:visible').count(),7)
  await p.click('[data-n="131"]')
  assert((await p.locator('#details').innerText()).includes('甲龙'))
  assert.deepEqual(errors,[])
  console.log(width,'pass')
  await ctx.close()
 }
}finally{await browser.close()}
