import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {readFrozenIndex,readStage51Proof} from '../content/index.mjs'
const out=resolve(process.argv[2]||'D:/AnimalCatcher/v120-stage5.1-review'),screens=join(out,'screens')
const runtime=join(out,'wechat-local/game.js'), digest=createHash('sha256').update(readFileSync(runtime)).digest('hex')
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const p=await b.newPage({viewport:{width:390,height:844},offline:true})
const errors=[],levels=readFrozenIndex().levels,results=[]
p.on('pageerror',e=>errors.push(String(e)))
p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url())})
await p.addInitScript(()=>{
  const ctx=CanvasRenderingContext2D.prototype
  const text=ctx.fillText,fill=ctx.fillRect
  window.labels=[]
  ctx.fillText=function(t,x,y){
    if(this.canvas.id==='surface') {
      const m=this.getTransform()
      labels.push({t:String(t),x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f})
    }
    return text.apply(this,arguments)
  }
  ctx.fillRect=function(x,y,w,h){
    if(this.canvas.id==='surface'&&x===0&&y===0&&w>=390&&h>=844)window.labels=[]
    return fill.apply(this,arguments)
  }
  // Advance presentation frames in the browser test only; use normal input handlers and public canvas.
  let now=Date.now(),serial=0
  const jobs=new Map()
  Date.now=()=>now
  window.requestAnimationFrame=fn=>{jobs.set(++serial,fn);return serial}
  window.cancelAnimationFrame=id=>jobs.delete(id)
  window.advance=(n=900)=>{
    now+=n
    const batch=[...jobs.values()]
    jobs.clear()
    for(const fn of batch)fn(now)
  }
  window.tap=(x,y)=>{
    for(const name of ['pointerdown','pointerup'])document.getElementById('surface').dispatchEvent(new PointerEvent(name,{pointerId:1,clientX:x,clientY:y,bubbles:true}))
  }
  // Browser synthetic pointer events cannot acquire system-level pointer capture.
  HTMLCanvasElement.prototype.setPointerCapture=function(){}
  window.press=label=>{
    const button=labels.findLast(x=>x.t===label)
    if(!button)throw Error(label+' unavailable '+labels.map(l=>l.t).slice(-18))
    tap(button.x,button.y)
  }
  window.currentSave=()=>{
    const base='pocket.animals.51.local:', prefix=base+localStorage.getItem(base+'last')+':'
    const k=prefix+'v120:animal-catcher.wechat.player.v2'
    const v=JSON.parse(localStorage.getItem(k))
    return v.type==='wx-chunks'?JSON.parse(Array.from({length:v.count},(_,i)=>localStorage.getItem(k+'.'+v.bank+'.'+i)).join('')):v
  }
})
const group={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园',prehistoric:'史前',insect:'昆虫'}
const shot=n=>p.screenshot({path:join(screens,n+'.png')})
try{
  mkdirSync(screens,{recursive:true})
  for(const n of [125,175,209,210]){
    const a=levels[n-1],next=levels[n]
    if(n!==210){
      await p.goto(pathToFileURL(join(out,'web/index.html')).href+'?run='+n)
      await p.evaluate(([tab,name])=>{press(tab);press(name)},[group[a.category],a.name])
    }
    await p.waitForTimeout(260)
    await p.evaluate(()=>{advance();advance()})
    const record=await p.evaluate(({a,path})=>{
      const startLabel='第 '+a.displayOrder+' 关 · '+a.name
      if(!labels.some(x=>x.t===startLabel))throw Error('not on '+startLabel+': '+labels.map(l=>l.t))
      const s=currentSave(),session=s.economy.activeSessionId
      if(s.economy.sessions[session].levelId!==a.levelId)throw Error('wrong active level')
      for(const [i,c] of path.entries()){
        tap(56+c*92.5,602)
        advance(2200);advance(800);advance(800)
        const frame=currentSave()
        const game=frame.economy.sessions[session]
        if(game&&game.revision!==i+1)throw Error(a.id+' move '+i+' col '+c+' revision '+game.revision+' '+labels.map(l=>l.t).slice(-15))
      }
      const save=currentSave()
      return {order:a.displayOrder,name:a.name,levelId:a.levelId,animalId:a.animalId,steps:path.length,
        result:save.settlements[session]?.status,unlocked:save.player.unlocked[a.animalId]?.levelId,
        completed:Object.keys(save.player.completed).length,collected:Object.keys(save.player.unlocked).length,
        next:labels.some(l=>l.t==='下一关'),final:labels.some(l=>l.t.includes('全部关卡完成')),
        energyCharged:save.settlements[session]?.energyCharged}
    },{a,path:readStage51Proof(a).path})
    await p.waitForTimeout(220)
    await p.evaluate(()=>{advance();advance()})
    await shot('settle-'+n)
    assert.equal(record.result,'won')
    assert.equal(record.unlocked,a.levelId)
    assert.equal(record.completed,n)
    assert.equal(record.collected,n)
    assert.equal(record.energyCharged,0)
    assert.equal(record.next,n<210)
    assert.equal(record.final,n===210)
    if(n<210){
      const target=await p.evaluate(()=>{
        press('下一关');advance();advance()
        const {economy:e}=currentSave()
        return e.sessions[e.activeSessionId]?.levelId
      })
      assert.equal(target,next.levelId)
      record.nextId=target
      await shot('next-'+(n+1))
    }else{
      const home=await p.evaluate(()=>{
        press('返回首页');advance();advance();advance()
        return currentSave().economy.activeSessionId
      })
      assert.ok(!home)
      for(let i=0;i<20;i++){await p.waitForTimeout(55);await p.evaluate(()=>advance(90))}
      await shot('all-done')
      assert.ok(await p.evaluate(()=>labels.some(l=>l.t==='已捕捉 210 / 210')))
    }
    results.push(record)
    console.log(n,'PASS',record.steps)
  }
  assert.deepEqual(errors,[])
  writeFileSync(join(out,'reports/boundaries.json'),JSON.stringify({version:b.version(),digest,network:'offline',virtualPresentationClock:true,results,errors},null,2))
}finally{await b.close()}
