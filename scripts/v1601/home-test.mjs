// Run from the checkout with STAGE6_RC_DIR pointing at wechat-release.
// The candidate runs unchanged. This host has no network or native SDK bridge.
// It records logical Canvas calls and reads real texture bytes. It does not
// rasterize images or access WeChat storage, ads, or friends.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {runInNewContext} from 'node:vm'
import {createHash} from 'node:crypto'
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs'

assert(process.env.STAGE6_RC_DIR,'Set STAGE6_RC_DIR to wechat-release')
const dir=resolve(process.env.STAGE6_RC_DIR)
const game=readFileSync(join(dir,'game.js'),'utf8')
const sha256=value=>createHash('sha256').update(value).digest('hex')
const gameHash=sha256(game)
console.log('Local Canvas calls only. game.js SHA-256',gameHash)
const screens=[[320,568,20,0,56],[360,640,24,0,60],[390,844,47,34,83],[430,932,59,34,95]]
const round=value=>Number(value.toFixed(3))
const {levels}=JSON.parse(readFileSync(new URL('../../campaign/v120-stage51/index.json',import.meta.url)))
const {contentJournal}=await importTypeScript('wechat-minigame/src/content-save.ts')
const assets=readdirSync(dir,{recursive:true}).map(p=>p.replaceAll('\\','/'))
const portraits=assets.filter(p=>p.endsWith('-hd.webp.bin'))
const hd=row=>portraits.find(p=>p.endsWith('/'+row.id+'-hd.webp.bin'))
const islands={
  domestic:'assets/rc2/island',forest:'assets/rc2/islands/forest',grassland:'assets/rc2/islands/grassland',
  ocean:'assets/rc2/islands/ocean',zoo:'assets/rc2/islands/zoo',
  prehistoric:'gallery06/prehistoric-island',insect:'gallery07/insect-island'
}
const fox=levels.find(row=>row.id==='R002')
function webpDimensions(bytes){
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  const tag=bytes.toString('ascii',12,16)
  if(tag==='VP8X')return {width:bytes.readUIntLE(24,3)+1,height:bytes.readUIntLE(27,3)+1}
  if(tag==='VP8L'){
    const wh=bytes.readUInt32LE(21)
    return {width:(wh&16383)+1,height:((wh>>>14)&16383)+1}
  }
  assert.equal(tag,'VP8 ')
  return {width:bytes.readUInt16LE(26)&16383,height:bytes.readUInt16LE(28)&16383}
}
const artBounds=file=>JSON.parse(readFileSync(new URL('../../wechat-minigame/art/'+file+'.json',import.meta.url)))
const visible={...artBounds('rc2/home-bounds').animals,...artBounds('stage52/bounds').animals}
// These five IDs used to have rig-specific bounds. The expected boxes here
// are the nonzero alpha extents measured on RC1's unchanged HD WebP files.
const measured={R001:[103,34,438,473],R002:[102,28,438,484],R003:[70,28,423,484],
  R032:[28,64,461,461],R039:[49,28,473,469]}
const oldArt=/\/(?:animation|mascots)\/|chick-B\.|-shadow\.|-pixel\./
const byId=id=>levels.find(row=>row.id===id)
const prefix='pocket.animals.launch.release:'
const marker=prefix+'animal-catcher.wechat.capture-practice.v1'
const journal=save=>contentJournal({
  get:key=>save.get(prefix+key),set:(key,value)=>save.set(prefix+key,value),remove:key=>save.delete(prefix+key)
})
async function collected(rows){
  const save=new Map()
  await boot({save})
  const store=journal(save),record=store.read(),firstAt=new Date().toISOString()
  for(const {animalId,levelId,levelVersion} of rows){
    record.player.completed[levelId]={animalId,version:levelVersion??1,firstAt,usedTools:false}
    record.player.unlocked[animalId]={levelId,firstAt}
  }
  store.write(record,true)
  assert.equal(Object.keys(journal(save).read().player.unlocked).length,rows.length)
  return save
}

