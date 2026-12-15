// Simulate a missing local gallery package at the offline platform boundary.
// Do not intercept the game loop, storage, or successful image reads.
import {launch} from '../v1520/web/driver.mjs'
import {animals,groups,checkGrid,find} from '../v1520/web/catalog.mjs'
import {readStage51Proof} from '../v1510/content/index.mjs'
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=process.argv[2]
mkdirSync(join(root,'screens'),{recursive:true})
const report={started:new Date().toISOString(),passed:false,
  gameSha256:createHash('sha256').update(readFileSync(join(root,'wechat-review/game.js'))).digest('hex')}
const d=await launch(root,report)
const animal=animals[125],g=groups.find(g=>g.id==='prehistoric')
try{
  const p=await d.open()
  await p.evaluate(()=>{
    const load=wx.loadSubpackage
    probe.attempts=[]
    wx.loadSubpackage=opt=>{
      if(opt.name!=='gallery06')return load(opt)
      const started=performance.now()
      probe.attempts.push(Math.round(started))
      if(probe.attempts.length===4)return load(opt)
      setTimeout(()=>opt.fail({errMsg:'isolated package unavailable'}),700)
      return {onProgressUpdate:f=>setTimeout(()=>f({progress:31}),100)}
    }
  })
  await d.click('旧档 125')
  await d.home(125)
  await d.click('我的动物');await d.settleGallery(125)
  await d.click(g.tab)
  await d.waitFor('30%')
  await d.snap('weak-progress')
  await d.waitFor('正在重试')
  await d.snap('weak-auto')
  await p.waitForFunction(()=>!!probe.at('轻触重试'),undefined,{timeout:15000})
  await d.snap('weak-manual')
  report.failedAttempts=await p.evaluate(()=>probe.attempts.slice())
  assert.equal(report.failedAttempts.length,3)
  assert(!((await d.frame()).pictures.some(v=>v.path.startsWith('gallery06/'))))
  await p.mouse.click(195,138)
  const ok=await d.settleGallery(125)
  report.restoredCards=checkGrid(ok,g,125,true).length
  await d.snap('weak-recovered')
  await d.click('家养');await d.settleGallery(125)
  await d.click(g.tab);checkGrid(await d.settleGallery(125),g,125,true)
  report.attemptsAfterReturn=await p.evaluate(()=>probe.attempts.slice())
  assert.equal(report.attemptsAfterReturn.length,4)
  const q=await d.open()
  await q.evaluate(()=>{
    const load=wx.loadSubpackage
    probe.attempts=0
    wx.loadSubpackage=opt=>{
      if(opt.name!=='gallery06')return load(opt)
      probe.attempts++
      queueMicrotask(()=>opt.fail({errMsg:'missing'}))
      return {}
    }
  })
  await d.click('继续试玩');await d.home(125)
  await d.click('我的动物');await d.settleGallery(125);await d.click(g.tab);await d.waitFor('正在重试')
  await d.click('返回');await d.home(125)
  await d.click('开始捕捉')
  await d.waitFor('第 126 关 · 三角龙')
  await q.waitForTimeout(1100)
  const first=readStage51Proof(animal).path[0]
  await q.mouse.click(56+92.5*first,602)
  await q.waitForTimeout(1150)
  const {economy}=await d.save()
  const session=economy.sessions[economy.activeSessionId]
  assert.equal(session.revision,1)
  assert.equal(session.levelId,animal.levelId)
  report.offline={attempts:await q.evaluate(()=>probe.attempts),firstMove:first,revision:session.revision,level:animal.levelId}
  assert(report.offline.attempts>0)
  await d.snap('weak-play')
}catch(e){report.errors.push(String(e.stack))}
finally{
  await d.close()
  report.ended=new Date().toISOString();report.passed=!report.errors.length
  writeFileSync(join(root,'reports/weak.json'),JSON.stringify(report,null,2)+'\n')
  console.log(report)
  assert(report.passed)
}
