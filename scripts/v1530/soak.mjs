// Real-time desktop soak. No synthetic clock, no writes to game state, network disabled.
import {launch} from '../v1520/web/driver.mjs'
import {animals,groups,checkGrid} from '../v1520/web/catalog.mjs'
import {detail} from '../v1520/web/gallery.mjs'
import {readStage51Proof} from '../v1510/content/index.mjs'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import assert from 'node:assert/strict'
const [dir,result]=process.argv.slice(2)
const out=resolve(dir), save=()=>writeFileSync(result, JSON.stringify(report,null,2)+'\n')
const report={sha256:createHash('sha256').update(readFileSync(join(out,'wechat-review/game.js'))).digest('hex'),
  viewport:[390,844],started:new Date().toISOString(),clock:'real',wins:[],samples:[],details:0,retries:0,cycles:0,passed:false}
const d=await launch(out,report)
let timer,cdp,p,measuring=false, start=performance.now()
const elapsed=()=>Math.round(performance.now()-start)
async function measure(){
  if(measuring)return
  measuring=true
  try{
    const heap=await cdp.send('Runtime.getHeapUsage')
    const value=await p.evaluate(()=>{
      probe.images=probe.images.filter(r=>r.deref())
      return {liveImages:probe.images.length,reads:probe.reads,frames:probe.frames,packs:probe.packs.length,
        lastTitle:probe.labels.slice(0,5).map(l=>l.t).join(' '),errors:probe.errors.length}
    })
    report.samples.push({ms:elapsed(),...heap,...value}); save()
  } finally {measuring=false}
}
try{
  p=await d.open()
  p.on('crash',()=>{report.errors.push('page crash');save()})
  cdp=await p.context().newCDPSession(p)
  await d.direct(animals[125])
  start=performance.now()
  await measure()
  timer=setInterval(()=>measure().catch(e=>report.errors.push(String(e))),10000)
  for(const a of animals.slice(125,155)){
    const n=a.displayOrder
    if(n!==126) {await d.click('下一关');await d.waitFor('第 '+n+' 关 · '+a.name)}
    await p.waitForTimeout(900)
    const initial=await d.save(), id=initial.economy.activeSessionId
    assert.equal(initial.economy.sessions[id].levelId,a.levelId)
    const {path}=readStage51Proof(a)
    const began=elapsed()
    for(const [i,c] of path.entries()){
      for(let tries=0;;tries++){
        assert(tries<50,'No progress '+n+' move '+i)
        await p.mouse.click(56+92.5*c,602)
        const change=await p.evaluate(({id})=>{const s=probe.save()
          return [s.economy.sessions[id]?.revision,s.settlements[id]?.status]}, {id})
        if(change[1]==='won'){assert.equal(i+1,path.length);break}
        if(change[0]===i+1)break
        assert.equal(change[0],i,'Unexpected revision '+n+' '+i+' '+JSON.stringify(change))
        report.retries++
        await p.waitForTimeout(170)
      }
      await p.waitForTimeout(515)
    }
    await d.waitFor('下一关')
    await p.waitForFunction(path=>probe.pictures.some(i=>i.path===path),a.art.collection.path,{timeout:8000})
    const final=await d.save()
    assert.equal(final.settlements[id].status,'won')
    assert.equal(Object.keys(final.player.unlocked).length,n)
    assert.equal(final.player.unlocked[a.animalId].levelId,a.levelId)
    report.wins.push({n,name:a.name,steps:path.length,ms:elapsed()-began,elapsed:elapsed()})
    console.log(new Date().toISOString(),n,path.length,elapsed(),report.retries)
    await measure()
  }
  await d.click('返回首页')
  await d.home(155)
  await p.waitForTimeout(1000)
  await d.click('我的动物')
  do{
    for(const g of groups){
      await d.click(g.tab)
      let f=await d.settleGallery(155)
      const names=new Set()
      for(let j=0;j<5;j++){
        const rows=checkGrid(f,g,155,true)
        rows.forEach(row=>names.add(row.t))
        const mid=rows[Math.floor(rows.length/2)]
        const a=g.rows.find(a=>a.name===mid.t)
        assert(a)
        await detail(d,f,a,155)
        report.details++
        await p.waitForTimeout(370)
        if(names.size===30)break
        await d.swipe(329);f=await d.settleGallery(155)
      }
      assert.equal(names.size,30)
      await p.waitForTimeout(230)
    }
    report.cycles++
    if(report.cycles%5===0)console.log('cycles',report.cycles,elapsed())
  }while(elapsed()<1800000)
  await measure()
  assert(report.wins.length===30&&elapsed()>=1800000)
}catch(e){
  report.errors.push(String(e.stack))
  console.error(e)
  await p?.screenshot({path:result+'.error.png'}).catch(()=>{})
}finally{
  clearInterval(timer)
  report.ms=elapsed()
  report.ended=new Date().toISOString()
  try{await d.close()}catch(e){report.errors.push(String(e))}
  report.passed=report.errors.length===0 && report.wins.length===30 && report.cycles>=1 && report.ms>=1800000
  save()
  console.log(report.ended,report.passed,report.ms,report.wins.length,report.details,report.errors)
  if(!report.passed)process.exitCode=1
}
