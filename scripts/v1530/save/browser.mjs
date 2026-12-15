// Isolated local migration exercise. Never open a user browser profile or a remote URL.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {readFrozenIndex} from '../../v1510/content/index.mjs'
const sha=data=>createHash('sha256').update(data).digest('hex')
const root=resolve(process.argv[2]),prefix='pocket.animals.53.r1:',out=join(root,'reports')
const file=pathToFileURL(join(root,'web/index.html')).href
const code=readFileSync(join(root,'wechat-review/game.js'))
assert(code.includes(prefix)&&!/adunit-[a-z0-9]/i.test(code.toString()))
const host=readFileSync(join(root,'web/host.js'),'utf8')
assert(host.includes(prefix)&&!/(createRewardedVideoAd|setUserCloudStorage|request\s*\()/.test(host))
const oldBytes=gunzipSync(readFileSync(new URL('legacy-saves.json.gz',import.meta.url)))
assert.equal(sha(oldBytes),'482191da93c0209cafe4257c1f3229f2b371591b6d1c64bd093ee3d30e038bde')
const {checkpoints}=JSON.parse(oldBytes)
const {levels}=readFrozenIndex()
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const report={time:new Date().toISOString(),environment:'Chrome offline; simulated wxStorage',browser:browser.version(),gameSha256:sha(code),prefix,cases:[],errors:[]}
const output=()=>writeFileSync(join(out,'save-web.json'),JSON.stringify(report,null,2)+'\n')
mkdirSync(join(out,'save-images'),{recursive:true})
// Observe drawn labels and actual setting switch fills. Wall time is anchored to the
// date of the old fixture, so its ten-minute energy counter can be tested on any day.
function observe({prefix,time}) {
  const start=performance.now()
  Date.now=()=>time+Math.floor(performance.now()-start)
  const ctx=CanvasRenderingContext2D.prototype, {fillText,fillRect,fill}=ctx
  const monitor=window.saveProbe={texts:[],toggles:[],at(t){return this.texts.findLast(i=>i.t===t)}}
  ctx.fillRect=function(x,y,w,h){
    if(this.canvas.id==='surface'&&!x&&!y&&w>=this.canvas.clientWidth-1&&h>=this.canvas.clientHeight-1){
      monitor.texts.length=0;monitor.toggles.length=0
    }
    return fillRect.apply(this,arguments)
  }
  ctx.fillText=function(t,x,y){
    if(this.canvas.id==='surface'){
      const r=this.canvas.getBoundingClientRect(),m=this.getTransform()
      monitor.texts.push({t:String(t),x:r.left+(m.a*x+m.c*y+m.e)*r.width/this.canvas.width,
        y:r.top+(m.b*x+m.d*y+m.f)*r.height/this.canvas.height})
    }
    return fillText.apply(this,arguments)
  }
  ctx.fill=function(){
    if(this.canvas.id==='surface'&&['#72bb4e','#a4adb3'].includes(this.fillStyle))monitor.toggles.push(this.fillStyle)
    return fill.apply(this,arguments)
  }
  monitor.save=(old=false)=>{
    const k=prefix+'a:'+(old?'':'v120:')+'animal-catcher.wechat.player.v2',r=JSON.parse(localStorage.getItem(k))
    return r?.type==='wx-chunks'?JSON.parse(Array.from({length:r.count},(_,i)=>localStorage.getItem(k+'.'+r.bank+'.'+i)).join('')):r
  }
}
async function run(name,total,order,scenario='normal'){
  const {time,storage,sha256}=checkpoints[name]
  assert.equal(sha(JSON.stringify(storage)),sha256)
  const context=await browser.newContext({offline:true,viewport:{width:390,height:844}})
  const page=await context.newPage()
  const row={name,total,order,scenario,source:sha256}
  report.cases.push(row)
  page.on('pageerror',e=>report.errors.push(String(e)))
  page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))report.errors.push(r.url().split('?')[0])})
  const wait=t=>page.waitForFunction(t=>!!saveProbe.at(t),t,{timeout:5000})
  async function click(t){
    await wait(t)
    const p=await page.evaluate(t=>saveProbe.at(t),t)
    await page.mouse.click(p.x,p.y)
  }
  const shot=label=>page.screenshot({path:join(out,'save-images',name+'-'+label+'.png')})
  const keysUnchanged=async()=>{
    const rows=await page.evaluate(({storage,prefix})=>{
      if(!Object.keys(localStorage).every(k=>k.startsWith(prefix)))throw Error('storage scope')
      return storage.map(([k])=>[k,localStorage.getItem(prefix+'a:'+k)])
    },{storage,prefix})
    assert.equal(sha(JSON.stringify(rows)),sha256)
  }
  try{
    await page.addInitScript(observe,{prefix,time:time+182000})
    await page.goto(file)
    await wait('继续试玩')
    await page.evaluate(({storage,prefix})=>{
      if(localStorage.length)throw Error('Expected empty test profile')
      localStorage.setItem(prefix+'last','a')
      localStorage.setItem(prefix+'a:keys',JSON.stringify(storage.map(([k])=>k)))
      for(const [k,v] of storage)localStorage.setItem(prefix+'a:'+k,v)
    },{storage,prefix})
    const old=await page.evaluate(()=>saveProbe.save(true))
    for(let boot=0;boot<2;boot++){
      if(boot)await page.reload()
      await click('继续试玩')
      await wait('已捕捉 '+total+' / 210')
      await wait('赤狐')
      const v=await page.evaluate(()=>saveProbe.save())
      assert.equal(v.source210,'v2-'+sha(JSON.stringify(old)))
      assert.deepEqual(v.player,old.player)
      assert.deepEqual(v.settlements,old.settlements)
      assert.deepEqual(v.economy.inventory,old.economy.inventory)
      assert.deepEqual(v.economy.sessions,old.economy.sessions)
      assert.deepEqual(v.economy.ledger,old.economy.ledger)
      await keysUnchanged()
    }
    row.boots=2
    await page.waitForTimeout(450)
    await shot('home')
    if(name==='spent-25'){
      await wait('4/5')
      await click('设置')
      await wait('震动反馈')
      const colors=await page.evaluate(()=>saveProbe.toggles)
      assert.deepEqual(colors.slice(-3),['#a4adb3','#72bb4e','#a4adb3'])
      row.settings={energy:4,music:false,sound:true,haptic:false}
      await shot('settings')
      await click('完成')
    }
    const target=levels[order-1]
    await click(old.economy.activeSessionId?'继续上次挑战':'开始捕捉')
    const title='第 '+order+' 关 · '+target.name
    await wait(title)
    await page.waitForTimeout(770)
    const session=await page.evaluate(()=>{const e=saveProbe.save().economy;return e.sessions[e.activeSessionId]})
    assert.equal(session.levelId,target.levelId)
    assert.equal(session.animalId,target.animalId)
    if(old.economy.activeSessionId)assert.deepEqual(session,old.economy.sessions[old.economy.activeSessionId])
    row.levelId=session.levelId
    row.revision=session.revision
    row.title=title
    await keysUnchanged()
    await shot('play')
    row.originalUnchanged=true
    if(scenario==='fork'){
      const capture=()=>page.evaluate(prefix=>Object.keys(localStorage).filter(k=>k.startsWith(prefix+'a:v120:')).sort().map(k=>[k,localStorage.getItem(k)]),prefix)
      const published=await capture()
      assert(published.length>0)
      await page.reload()
      await wait('继续试玩')
      await page.evaluate(({prefix,replacement})=>{
        for(const [k,v] of replacement)localStorage.setItem(prefix+'a:'+k,v)
      },{prefix,replacement:checkpoints['rollback-won-26'].storage})
      await click('继续试玩')
      await page.waitForSelector('#error:not([hidden])',{timeout:4000})
      row.protection=await page.textContent('#error')
      assert.match(row.protection,/进度已保护.*保留存档/)
      assert.deepEqual(await capture(),published)
      await shot('fork')
    }else assert(await page.isHidden('#error'))
    row.passed=true
    console.log('PASS',name,total,'→',order,session.revision,scenario)
  }catch(e){
    console.error(name,String(e),await page.evaluate(()=>saveProbe.texts.map(x=>x.t).slice(-24)))
    throw e
  }finally{await context.close();output()}
}
try{
  for(const total of [1,25,50,100,125])await run('won-'+total,total,total+1)
  await run('spent-25',25,26,'fork')
  await run('active-101',100,101)
  await run('replay-125',125,125)
  assert.deepEqual(report.errors,[])
  assert.equal(sha(readFileSync(join(root,'wechat-review/game.js'))),report.gameSha256)
  report.passed=true
  console.log('PASS',report.browser,report.gameSha256,report.cases.length)
}finally{await browser.close();output()}
