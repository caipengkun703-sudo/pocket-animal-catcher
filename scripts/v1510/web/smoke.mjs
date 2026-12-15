import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=resolve(process.argv[2]||'D:/AnimalCatcher/v120-stage5.1-review'),screens=join(out,'screens')
mkdirSync(screens,{recursive:true})
const url=pathToFileURL(join(out,'web/index.html')).href
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const errors=[],steps=[]
const p=await b.newPage({viewport:{width:390,height:844},offline:true})
p.on('pageerror',e=>errors.push(String(e)))
p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url())})
p.on('requestfailed',r=>{if(!r.url().startsWith('file:')||!r.failure()?.errorText?.includes('ABORTED'))errors.push(r.url().slice(0,140))})
await p.addInitScript(()=>{
  window.labels=[]
  const base=CanvasRenderingContext2D.prototype
  const text=base.fillText,fill=base.fillRect
  base.fillRect=function(x,y,w,h){
    if(this.canvas.id==='surface'&&x===0&&y===0&&w>=this.canvas.clientWidth-1&&h>=this.canvas.clientHeight-1)window.labels=[]
    return fill.apply(this,arguments)
  }
  base.fillText=function(t,x,y){
    if(this.canvas.id==='surface'){
      const m=this.getTransform(),r=this.canvas.getBoundingClientRect()
      window.labels.push({t:String(t),x:r.left+(m.a*x+m.c*y+m.e)*r.width/this.canvas.width,y:r.top+(m.b*x+m.d*y+m.f)*r.height/this.canvas.height})
    }
    return text.apply(this,arguments)
  }
})
async function label(t){
  await p.waitForFunction(t=>window.labels?.some(v=>v.t===t),t,{timeout:4500})
  return p.evaluate(t=>window.labels.findLast(v=>v.t===t),t)
}
async function click(t){
  const at=await label(t)
  steps.push(t)
  await p.mouse.click(at.x,at.y)
  await p.waitForTimeout(155)
}
async function snap(name){
  await p.waitForTimeout(/home|import/.test(name)?1600:250)
  await p.screenshot({path:join(screens,name+'.png')})
  assert.ok(await p.isHidden('#error'),await p.textContent('#error'))
}
try{
  await p.goto(url)
  await snap('01-entry')
  await click('新玩家');await snap('02-home');await click('开始捕捉')
  await p.waitForTimeout(620);await label('跳过试玩');await snap('03-practice')
  await click('跳过试玩');await label('第 1 关 · 小鸡')
  await p.reload();await click('旧档 125')
  await label('已捕捉 125 / 210');await snap('04-import')
  await click('关卡选择');await label('126');await snap('05-levels')
  await click('126');await p.waitForTimeout(600);await label('第 126 关 · 三角龙')
  await snap('06-126')
  await p.reload();await click('继续试玩');await click('继续上次挑战')
  await p.waitForTimeout(650);await label('第 126 关 · 三角龙')
  for(const [g,n,a] of [['家养',176,'牦牛'],['史前',175-25,'恐鸟'],['昆虫',210,'水黾']]){
    await p.reload();await click(g);await click(a)
    await label('第 '+n+' 关 · '+a);await snap('play-'+n)
  }
  await p.setViewportSize({width:1190,height:850})
  await p.reload();await click('昆虫');await snap('07-desktop')
  const keys=await p.evaluate(()=>Object.keys(localStorage))
  assert.ok(keys.length>0&&keys.every(k=>k.startsWith('pocket.animals.51.local:')))
  assert.deepEqual(errors,[])
  writeFileSync(join(out,'reports/browser.json'),JSON.stringify({version:b.version(),network:'offline',steps,keys:keys.length,errors,passed:true},null,2))
  console.log('PASS',b.version(),steps)
}catch(error){
  console.log('failure at',steps,errors,await p.textContent('#error'),await p.evaluate(()=>labels?.map(x=>x.t).slice(-40)))
  throw error
}finally{await b.close()}
