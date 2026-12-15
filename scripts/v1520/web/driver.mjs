import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {observe} from './probe.mjs'
import {animals,find,cards,expectLabels,groupOf,pathFor} from './catalog.mjs'
import {readStage51Proof} from '../../v1510/content/index.mjs'

import {readFileSync} from 'node:fs'
const standard={width:390,height:844}
export async function launch(out,report) {
  const prefix=readFileSync(join(out,'wechat-review/game.js'),'utf8').includes('pocket.animals.53.r1:')?'pocket.animals.53.r1:':'pocket.animals.52.r1:'
  const browser=await chromium.launch({headless:true,
    executablePath:process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'})
  const context=await browser.newContext({offline:true})
  const url=pathToFileURL(join(out,'web/index.html')).href
  let page, virtual
  report.browser=browser.version()
  report.screens=[]
  report.errors=[]
  report.pages=[]
  const frame=()=>page.evaluate(()=>probe.frame())
  const wait=async fn=>page.waitForFunction(fn,undefined,{timeout:5000})
  const waitFor=async t=>page.waitForFunction(t=>!!probe.at(t),t,{timeout:5000})
  const save=async (legacy=false)=>page.evaluate(isOld=>probe.save(isOld),legacy)
  async function click(t) {
    const pos=await page.evaluate(t=>probe.at(t), t)
    assert.ok(pos,'Missing '+t)
    await page.mouse.click(pos.x,pos.y)
  }
  async function swipe(dy) {
    const {width,height}=page.viewportSize()
    const x=width/2, y=height*(dy>0?.8:.42)
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x,y-dy,{steps:5})
    await page.mouse.up()
  }
  async function snap(name) {
    assert(await page.isHidden('#error'),await page.textContent('#error'))
    await page.screenshot({path:join(out,'screens',name+'.png')})
    report.screens.push(name+'.png')
  }
  async function retire(){
    if(!page) return
    const data=await page.evaluate(prefix=>({
      errors:probe.errors,reads:probe.reads,packs:probe.packs,frames:probe.frames,
      isolated:Object.keys(localStorage).every(key=>key.startsWith(prefix)),modal:document.querySelector('#error').textContent
    }),prefix)
    assert(data.isolated)
    assert(!data.modal,data.modal)
    report.pages.push({...data,viewport:page.viewportSize(),clock:virtual?'stepped':'real'})
    report.errors.push(...data.errors)
    await page.close()
  }
  async function open({viewport=standard,insets,clock=false,dpr=1}={}) {
    await retire()
    virtual=clock
    page=await context.newPage()
    await page.setViewportSize(viewport)
    if (dpr!==1) {
      const session=await context.newCDPSession(page)
      await session.send('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:dpr,mobile:false})
    }
    page.on('pageerror',err=>report.errors.push(String(err)))
    page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url())) report.errors.push(r.url().slice(0,150))})
    page.on('requestfailed',r=>{
      if(!r.failure()?.errorText.includes('ABORTED')) report.errors.push(r.url().slice(0,150)+' '+r.failure()?.errorText)
    })
    await page.addInitScript(observe,{prefix, insets, clock})
    await page.goto(url)
    await waitFor('新玩家')
    return page
  }
  async function settleGallery(n) {
    const shown=cards(await frame())
    assert(shown.length,'No gallery cards')
    const paths=shown.map(l=>pathFor(animals.find(a=>a.name===l.t),n))
    await page.waitForFunction(paths=>paths.every(path=>probe.pictures.some(img=>img.path===path)),paths,{timeout:4600})
    return frame()
  }
  async function home(n) {
    await waitFor('已捕捉 '+n+' / 210')
    await wait(()=>probe.pictures.length>=8 && !!probe.actor)
  }
  async function direct(a) {
    await click(groupOf(a).tab)
    await click(a.name)
    await waitFor('第 '+a.displayOrder+' 关 · '+a.name)
    const {economy}=await save()
    assert.equal(economy.sessions[economy.activeSessionId]?.levelId,a.levelId)
  }
  async function play(a,phase) {
    // Start from the review entry, never from a mutated player or board.
    await open({clock:true})
    await page.evaluate(({replay})=>{
      probe.press('继续试玩')
      if(replay){probe.press('关卡选择');probe.press('家养');probe.press('1')}
      else probe.press('继续上次挑战')
      probe.tick(2600);probe.tick(1300);probe.tick()
    },{replay:phase==='replay'})
    await waitFor('第 '+a.displayOrder+' 关 · '+a.name)
    await page.waitForTimeout(140)
    const result=await page.evaluate(({levelId,animalId,path})=>{
      const before=probe.save(), id=before.economy.activeSessionId
      if(before.economy.sessions[id]?.levelId!==levelId) throw Error('wrong challenge '+id)
      for(const [i,c] of path.entries()) {
        probe.tap(56+92.5*c,602)
        probe.tick(2200);probe.tick(800);probe.tick(800)
        const s=probe.save(), session=s.economy.sessions[id]
        if(session && session.revision!==i+1) throw Error('Move '+i+' rejected on '+levelId)
      }
      const after=probe.save()
      return {levelId,animalId,steps:path.length,status:after.settlements[id]?.status,
        energy:after.settlements[id]?.energyCharged,first:before.player.unlocked[animalId]===undefined,
        preserved:before.player.unlocked[animalId]?.firstAt===after.player.unlocked[animalId]?.firstAt,
        linkedLevel:after.player.unlocked[animalId]?.levelId,collected:Object.keys(after.player.unlocked).length,
        completed:Object.keys(after.player.completed).length}
    },{...a,path:readStage51Proof(a).path})
    for(let i=0;i<8;i++) {await page.waitForTimeout(42);await page.evaluate(()=>probe.tick())}
    const f=await frame(), text=f.labels.map(l=>l.t).join('')
    assert.equal(result.status,'won')
    assert.equal(result.energy,0)
    assert.equal(result.linkedLevel,a.levelId)
    assert.equal(result.collected,a.displayOrder)
    assert.equal(result.completed,a.displayOrder)
    assert.equal(result.first,phase!=='replay')
    if(!result.first) assert(result.preserved)
    expectLabels(f,'返回首页',phase==='210'?'重新挑战':'下一关')
    assert(text.includes(result.first?'已加入动物图鉴':'已收集，收藏进度不变'),text)
    expectLabels(f,'已捕捉 '+a.displayOrder+' / 210')
    assert(f.pictures.some(img=>img.path===a.art.collection.path),a.id+' missing HD on result')
    if(phase==='210') assert(text.includes('全部关卡完成')&&text.includes('全部收集完成')&&!find(f,'下一关'),text)
    await snap('settle-'+phase)
    await page.evaluate(()=>{probe.press('返回首页');probe.tick(2600);probe.tick(1300);probe.tick()})
    await waitFor('已捕捉 '+a.displayOrder+' / 210')
    assert(!(await save()).economy.activeSessionId)
    report.settlements.push({...result,phase,text})
    console.log('PASS settlement',phase)
  }
  const close=async()=>{try{await retire()}finally{await browser.close()}}
  return {get page(){return page}, open,click,swipe,snap,frame,save,waitFor,wait,settleGallery,home,direct,play,close}
}
