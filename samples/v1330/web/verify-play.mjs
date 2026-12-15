// Local Chrome with the file: entry and a controlled presentation clock, no connections.
import {collect,dataFile} from './data.mjs'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {chromium} from 'playwright-core'
const smoke=process.argv.includes('--smoke'),all=(await collect(smoke)).samples
const dir=new URL(smoke?'smoke/':'./',import.meta.url)
const file=name=>fileURLToPath(new URL(name,dir))
const url=new URL('play.html',dir)
const checks=smoke?'':'play-checks/'
mkdirSync(file(checks),{recursive:true})
const page=readFileSync(file('play.html'),'utf8')
const pack=JSON.parse(page.match(/id="pack">([\s\S]*?)<\/script>/)[1])
assert.equal(pack.samples.length,all.length)
for(const [i,s] of all.entries()){
  const {policy}=pack.samples[i]
  assert.deepEqual(pack.samples[i],s)
  assert.equal(policy.length,4)
}
const browser=await chromium.launch({channel:'chrome',headless:true})
const results={host:'Chrome '+browser.version()+', offline file URL, controlled animation clock. No device tests.',
  sha256:createHash('sha256').update(page).digest('hex'),screens:[],replays:[]}
const sizes=[[320,568],[360,640],[390,844],[430,932],[768,1024],[1366,820]]
const key='pocket-animal.stage33.review.v1.'
try{
 for(const [i,[width,height]] of sizes.entries()){
  const p=await browser.newPage({viewport:{width,height},offline:true})
  const errors=[]
  p.on('pageerror',err=>errors.push(String(err)))
  p.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))errors.push(r.url())})
  await p.addInitScript(prefix=>{
    let now=1000,id=0
    const req=new Map()
    window.requestAnimationFrame=f=>{req.set(++id,f);return id}
    window.cancelAnimationFrame=id=>req.delete(id)
    window.advance=ms=>{now+=ms;const callbacks=[...req.values()];req.clear();for(const f of callbacks)f(now)}
    performance.now=()=>now
    const original=Storage.prototype.setItem
    Storage.prototype.setItem=function(k,v){if(!k.startsWith(prefix))throw Error(k);return original.call(this,k,v)}
    window.push=s=>document.querySelector(s).click()
  },key)
  const chosen=all[i%all.length]
  const incoming={at:Date.now(),verdict:2,tags:['偏难'],memo:'离线输入测试：#&? +'}
  await p.goto(url.href+'?id='+chosen.id+'#note='+encodeURIComponent(JSON.stringify(incoming)))
  assert.deepEqual(errors,[])
  assert.equal(await p.locator('#title').textContent(),chosen.name)
  const shot=async name=>{
    if([320,390,1366].includes(width))await p.screenshot({path:file(checks+name+'-'+width+'.png')})
  }
  await p.mouse.move(0,0);await shot('play')
  const bounds=await p.evaluate(()=>{
    const rect=id=>document.querySelector(id).getBoundingClientRect()
    const w=document.body.scrollWidth,h=document.body.scrollHeight
    const board=JSON.parse(document.querySelector('#field').dataset.canvas)
    return {w,h,overlap:rect('h1').right>rect('#restart').left||rect('h1').left<rect('#sound').right,unit:board.unit}
  })
  assert(!bounds.overlap&&bounds.w<=width+1&&bounds.h<=height+1&&bounds.unit>0,JSON.stringify({width,bounds}))
  if(width<=1000)await p.evaluate(()=>push('#journal-button'))
  assert.equal(await p.locator('#memo').inputValue(),incoming.memo)
  await p.evaluate(()=>{
    push('#verdict button:nth-child(2)');push('#tags button:nth-child(1)')
    const memo=document.querySelector('#memo')
    memo.value='已有备注 · #1 & #2'
    memo.dispatchEvent(new Event('input'))
    push('#save');push('[data-tab=difficulty]')
  })
  assert((await p.locator('#panel').innerText()).includes('策略模拟通关率'))
  await p.evaluate(()=>push('[data-tab=proof]'))
  assert.equal(await p.locator('#panel tbody tr').count(),chosen.steps)
  await p.evaluate(()=>push('[data-tab=review]'))
  const saved=await p.evaluate(k=>{
    const current=JSON.parse(localStorage.getItem(k))
    const target=new URL(document.getElementById('chart').href)
    return {current,back:JSON.parse(new URLSearchParams(target.hash.slice(1)).get('note')),target:target.search,keys:Object.keys(localStorage)}
  },key+chosen.id+'.'+chosen.fp)
  assert.deepEqual(saved.current,saved.back)
  assert.equal(saved.current.memo,'已有备注 · #1 & #2')
  assert.equal(saved.current.verdict,1)
  assert.deepEqual(saved.current.tags,['偏难','物种清晰'])
  assert.equal(saved.target,'?id='+chosen.id)
  assert.equal(saved.keys.length,1)
  await shot('journal')
  if(width<=1000)await p.evaluate(()=>push('#close'))
  results.screens.push({width,height,id:chosen.id,bounds,notes:'local and hash handoff'})
  for(const [k,s] of all.entries()){
    if(k%sizes.length!==i)continue
    await p.goto(url.href+'?id='+s.id)
    await p.evaluate(()=>{push('#sound');push('#restart');push('[data-tab=record]');advance(1)})
    assert.equal(await p.locator('#title').textContent(),s.name)
    assert.equal(await p.locator('#tier').textContent(),s.badge.label+'   ·   V2 '+s.V2)
    const {path,fingerprint}=dataFile(s.id,'.proof')
    const outcome=await p.evaluate(path=>{
      const z=document.querySelector('#field').dataset
      for(const [i,col] of path.entries()){
        const b=document.querySelector('[data-column="'+col+'"]')
        if(b.disabled||b.dataset.legal!=='true')throw Error(z.level+' illegal step '+(i+1))
        b.click()
        advance(90);advance(130);advance(5000)
      }
      return {status:z.status,steps:+z.step,log:document.querySelectorAll('.record').length,peak:+z.peak,
        remaining:+z.remaining,ms:+z.flyMs,percent:document.querySelector('#progress b').textContent}
    },path)
    assert.equal(outcome.status,'win')
    assert.equal(outcome.steps,path.length);assert.equal(outcome.log,path.length)
    assert.equal(outcome.remaining,0);assert.equal(outcome.ms,180);assert.equal(outcome.percent,'100%')
    results.replays.push({id:s.id,fingerprint,width,...outcome})
    await p.evaluate(()=>push('#again'));assert.equal(await p.locator('#field').getAttribute('data-step'),'0')
  }
  assert.deepEqual(errors,[])
  console.log(width,'passed',results.replays.length)
  await p.close()
 }
 assert.equal(new Set(results.replays.map(e=>e.id)).size,all.length)
 writeFileSync(file(checks+'browser-results.json'),JSON.stringify(results,null,2)+'\n')
}finally{await browser.close()}
