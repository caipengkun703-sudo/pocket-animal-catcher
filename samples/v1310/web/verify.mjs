// Local Chrome with the file: entry and a controlled presentation clock, no connections.
import {readRows,readProof} from '../wx/build.mjs'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {chromium} from 'playwright-core'
const smoke=process.argv.includes('--smoke'),rows=await readRows(smoke),all=rows.flatMap(s=>[s.original,s.proposal].filter(Boolean))
const dir=new URL('./',import.meta.url)
const file=name=>fileURLToPath(new URL(name,dir))
const url=new URL('play.html',dir)
const checks='checks/'
mkdirSync(file(checks),{recursive:true})
const page=readFileSync(file('play.html'),'utf8')
const pack=JSON.parse(page.match(/id="pack">([\s\S]*?)<\/script>/)[1])
assert.equal(pack.samples.length,all.length)
for(const [i,s] of all.entries()){
  assert.deepEqual(pack.samples[i],s)
}
const browser=await chromium.launch({channel:'chrome',headless:true})
const results={menuSha256:createHash('sha256').update(readFileSync(file('index.html'))).digest('hex'),host:'Chrome '+browser.version()+', offline file URL, controlled animation clock. No device tests.',
  sha256:createHash('sha256').update(page).digest('hex'),screens:[],replays:[]}
const sizes=[[320,568],[360,640],[390,844],[430,932],[768,1024],[1366,820]]
const key='pocket-animal.stage31.manual.v1.'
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
  p.setDefaultTimeout(3500)
  const shot=async name=>{
    if([320,390,1366].includes(width))await p.screenshot({path:file(checks+name+'-'+width+'.png'),fullPage:true})
  }
  const home=new URL('index.html',dir)
  await p.goto(home.href)
  assert.deepEqual(errors,[])
  await shot('compare')
  assert.equal(await p.locator('.tile').count(),rows.length)
  const display=async row=>{
    await p.evaluate(id=>push('[data-id='+id+']'),row.id)
    assert.equal(await p.locator('#animal').textContent(),'第 '+row.order+' 关 · '+row.name)
    assert.equal(await p.locator('#actions a').count(),row.proposal?2:1)
    const fits=await p.evaluate(()=>{
      const rect=document.querySelector('#table table').getBoundingClientRect()
      return document.body.scrollWidth<=innerWidth+1&&rect.right<=innerWidth
    })
    assert(fits,'viewport '+width+' / '+row.name)
    const table=await p.locator('#table').textContent()
    for(const a of [row.original,row.proposal].filter(Boolean)){
      assert(table.includes(a.V2.toFixed(1)))
      for(const ratio of a.policy)assert(table.includes((100*ratio).toFixed(2)+'%'))
    }
  }
  for(const row of rows)await display(row)
  if(width===390)await shot('watch')
  await display(rows[0])
  await p.evaluate(()=>{push('#art');push('#close');push('#verdict button:nth-child(2)');push('#tags button:nth-child(1)');push('#save')})
  const original=rows[0].original
  const next=async selector=>{await Promise.all([p.waitForEvent('load'),p.evaluate(s=>push(s),selector)])}
  await next('[data-v=original]')
  assert.deepEqual(errors,[])
  assert.equal(await p.locator('#title').textContent(),original.name)
  assert.equal(await p.locator('#verdict button:nth-child(2)').getAttribute('aria-pressed'),'true')
  await p.mouse.move(0,0)
  await shot('play')
  if(rows[0].proposal){
    await next('#switch')
    assert.equal(new URL(p.url()).searchParams.get('v'),'proposal')
    assert.equal(await p.locator('#verdict button:nth-child(1)').getAttribute('aria-pressed'),'true')
    await p.evaluate(()=>{
      const memo=document.querySelector('#memo')
      memo.value='离线输入测试 · #1 & #2'
      memo.dispatchEvent(new Event('input'));push('#verdict button:nth-child(3)');push('#save')
    })
    await next('#chart')
    assert.equal(await p.locator('#memo').inputValue(),'离线输入测试 · #1 & #2')
    const exportCheck=p.waitForEvent('download')
    await p.evaluate(()=>push('#export'))
    const file=await exportCheck
    const exported=JSON.parse(readFileSync(await file.path(),'utf8'))
    assert.equal(exported.notes.length,2)
    assert.deepEqual(exported.notes.map(n=>n.variant),['original','proposal'])
    assert.deepEqual(exported.notes.map(n=>n.verdict),[1,2])
  }
  results.screens.push({width,height,cards:rows.length,notes:'isolated',exported:!!rows[0].proposal})
  for(const [k,s] of all.entries()){
    if(k%sizes.length!==i)continue
    await p.goto(url.href+'?id='+s.id+'&v='+s.variant)
    await p.evaluate(()=>{push('#sound');push('#restart');push('[data-tab=record]');advance(1)})
    assert.equal(await p.locator('#title').textContent(),s.name)
    assert.equal(await p.locator('#tier').textContent(),s.badge.label+'   ·   V2 '+s.V2)
    const {path,fingerprint}=readProof(s)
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
    results.replays.push({id:s.id,variant:s.variant,fingerprint,width,...outcome})
    await p.evaluate(()=>push('#again'));assert.equal(await p.locator('#field').getAttribute('data-step'),'0')
  }
  assert.deepEqual(errors,[])
  console.log(width,'passed',results.replays.length)
  await p.close()
 }
 assert.equal(new Set(results.replays.map(e=>e.fingerprint)).size,all.length)
 writeFileSync(file(checks+'browser-results.json'),JSON.stringify(results,null,2)+'\n')
}finally{await browser.close()}
