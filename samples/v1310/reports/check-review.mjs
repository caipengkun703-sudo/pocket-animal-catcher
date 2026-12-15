import {chromium} from 'playwright-core'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',headless:true})
const url=new URL('./review.html',import.meta.url)
const target=new URL('../candidate-175/SHA256SUMS.txt',url)
const runs=[]
try {
 for(const [width,height] of [[360,640],[1366,820]]){
  const ctx=await browser.newContext({viewport:{width,height},offline:true})
  const p=await ctx.newPage(),errors=[]
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  p.on('pageerror',e=>errors.push(String(e)))
  await p.goto(url.href)
  const result=await p.evaluate(()=>({headers:[...document.querySelectorAll('h2[id]')].map(x=>x.id),overflow:document.documentElement.scrollWidth>innerWidth,tables:document.querySelectorAll('table').length,links:[...document.querySelectorAll('a')].map(x=>x.href)}))
  assert.equal(result.headers.length,7);assert(!result.overflow)
  for(const link of result.links){
    const u=new URL(link);assert.equal(u.protocol,'file:')
    if(u.href!==target.href)assert(existsSync(u),link)
  }
  await p.goto(new URL('../web/index.html?id=N34&v=proposal',url).href)
  await p.waitForFunction(()=>document.body.innerText.includes('第 163 关'))
  await p.goto(new URL('../web/play.html?id=N34&v=proposal',url).href)
  await p.waitForFunction(()=>document.body.innerText.includes('蚕蛾'))
  await p.goto(new URL('../curve/index.html#159',url).href)
  await p.waitForFunction(()=>document.body.innerText.includes('蚂蚁'))
  assert.deepEqual(errors,[])
  runs.push({width,height,sections:result.headers,links:result.links.length,tables:result.tables,errors})
  await ctx.close()
 }
 writeFileSync(new URL('./report-checks.json',url),JSON.stringify({browser:browser.version(),offline:true,packagingOnly:['candidate-175/SHA256SUMS.txt'],runs},null,2)+'\n')
 console.log('OK',runs)
} finally {await browser.close()}
