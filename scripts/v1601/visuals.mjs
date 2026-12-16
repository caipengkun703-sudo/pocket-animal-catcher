// Run from the repository root. Loads only the unmodified game.js and local packaged files.
// node scripts/v1601/visuals.mjs rc1 <RC1/wechat-release> <reports/images>
// node scripts/v1601/visuals.mjs rc2 <RC2/wechat-release> <same reports/images> [--sweep]
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { digest, openHost } from '../../wechat-minigame/tests/operations-host.mjs'
import { importTypeScript } from '../v0300/difficulty-audit-save.mjs'

const [revision, location, destination] = process.argv.slice(2)
assert(['rc1','rc2'].includes(revision) && location && destination, 'Specify rc1|rc2, WeChat directory, and evidence directory')
const directory = resolve(location), output = resolve(destination)
assert(!output.toLowerCase().startsWith(directory.toLowerCase()))
await mkdir(output,{recursive:true})
const { levels } = JSON.parse(await readFile('campaign/v120-stage51/index.json'))
const { contentJournal } = await importTypeScript('wechat-minigame/src/content-save.ts')
const selected = ['R001','R002','R003','R032','R039','R041','R101','N01','N23'].map(id=>levels.find(x=>x.id===id))
const views = [
  [390,844,47,34,83], [320,568,20,0,56], [360,640,24,0,60], [430,932,59,34,95]
]
const report = {
  revision, source:'Local packaged game.js, isolated Chrome Canvas, cached local files only. No native overlays or device evidence.',
  env:'trial (isolated host only)', errors:[], touches:[], screens:[], boards:[]
}
function setup(){
  wx.getDeviceInfo=()=>({platform:'ios'})
  wx.getAccountInfoSync=()=>({miniProgram:{envVersion:'trial'}})
  wx.getNetworkType=o=>o.success({networkType:'none'})
  const fs=wx.getFileSystemManager(), read=fs.readFile
  const files=new Map(), drawn=new Set()
  window.drawn=drawn
  fs.readFile=o=>read({...o,success:result=>{
    files.set('data:image/webp;base64,'+result.data,o.filePath)
    o.success(result)
  }})
  wx.getFileSystemManager=()=>fs
  const record=proto=>{
    const paint=proto.drawImage
    if(proto===CanvasRenderingContext2D.prototype)window.readback=paint
    proto.drawImage=function(image,...args){
      if(image instanceof HTMLImageElement) {
        const path=files.get(image.currentSrc)
        if(path)drawn.add(path)
        if(path?.endsWith('-hd.webp.bin')){
          window.lastHd=path
          window.lastDraw={image,args,matrix:this.getTransform(),w:this.canvas.width,h:this.canvas.height}
        }
      }
      return paint.call(this,image,...args)
    }
  }
  // The shared host binds the screen's drawImage before setup; observe that
  // instance too. Offscreen layers use their prototype directly.
  const create=wx.createCanvas
  wx.createCanvas=()=>{
    const canvas=create(), ctx=canvas.getContext('2d')
    if(Object.hasOwn(ctx,'drawImage'))record(ctx)
    return canvas
  }
  record(CanvasRenderingContext2D.prototype)
  if(window.OffscreenCanvasRenderingContext2D)record(OffscreenCanvasRenderingContext2D.prototype)
}
async function sampleProgress(page,items=selected){
  const memory = new Map(await page.evaluate(()=>Object.entries(localStorage)))
  const prefix='pocket.animals.launch.trial:'
  const journal=contentJournal({
    get:k=>memory.get(prefix+k),set:(k,v)=>memory.set(prefix+k,v),remove:k=>memory.delete(prefix+k)
  })
  const record=journal.read()
  assert(record,'The game must first create an empty isolated profile')
  assert(Object.keys(record.player.unlocked).every(id=>items.some(a=>a.animalId===id)))
  const firstAt=new Date().toISOString()
  for (const {animalId,levelId,levelVersion} of items){
    record.player.completed[levelId]={animalId,version:levelVersion??1,firstAt,usedTools:false}
    record.player.unlocked[animalId]={levelId,firstAt}
  }
  journal.write(record,true)
  await page.evaluate(entries=>{for(const [k,v] of entries)localStorage.setItem(k,v)},[...memory])
  await page.reload()
}
async function saveImage(file,bytes){
  await writeFile(join(output,file),bytes)
  return {file,sha256:digest(bytes)}
}
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']})
report.chrome=browser.version()
async function capture([width,height,top,bottom,capsuleBottom]){
  const size={width,height},display={top,bottom,capsuleBottom,dpr:2}
  const h=await openHost(browser,{directory,output,report,size,display,beforeGame:setup,practiceStatus:null})
  const { page }=h
  async function frame(key,animal,owned,modal=false) {
    await h.label(animal.name)
    await h.label('已捕捉 '+owned+' / 210')
    const photo=animal.id+'-hd.webp.bin'
    if(revision==='rc2'&&!modal){
      await page.waitForFunction(path=>[...drawn].some(f=>f.endsWith('/'+path)),photo)
    }
    await page.waitForTimeout(modal ? 420 : revision==='rc1' ? 1620 : 850)
    const snap=await page.evaluate(()=>({
      data:document.querySelector('canvas').toDataURL('image/png').split(',')[1],
      images:[...drawn],loads:testProbe.loaded,errors:testProbe.imageErrors,
      labels:testProbe.labels.slice(-32)
    }))
    assert.deepEqual(snap.errors,[])
    assert(!snap.images.some(f=>f.includes('-shadow.')))
    const picture=snap.images.find(f=>f.endsWith('/'+photo))??snap.images.filter(f=>/chick-B|mascots\//.test(f)).at(-1)
    const image=await saveImage(revision+'-'+key+'.png',Buffer.from(snap.data,'base64'))
    console.log(revision,key,animal.name,picture)
    report.screens.push({...image,size,display,animal:animal.name,animalId:animal.animalId,category:animal.categoryName,
      owned,observedArt:picture,observedSha256:picture?digest(await readFile(join(directory,picture))):undefined,
      imagesDrawn:snap.images,loadedPackages:snap.loads,labels:snap.labels})
  }
  try{
    const fox=selected[1]
    await frame('home-'+width,fox,0)
    await h.tap('玩法')
    await h.label('玩法说明')
    const close=await h.label('关闭')
    if(revision==='rc2')assert(Math.abs(close.x-width/2)<1)
    await frame('rules-'+width,fox,0,true)
    const texts=report.screens.at(-1).labels.map(l=>l.t)
    assert.equal(texts.includes('重新体验捕捉'),revision==='rc1')
    assert.equal(new Set(texts.filter(t=>t.endsWith('。'))).size,6)
    await h.tap('关闭')
    if(width!==390)return
    await sampleProgress(page)
    const carousel=[fox,...selected.filter(a=>a!==fox)]
    for (const animal of carousel){
      if(animal!==fox) {
        await page.evaluate(()=>drawn.clear())
        await h.tap('›')
      }
      await frame('switch-'+animal.id,animal,carousel.length)
    }
    await h.tap('›')
    await h.label(fox.name)
    if(revision==='rc2') await navigation(h,carousel)
    if(revision==='rc2'&&process.argv.includes('--sweep')) await sweep(h)
  } catch(e) {
    console.error(report.errors,await page.evaluate(()=>({
      labels:testProbe.labels.slice(-30),imgs:[...drawn],storage:Object.keys(localStorage),
      errors:testProbe.imageErrors,reads:testProbe.localReads
    })))
    throw e
  } finally {await h.close()}
}
// Optional 390px cross-check using the WebP bytes actually decoded by Chrome.
// Measure visible alpha, not a predicted rectangle or original PNG master.
async function sweep({page, tap, label}) {
  await sampleProgress(page,levels)
  await label('已捕捉 210 / 210')
  const order=[selected[1],...levels.filter(x=>x.id!=='R002')]
  const results=[]
  const knownArt=new Map()
  for(const item of order) {
    if(results.length) await tap('›')
    const name=await label(item.name)
    await page.waitForFunction(id=>window.lastHd?.endsWith('/'+id+'-hd.webp.bin'),item.id)
    const bounds=await page.evaluate(()=>{
      const {image,args,matrix:m,w,h}=window.lastDraw
      const sheet=document.createElement('canvas')
      const width=sheet.width=image.naturalWidth, height=sheet.height=image.naturalHeight
      const context=sheet.getContext('2d')
      window.readback.call(context,image,0,0)
      const pixels=context.getImageData(0,0,width,height).data
      let left=width,right=0,top=height,bottom=0
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        if(!pixels[(y*width+x)*4+3])continue
        left=Math.min(left,x);right=Math.max(right,x+1)
        top=Math.min(top,y);bottom=Math.max(bottom,y+1)
      }
      const [sx,sy,sw,sh,dx,dy,dw,dh]=args.length===8?args:[0,0,width,height,...args,width,height]
      const px=x=>((dx+(x-sx)*dw/sw)*m.a+m.e)*innerWidth/w
      const py=y=>((dy+(y-sy)*dh/sh)*m.d+m.f)*innerHeight/h
      const visible={x:px(left),y:py(top),right:px(right),bottom:py(bottom)}
      const clipped=left<sx||top<sy||right>sx+sw||bottom>sy+sh
      return {file:window.lastHd,width,height,opaque:[left,top,right,bottom],visible,clipped,
        scaleX:m.a*dw/sw,scaleY:m.d*dh/sh,shear:[m.b,m.c]}
    })
    const {visible:b}=bounds
    assert(!bounds.clipped&&b.x>=0&&b.y>=0&&b.right<=390&&b.bottom<name.y,item.name+' '+JSON.stringify(bounds))
    assert(Math.abs(bounds.scaleX-bounds.scaleY)<0.001&&bounds.shear.every(x=>x===0))
    const sourceDigest=digest(await readFile(join(directory,bounds.file)))
    assert(!knownArt.has(sourceDigest),'Duplicate image '+item.name+' / '+knownArt.get(sourceDigest))
    knownArt.set(sourceDigest,item.name)
    results.push({sha256:sourceDigest,id:item.id,animalId:item.animalId,name:item.name,category:item.categoryName,...bounds})
  }
  assert.equal(results.length,210)
  assert.equal(new Set(results.map(x=>x.file)).size,210)
  assert.deepEqual(await page.evaluate(()=>testProbe.imageErrors),[])
  console.log('390 × 844 full carousel',results.length)
  report.sweep=results
}
// Exercise real touch handling on an isolated profile. Keep these checks separate
// from screenshots: they do not certify native controls or physical hardware.
async function navigation(h,carousel) {
  const {page}=h, actions=[]
  const client=await page.context().newCDPSession(page)
  async function swipe(direction){
    const {y}=await h.label('›')
    for (const [type,delta] of [['touchStart',0],['touchMove',direction*35],['touchEnd',direction*70]]) {
      const points=type==='touchEnd'?[]:[{x:195+delta,y:y-14,id:1}]
      await client.send('Input.dispatchTouchEvent',{type,touchPoints:points})
    }
  }
  async function expectAnimal(action,a){
    await h.label(a.name)
    await page.waitForFunction(id=>[...drawn].some(p=>p.endsWith('/'+id+'-hd.webp.bin')),a.id)
    const visible=await page.evaluate(()=>{
      return {asset:window.lastHd,errors:testProbe.imageErrors}
    })
    assert.deepEqual(visible.errors,[])
    assert(visible.asset?.endsWith('/'+a.id+'-hd.webp.bin'),action+' '+JSON.stringify(visible))
    actions.push({action,name:a.name,asset:visible.asset})
    await page.evaluate(()=>drawn.clear())
  }
  await expectAnimal('cycle wrap',carousel[0])
  await swipe(-1)
  await expectAnimal('swipe left',carousel[1])
  await swipe(1)
  await expectAnimal('swipe right',carousel[0])
  await h.tap('‹')
  await expectAnimal('left arrow',carousel.at(-1))
  const start=Date.now()
  for(let i=0;i<16;i++){
    const {x,y}=await h.label('›')
    await page.touchscreen.tap(Math.round(x),Math.round(y))
  }
  const burstMs=Date.now()-start
  await page.waitForTimeout(400)
  await expectAnimal('16 repeated right taps',carousel[15%carousel.length])
  for(let i=0;i<3;i++){
    await h.tap('我的动物')
    await page.evaluate(()=>drawn.clear())
    await h.tap('返回')
    await expectAnimal('album and back '+(i+1),carousel[0])
  }
  await client.detach()
  report.navigation={burstMs,actions}
}
// Place the two sets of unedited Canvas captures side by side for inspection.
async function boards() {
  const before=JSON.parse(await readFile(join(output,'rc1-captures.json')))
  const page=await browser.newPage({offline:true})
  const pair=key=>[['rc1-'+key,'RC1　调整前'],['rc2-'+key,'RC2　调整后']]
  const byId=id=>selected.find(a=>a.id===id)
  const names=['R001','R002','R003','R032','R039','R041']
  const people=['R001','R002','R003','R032','R101','N01','N23']
  const all=[...before.screens,...report.screens]
  async function sheet(name,title,columns,width,items) {
    const entries=await Promise.all(items.map(async ([key,label])=>{
      const source=all.find(x=>x.file===key+'.png')
      assert(source)
      const bytes=await readFile(join(output,source.file))
      assert.equal(digest(bytes),source.sha256)
      return {label,file:source.file,url:'data:image/png;base64,'+bytes.toString('base64')}
    }))
    await page.setViewportSize({width:columns*(width+22)+50,height:800})
    await page.setContent('<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{font-family:"Microsoft YaHei",sans-serif;background:#eff5f4;color:#194e4b;padding:30px 36px}h1{font-size:28px;letter-spacing:0.5px}p{font-size:15px;color:#496762;margin-top:8px}main{display:grid;margin-top:24px;gap:25px 22px;grid-template-columns:repeat('+columns+',1fr)}figure{min-width:0;text-align:center;font-size:18px;font-weight:700}img{width:100%;display:block;box-shadow:0 3px 10px #1d62601a}figcaption{padding-bottom:10px}</style><h1>'+title+'</h1><p>口袋动物捕捉　/　1.2.0　 ·　离线 Canvas 实际画面，未包含微信原生叠层</p><main></main>')
    await page.evaluate(async entries=>{
      await Promise.all(entries.map(async ({label,url})=>{
        const f=document.createElement('figure'),caption=document.createElement('figcaption'),img=new Image()
        caption.textContent=label
        img.src=url
        f.append(caption,img)
        document.querySelector('main').append(f)
        await img.decode()
      }))
      await document.fonts.ready
    },entries)
    const image=await saveImage(name+'.png',await page.screenshot({fullPage:true}))
    report.boards.push({...image,sources:entries.map(x=>x.file)})
  }
  await sheet('compare-home','首页赤狐　·　初始收藏 0 / 210',2,438,pair('home-390'))
  await sheet('compare-rules','玩法说明　·　保留六条说明和居中关闭按钮',2,438,pair('rules-390'))
  await sheet('compare-switch','角色切换　·　旧版五只专属角色与大熊猫',6,264,
    ['rc1','rc2'].flatMap(r=>names.map(id=>[r+'-switch-'+id,r.toUpperCase()+'　'+byId(id).name])))
  await sheet('rc2-sizes','首页适配　·　四种逻辑尺寸',4,324,
    [...views].sort((a,b)=>a[0]-b[0]).map(([w,h])=>['rc2-home-'+w,w+' × '+h]))
  await sheet('rc2-categories','分类与浮岛　·　首页图鉴原画',4,315,
    [['rc2-home-390','初始展示 · 赤狐'],...people.map(id=>{
      const a=byId(id)
      return ['rc2-switch-'+id,a.categoryName+' · '+a.name]
    })])
  await page.close()
}
try{
  for(const view of views) await capture(view)
  assert.deepEqual(report.errors,[])
  if(revision==='rc2') await boards()
  await writeFile(join(output,revision+'-captures.json'),JSON.stringify(report,null,2)+'\n')
}finally{ await browser.close() }