async function boot({save=new Map(),width=390,height=844,top=47,bottom=34,capsule=83,cache=new Set(),offline=false}={}){
  const state={offline,cache,save,frames:[],reads:[],groups:[],failed:[],hold:new Map(),bad:new Set()}
  const callbacks={},files=new Map(),frames=new Map(),timers=new Map(),modals=[]
  let now=Date.now(),seq=0,frame,dx=0,dy=0,sx=1,sy=1
  const stack=[]
  const begin=()=>{frame={labels:[],images:[],tiles:0};state.frames.push(frame)}
  const ctx=new Proxy({
    globalAlpha:1,measureText:t=>({width:String(t).length*9}),
    save(){stack.push([dx,dy,sx,sy,this.globalAlpha])},
    restore(){[dx,dy,sx,sy,this.globalAlpha]=stack.pop()},
    // Ignore the initial physical-pixel transform only. All scene coordinates
    // below are in logical pixels, the same units used by touch callbacks.
    scale(x,y){if(stack.length){sx*=x;sy*=y}},
    translate(x,y){dx+=sx*x;dy+=sy*y},
    fillRect(x,y,w,h){
      if(!x&&!y&&w===width&&h===height)begin()
      else if(w<=20&&h<=20)frame.tiles++
    },
    fillText(t,x,y){frame.labels.push({t:String(t),x:x*sx+dx,y:y*sy+dy})},
    drawImage(img,...args){
      const [x,y,w=img.width,h=img.height]=args.slice(-4)
      const src=args.length===8?args.slice(0,4):[0,0,img.width,img.height]
      frame.images.push({path:img.file||'',x:x*sx+dx,y:y*sy+dy,w:w*sx,h:h*sy,src})
    }
  },{get:(o,k)=>k in o?o[k]:/Gradient$/.test(String(k))?undefined:()=>{}})
  const canvas=ctx.canvas={getContext:()=>ctx}
  const wx={
    getWindowInfo:()=>({windowWidth:width,windowHeight:height,pixelRatio:2,safeArea:{left:0,top,right:width,bottom:height-bottom}}),
    getMenuButtonBoundingClientRect:()=>({bottom:capsule}),
    getDeviceInfo:()=>({platform:'ios'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'release'}}),
    getStorageSync:key=>save.get(key),setStorageSync:(key,value)=>save.set(key,value),removeStorageSync:key=>save.delete(key),
    onTouchStart:fn=>callbacks.down=fn,onTouchEnd:fn=>callbacks.up=fn,onTouchMove:fn=>callbacks.move=fn,
    onTouchCancel(){},onHide:fn=>callbacks.hide=fn,onShow:fn=>callbacks.show=fn,showModal:o=>modals.push(o.title),
    getNetworkType:o=>o.success({networkType:state.offline?'none':'wifi'}),
    loadSubpackage(o){
      state.groups.push(o.name)
      queueMicrotask(()=>{
        if(state.offline&&!cache.has(o.name)){state.failed.push(o.name);o.fail({errMsg:'offline'})}
        else{cache.add(o.name);o.success({})}
      })
    },
    createCanvas:()=>canvas,
    createImage:()=>({set src(path){
      const image=files.get(path)
      if(!image){this.file=path;queueMicrotask(()=>this.onload?.());return}
      files.delete(path)
      Object.assign(this,image)
      queueMicrotask(()=>state.bad.has(image.file)?this.onerror?.():this.onload?.())
    }}),
    getFileSystemManager:()=>({readFile(o){
      const file=o.filePath
      state.reads.push(file)
      const done=()=>{
        const bytes=readFileSync(join(dir,file))
        const data=bytes.toString('base64')
        files.set('data:image/webp;base64,'+data,{file,...webpDimensions(bytes)})
        o.success({data})
      }
      if(state.hold.has(file))state.hold.get(file).push(done)
      else queueMicrotask(done)
    }})
  }
  class Clock extends Date{static now(){return now}}
  const timer=(fn,delay=0)=>{timers.set(++seq,{fn,due:now+delay});return seq}
  const clear=id=>timers.delete(id)
  runInNewContext(game,{wx,structuredClone,Date:Clock,setTimeout:timer,clearTimeout:clear,setInterval:timer,clearInterval:clear,
    requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq},cancelAnimationFrame:id=>frames.delete(id)},{filename:'game.js'})
  const tick=()=>new Promise(resolve=>setImmediate(resolve))
  async function render(count=4){
    await tick()
    for(let i=0;i<count;i++){
      now+=40
      for(const [id,{fn,due}] of [...timers])if(due<=now&&timers.delete(id))fn()
      const todo=[...frames.values()];frames.clear()
      for(const fn of todo)fn(now)
      await tick()
    }
    assert.deepEqual(modals,[])
    assert(frame,'No frame')
  }
  const texts=()=>frame.labels.map(l=>l.t)
  const find=text=>{
    const item=frame.labels.find(l=>l.t===text)
    assert(item,'Missing '+text+' in '+texts().join(' / '))
    return item
  }
  async function touch(target,delta=0,count=4){
    const {x,y}=typeof target==='string'?find(target):target
    const start={identifier:1,clientX:x,clientY:y}
    const end={...start,clientX:x+delta}
    callbacks.down({touches:[start]})
    if(delta)callbacks.move({touches:[end]})
    callbacks.up({touches:[],changedTouches:[end]})
    await render(count)
  }
  await render()
  return Object.assign(state,{render,find,texts,touch,callbacks,current:()=>frame})
}

