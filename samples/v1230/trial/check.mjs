import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const root=new URL('../',import.meta.url), evidence=new URL('trial/evidence/',root)
mkdirSync(evidence,{recursive:true})
const read=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'))
const sha=()=>createHash('sha256').update(readFileSync(new URL('play.html',root))).digest('hex')
const hash=sha(), rows=read('review/verified-history.json').results
const changes=read('proposals/REPORT.json').records
const keys=changes.map(r=>r.id)
const proofs=(k,m)=>read((m==='new'?'proposals/data/':'remaster-125-v2-candidate/proofs/')+k+'.proof.json')
const cases=rows.flatMap((r,i)=>(keys.includes(r.id)?['old','new']:['old']).map(mode=>{
 const {path,fingerprint}=proofs(r.id,mode)
 const s=mode==='new'?changes.find(t=>t.id===r.id).new:r
 assert.equal(fingerprint,s.fingerprint)
 return {id:r.id,name:r.name,i,mode,switchable:keys.includes(r.id),fingerprint,path,win:s.win.map(n=>n.toFixed(2)+'%')}
}))
const session=await chromium.launch({channel:'chrome',headless:true})
const errors=[],calls=[]
const result={host:session.version(),runtime:'Windows Chrome offline headless, synthetic browser touch. No device test.',hash,errors,calls,sizes:[]}
const pic=async(p,name)=>p.screenshot({path:(await import('node:url')).fileURLToPath(new URL(name+'.png',evidence))})
async function open(width,height,params=''){
 const c=await session.newContext({viewport:{width,height},deviceScaleFactor:width<1000?2:1,hasTouch:true,offline:true})
 const p=await c.newPage()
 p.on('pageerror',e=>errors.push(String(e)))
 p.on('request',r=>{if(/^https?:/i.test(r.url()))calls.push(r.url())})
 p.on('requestfailed',r=>errors.push(r.url().slice(0,150)))
 p.setDefaultTimeout(6500)
 await p.goto(new URL('play.html'+params,root).href)
 await p.waitForSelector('#field[data-level]')
 return {c,p}
}
async function browse(){
 const {c,p}=await open(1440,900)
 result.checks=await p.evaluate(list=>{
  const $=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q))
  const click=s=>$(s).click(),input=(s,v)=>{$(s).value=v;$(s).dispatchEvent(new Event('change'))}
  const tab=t=>click('[data-tab='+t+']')
  const results=[]
  for(const item of list){
   const {i,id,mode,name,switchable,fingerprint,path,win}=item
   const verify=(v,k)=>{if(!v)throw Error(id+' / '+mode+' / '+k)}
   input('#jump',String(i))
   verify($('[data-mode=new]').disabled===!switchable,'switch availability')
   click('[data-mode='+mode+']')
   const d=$('#field').dataset
   verify(d.level===id&&d.mode===mode&&d.step==='0'&&d.free==='5'&&d.flyMs==='180'&&d.status==='play'&&$('#title').innerText===name,'board')
   tab('art')
   verify(all('#panel .swap').length===(switchable?2:0),'changed cells')
   verify(all('#panel .swatch').length===Number($('#balls').innerText),'balls')
   tab('difficulty')
   const vals=all('#panel table:first-of-type tr').slice(1).map(r=>r.children[mode==='new'?2:1].innerText)
   verify(!/undefined|NaN/.test($('#panel').innerText)&&JSON.stringify(vals)===JSON.stringify(win),'strategy data')
   tab('proof')
   verify($('#panel code').innerText===fingerprint,'fingerprint')
   verify(JSON.stringify(all('.path span').map(el=>Number(el.innerText)-1))===JSON.stringify(path),'proof')
   tab('record');verify(all('.record').length===0,'empty actions')
   tab('review');verify($('#opinion').options.length===(switchable?5:3),'review choices')
   results.push({id,mode,fingerprint,steps:path.length,remaining:+d.remaining,initMs:+d.initMs,win})
  }
  return results
 },cases)
 assert.equal(result.checks.length,133)
 result.filters=await p.evaluate(()=>{
  const t=document.querySelector('#theme'),j=document.querySelector('#jump'),out={}
  for(const v of [...t.options].map(o=>o.value).reverse()){
    t.value=v;t.dispatchEvent(new Event('change'))
    if(j.value==='')throw Error('no selection')
    out[v]=[...j.options].map(o=>Number(o.value)+1)
  }
  return out
 })
 const labels={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'}
 for(const [k,v] of Object.entries(result.filters)){
  const allowed=r=>k===''||k===labels[r.category]||k==='flag'&&r.group32||k==='switch'&&keys.includes(r.id)||k==='early'&&r.beginner||k==='hard'&&r.hard||k==='frozen'&&r.prior
  assert.deepEqual(v,rows.filter(allowed).map(r=>r.order))
 }
 assert.equal(result.filters.flag.length,32)
 assert.equal(result.filters.switch.length,8)
 assert.equal(Object.keys(result.filters).length,11)
 await p.selectOption('#theme','switch')
 await p.selectOption('#jump','39')
 await p.click('[data-mode=new]')
 await p.click('[data-tab=art]')
 await p.waitForTimeout(280)
 await pic(p,'desktop')
 await p.click('[data-tab=difficulty]')
 await pic(p,'compare')
 await p.click('[data-tab=review]')
 await p.selectOption('#opinion','需要复测')
 const memo='自动测试临时记录，不代表人工验收'
 await p.fill('#memo',memo)
 await p.click('#save')
 assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage)),['pocket-animal.stage2.3.queue-review.1'])
 await p.click('[data-mode=old]')
 assert.equal(await p.inputValue('#memo'),memo)
 const exportFile=p.waitForEvent('download')
 await p.click('#export')
 const exported=JSON.parse(readFileSync(await (await exportFile).path(),'utf8'))
 assert.equal(exported.length,125)
 assert.deepEqual(exported.filter(r=>r.result).map(r=>[r.id,r.mode,r.result,r.text]),[['R040','建议配置','需要复测',memo]])
 assert.equal(exported[39].fingerprint,proofs('R040','old').fingerprint+'-'+proofs('R040','new').fingerprint)
 await p.reload()
 await p.selectOption('#jump','39')
 await p.click('[data-tab=review]')
 assert.equal(await p.inputValue('#memo'),memo)
 assert.equal(await p.inputValue('#opinion'),'需要复测')
 result.notes={saved:true,restored:true,exported:exported.length,persistentNamespace:'pocket-animal.stage2.3.queue-review.1'}
 console.log('Validated 133 boards, groups, metrics, proofs and isolated review export')
 await c.close()
}
async function small(width,height){
 const {c,p}=await open(width,height,'?group=compare&level=10&v=compare')
 assert.equal(await p.getAttribute('#field','data-level'),'R010')
 assert.equal(await p.getAttribute('#field','data-mode'),'new')
 assert.equal(await p.locator('#jump option').count(),8)
 const layout=async()=>p.evaluate(()=>['#theme','#jump','#title','#restart','#mode','#field','#journal-button','#bottom'].map(k=>{
  const b=document.querySelector(k).getBoundingClientRect()
  return {k,x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}
 }))
 const check=l=>assert(l.every(z=>z.w>0&&z.x>=-1&&z.y>=-1&&z.right<=width+1&&z.bottom<=height+1),JSON.stringify(l))
 const boxes=await layout()
 check(boxes)
 await p.waitForTimeout(190)
 await pic(p,'mobile-'+width)
 const col=proofs('R010','new').path[0]
 await p.tap('[data-column="'+col+'"]')
 assert.equal(await p.getAttribute('#field','data-step'),'1')
 await p.tap('#journal-button')
 await p.tap('[data-tab=record]')
 assert.equal(await p.locator('.record').count(),1)
 await p.tap('[data-tab=proof]')
 assert.equal(await p.locator('.path .done').count(),1)
 await p.tap('#close')
 await p.tap('#restart')
 assert.equal(await p.getAttribute('#field','data-step'),'0')
 assert.equal(await p.getAttribute('#field','data-free'),'5')
 await p.selectOption('#theme','')
 await p.selectOption('#jump','124')
 assert.equal(await p.getAttribute('#field','data-mode'),'old')
 assert.ok(await p.isDisabled('[data-mode=new]'))
 check(await layout())
 assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0)
 result.sizes.push({width,height,boxes,touchStartAndRestart:true,entryAndFallback:true})
 console.log('passed',width,height)
 await c.close()
}
async function play(mode){
 const {c,p}=await open(390,844,'?level=10'+(mode==='new'?'&v=compare':''))
 assert.equal(await p.getAttribute('#field','data-mode'),mode)
 const proof=proofs('R010',mode)
 const log=await p.evaluate(expected=>new Promise((resolve,reject)=>{
   const d=document.querySelector('#field').dataset,columns=[...document.querySelectorAll('[data-column]')]
   const start=performance.now()
   let last=-1000,blocked=0
   const tick=ts=>{
    if(ts-start>120000)return reject(Error('timeout '+d.step))
    if(d.status!=='play')return resolve({...d,blocked})
    if(+d.free===0){
     blocked++
     if(columns.some(b=>!b.disabled))return reject(Error('full board allows click'))
    }
    const i=+d.step,r=expected[i]
    if(r&&ts-last>=105&&columns[r.c].dataset.legal==='true'){
     columns[r.c].click()
     if(+d.step!==i+1||+d.remaining!==r.left||d.chosen!==r.chosen)return reject(Error('proof mismatch '+i))
     last=ts
    }
    requestAnimationFrame(tick)
   }
   requestAnimationFrame(tick)
 }),proof.frames.slice(1).map((row,i)=>({c:proof.path[i],left:row.remainingPixels,chosen:row.selected.map(x=>x.id).sort((a,b)=>a-b).join(',')})))
 assert.equal(log.status,'win')
 assert.equal(Number(log.step),proof.path.length)
 assert.equal(+log.remaining,0);assert.ok(+log.peak>=2)
 await p.waitForTimeout(230)
 await pic(p,'R010-win-'+mode)
 await p.tap('#again')
 assert.equal(await p.getAttribute('#field','data-step'),'0')
 await c.close()
 console.log('R010',mode,log.step,log.status)
 return log
}
try{
 const games=Promise.all([play('old'),play('new')])
 await browse()
 for(const [w,h]of[[360,640],[375,667],[390,844],[393,852],[430,932]])await small(w,h)
 result.games=await games
 assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);assert.equal(sha(),hash)
 writeFileSync(new URL('browser.json',evidence),JSON.stringify({...result,passed:true},null,2)+'\n')
 console.log('OK',hash)
}finally{await session.close()}