function assertHome(host,row){
  host.find(row.name)
  const paths=host.current().images.map(i=>i.path)
  assert.deepEqual(paths.filter(path=>portraits.includes(path)),[hd(row)],row.name+': '+paths.join(' '))
  assert(paths.includes(islands[row.category]+'.webp.bin'),row.category)
  assert(!paths.some(p=>oldArt.test(p)))
  const image=host.current().images.find(i=>i.path===hd(row))
  const [left,top,right,bottom]=measured[row.id]??visible[row.animalId]
  const [sx,sy,sw,sh]=image.src
  assert(sx<=left&&sy<=top&&sx+sw>=right&&sy+sh>=bottom,'source rectangle must include the entire animal')
  const fx=image.w/sw,fy=image.h/sh
  assert(fx>0&&fy>0&&Math.abs(fx-fy)<.0001,'preserve original aspect ratio')
  return {x:image.x+(left-sx)*fx,y:image.y+(top-sy)*fy,w:(right-left)*fx,h:(bottom-top)*fy}
}

test('RC2 / cold start offline uses one local fox. No collection entry, no replay action, six original rules and a centred Close',async()=>{
  assert.equal(hd(fox),'assets/R002-hd.webp.bin')
  assert(!/practice-book|重新体验捕捉/.test(game),'The old practice replay action must not ship')
  const lines=['三行四列：从每列最上方选择捕捉球。','按颜色捕捉：球的数字表示剩余容量。','同色像素从暴露的外层飞入对应的球。','五个槽位：未装满的球会留在槽中。','绑定球须双双露出，并有两个空槽。','捕捉完所有像素，即可收集对应动物。']
  for(const [width,height,top,bottom,capsule] of screens){
    const host=await boot({width,height,top,bottom,capsule,offline:true})
    assertHome(host,fox)
    host.find('已捕捉 0 / 210')
    assert.deepEqual(host.groups,[])
    assert.deepEqual(host.reads.filter(p=>portraits.includes(p)),[hd(fox)])
    assert(!host.reads.some(p=>oldArt.test(p)))
    assert(!host.texts().some(t=>['‹','›'].includes(t)))
    await host.touch('玩法')
    host.find('玩法说明')
    for(const line of lines)host.find(line)
    const close=host.find('关闭')
    assert(Math.abs(close.x-width/2)<.01)
    assert(!host.texts().includes('重新体验捕捉'))
    // RC1's left and right button centres, deliberately outside RC2's close hit area.
    for(const offset of [-49,49]){
      await host.touch({x:width/2+offset,y:close.y})
      host.find('玩法说明')
    }
    await host.touch('关闭')
    assert(!host.texts().includes('玩法说明'))
    assertHome(host,fox)
    assert.equal(Object.keys(journal(host.save).read().player.unlocked).length,0)
  }
})

test('RC2 / first launch tutorial, skip, reload and old player bypass',async()=>{
  const first=await boot()
  await first.touch('开始捕捉',0,25)
  first.find('捕捉体验 · 小鸡')
  await first.touch('跳过试玩')
  assert.equal(first.save.get(marker),'skipped')
  assert(!first.texts().includes('跳过试玩'))
  assert.match(first.texts().join(' '),/第 0*1 关 · 小鸡/)
  const returning=await boot({save:first.save})
  await returning.touch(returning.texts().includes('开始捕捉')?'开始捕捉':'继续上次挑战',0,25)
  assert(!returning.texts().includes('跳过试玩'))
  assert.match(returning.texts().join(' '),/第 0*1 关 · 小鸡/)
  const veteran=await boot({save:await collected(levels.slice(0,2))})
  await veteran.touch('开始捕捉',0,25)
  assert(!veteran.texts().includes('跳过试玩'))
  assert(!veteran.save.has(marker))
  assert.match(veteran.texts().join(' '),/第 0*3 关 · 狮子/)
})

test('RC2 / 210 unique HD animals on seven islands, real arrow taps and swipes, four safe areas',async()=>{
  assert.equal(portraits.length,210)
  const report={
    gameSha256:gameHash,runAt:new Date().toISOString(),kind:'local VM + instrumented Canvas draw calls, no network, no native devices',
    geometry:'Logical px; alpha extents from unchanged art metadata and five independently measured HD files. No device FPS or pixel readback.',
    fixture:'210 collected IDs in volatile release journal, no persistent writes',
    images:levels.map(r=>({id:r.id,animalId:r.animalId,name:r.name,category:r.category,path:hd(r),
      sha256:sha256(readFileSync(join(dir,hd(r)))),visiblePixels:(measured[r.id]??visible[r.animalId]).slice(0,4)})),
    screens:[]
  }
  const save=await collected(levels)
  const order=[fox,...levels.filter(row=>row.id!==fox.id)]
  assert(order.every(hd))
  assert.equal(new Set(order.map(hd)).size,210)
  for(const [width,height,top,bottom,capsule] of screens){
    const host=await boot({save:new Map(save),width,height,top,bottom,capsule})
    const viewport={width,height,safeTop:top,safeBottom:bottom,capsuleBottom:capsule,rows:[]}
    host.find('已捕捉 210 / 210')
    assert.deepEqual(host.reads.filter(p=>portraits.includes(p)),[hd(fox)])
    for(const row of order){
      const img=assertHome(host,row)
      assert(host.current().tiles<30,'unexpected tile fallback')
      const logo=host.current().images.find(im=>im.path.endsWith('/logo.webp.bin'))
      const island=host.current().images.find(im=>im.path===islands[row.category]+'.webp.bin')
      const name=host.find(row.name)
      assert(Math.abs(img.x+img.w/2-width/2)<1,row.name+' horizontal centring')
      assert(img.y>=logo.y+logo.h&&img.y+img.h<name.y,row.name+' vertical clearance')
      assert(img.y+img.h>=island.y&&img.y+img.h<island.y+island.h,row.name+' above island base')
      assert(img.x>=host.find('‹').x+17&&img.x+img.w<=host.find('›').x-17,row.name+' arrow clearance')
      assert(name.y<host.find('已捕捉 210 / 210').y&&host.find('已捕捉 210 / 210').y<host.find('开始捕捉').y)
      viewport.rows.push({id:row.id,visibleRectXYWH:[img.x,img.y,img.w,img.h].map(round),
        centreError:round(Math.abs(img.x+img.w/2-width/2)),logoGap:round(img.y-logo.y-logo.h),
        leftArrowGap:round(img.x-host.find('‹').x-17),rightArrowGap:round(host.find('›').x-17-img.x-img.w),
        aboveNameCentre:round(name.y-img.y-img.h),island:island.path,footBelowIslandTop:round(img.y+img.h-island.y)})
      await host.touch('›')
    }
    assertHome(host,fox)
    await host.touch('‹')
    assertHome(host,order.at(-1))
    for(const [delta,want] of [[-76,fox],[76,order.at(-1)]]){
      const img=host.current().images.find(i=>portraits.includes(i.path))
      await host.touch({x:img.x+img.w/2,y:img.y+img.h/2},delta)
      assertHome(host,want)
    }
    assert(!host.reads.some(p=>oldArt.test(p)))
    assert.equal(new Set(host.reads.filter(p=>portraits.includes(p))).size,210)
    viewport.arrowsAndSwipesPassed=true
    viewport.islands=new Set(viewport.rows.map(r=>r.island)).size
    assert.equal(viewport.islands,7)
    viewport.maxCentreError=Math.max(...viewport.rows.map(r=>r.centreError))
    viewport.minLogoGap=Math.min(...viewport.rows.map(r=>r.logoGap))
    viewport.minArrowGap=Math.min(...viewport.rows.flatMap(r=>[r.leftArrowGap,r.rightArrowGap]))
    report.screens.push(viewport)
    console.log(width+' x '+height+': 210/210 HD, seven islands, both arrows and both swipe directions',
      {maxCentreError:viewport.maxCentreError,minLogoGap:viewport.minLogoGap,minArrowGap:viewport.minArrowGap})
  }
  report.checks=report.screens.reduce((n,s)=>n+s.rows.length,0)
  assert.equal(report.checks,840)
  if(process.env.STAGE6_HOME_REPORT){
    const output=resolve(process.env.STAGE6_HOME_REPORT)
    assert(output.endsWith('.json')&&!output.toLowerCase().startsWith(dir.toLowerCase()),'Write reports outside the WeChat project')
    writeFileSync(output,JSON.stringify(report,null,2)+'\n')
  }
})

test('RC2 / late file after rapid switches cannot paint on the new name. Cached offline, background and re-entry',async()=>{
  const [chick,lion,whale]=['R001','R003','R004'].map(byId)
  const save=await collected([chick,lion,whale])
  const host=await boot({save})
  const pending=[]
  host.hold.set(hd(chick),pending)
  await host.touch('›',0,1)
  assert.equal(pending.length,1)
  await host.touch('›',0,1)
  await host.touch('›')
  assertHome(host,whale)
  host.hold.delete(hd(chick))
  pending[0]()
  await host.render()
  assertHome(host,whale)
  for(const {images,labels} of host.frames){
    const subject=images.filter(i=>portraits.includes(i.path))
    assert(subject.length<=1)
    if(subject.length)assert(labels.some(l=>l.t===levels.find(row=>hd(row)===subject[0].path)?.name))
  }
  host.offline=true
  host.callbacks.hide();host.callbacks.show()
  await host.render()
  assertHome(host,whale)
  for(const row of [lion,chick,fox,whale]){
    await host.touch('‹')
    assertHome(host,row)
  }
  const again=await boot({save,cache:host.cache,offline:true})
  assertHome(again,fox)
  await again.touch('‹')
  assertHome(again,whale)
  assert.deepEqual(again.failed,[])
  assert.equal(Object.keys(journal(save).read().player.unlocked).length,3)
})

test('RC2 / failed subpackage or failed decoder never paints a substitute. Retry restores the right portrait',async()=>{
  const whale=byId('R004')
  const save=await collected([whale])
  for(const reason of ['subpackage','decoder']){
    const host=await boot({save:new Map(save),offline:reason==='subpackage'})
    if(reason==='decoder')host.bad.add(hd(whale))
    await host.touch('›')
    if(reason==='subpackage')assert(host.failed.includes(hd(whale).split('/')[0]))
    else assert(host.reads.includes(hd(whale)))
    host.find(whale.name)
    assert(!host.current().images.some(i=>portraits.includes(i.path)||oldArt.test(i.path)))
    assert(host.current().tiles<30)
    host.offline=false;host.bad.clear()
    await host.render(45)
    assertHome(host,whale)
  }
})


test('V1.2.1 / play all sixteen tutorial taps, complete and resume formal level one without collecting a tutorial animal',async()=>{
  const {fitPage}=await importTypeScript('wechat-minigame/src/layout.ts')
  const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts')
  const page=fitPage({width:390,height:844,left:0,top:87,right:0,bottom:34})
  const layout=webBattleLayout(360*page.scale,page.h*page.scale,5,0)
  const host=await boot()
  await host.touch('开始捕捉',0,25)
  const path=JSON.parse(readFileSync(new URL('../../campaign/v121-chick/trial/proof.json',import.meta.url))).path
  assert.equal(path.length,16)
  for(const column of path){
    const tile=layout.queue[column][0]
    await host.touch({x:page.x+tile.x+tile.w/2,y:page.y+tile.y+tile.h/2},0,25)
  }
  // A0 may have several captures still flying at 100%. Wait only for visual settlement.
  for(let t=0;t<25&&!host.texts().includes('捕捉成功！');t++)await host.render(1)
  host.find('捕捉成功！')
  assert.equal(host.save.get(marker),'completed')
  assert.equal(Object.keys(journal(host.save).read().player.unlocked).length,0)
  await host.touch('开始正式挑战')
  assert.match(host.texts().join(' '),/第 0*1 关 · 小鸡/)
  const again=await boot({save:host.save})
  await again.touch('继续上次挑战',0,25)
  assert.match(again.texts().join(' '),/第 0*1 关 · 小鸡/)
  assert.equal(again.save.get(marker),'completed')
})
