import assert from 'node:assert/strict'
import {groups,animals,find,cards,expectLabels,checkGrid} from './catalog.mjs'
import {detail} from './gallery.mjs'

async function horizontal(d,left) {
  const f=await d.frame()
  const y=find(f,'海洋').y, before=cards(f)
  const mouse=d.page.mouse
  await mouse.move(left?247:68,y)
  await mouse.down()
  await mouse.move(left?68:247,y,{steps:8})
  await mouse.up()
  const moved=await d.frame()
  assert.deepEqual(cards(moved),before)
  assert.ok(find(moved,left?'昆虫':'家养'))
  assert.ok(!find(moved,left?'家养':'昆虫'))
}

export async function devices(d, report) {
  for (const spec of [
    {name:'narrow',viewport:{width:320,height:568},insets:{top:20,capsule:48,bottom:12,left:0,right:0},dpr:2},
    {name:'large',viewport:{width:430,height:932},insets:{top:59,capsule:91,bottom:34,left:6,right:6},dpr:2}
  ]) {
    const {name,viewport,insets}=spec, narrow=name==='narrow'
    await d.open(spec)
    await d.click('旧档 125')
    await d.home(125)
    const top=Math.max(insets.top,insets.capsule+4), bottom=viewport.height-insets.bottom
    const checkSafe=(frame,...titles)=>{
      expectLabels(frame,...titles)
      for(const t of titles){
        const {x,y}=find(frame,t)
        assert(x>insets.left && x<viewport.width-insets.right && y>top+5 && y<bottom-5,t+' out of safe area')
      }
    }
    checkSafe(await d.frame(),'设置','我的动物','关卡选择','开始捕捉')
    await d.snap(name+'-home')
    for(const album of [false,true]){
      await d.click(album?'我的动物':'关卡选择')
      const label=name+(album?'-album':'-levels')
      if(narrow) {
        await d.snap(label+'-tabs')
        await horizontal(d,true)
        await horizontal(d,false)
        await horizontal(d,true)
      }
      await d.click('昆虫')
      if(album) await d.settleGallery(125)
      else await d.wait(()=>probe.pictures.some(p=>p.path.includes('insect-island')))
      let frame=await d.frame()
      checkSafe(frame,'返回','昆虫','昆虫王国','125 / 210',album?'收集奖励':'定位当前关')
      checkGrid(frame,groups.at(-1),125,album)
      await d.snap(label)
      for(let i=0;i<(narrow?6:4);i++) await d.swipe(narrow?195:335)
      frame=album?await d.settleGallery(125):await d.frame()
      checkGrid(frame,groups.at(-1),125,album)
      checkSafe(frame,'水黾','昆虫')
      await d.snap(label+'-end')
      if(album) await detail(d,frame,animals.at(-1),125,name+'-detail')
      await d.click('返回')
    }
    report.devices.push({...spec,panBothWays:narrow})
    console.log('PASS',name,'safe area')
  }
}

export async function memory(d,report) {
  await d.open()
  await d.click('继续试玩')
  await d.home(210)
  const page=d.page, cdp=await page.context().newCDPSession(page)
  await page.evaluate(()=>document.addEventListener('pointerdown',()=>{probe.start=performance.now()},true))
  const marks=[], waits=[]
  const sample=async phase=>{
    await cdp.send('HeapProfiler.collectGarbage')
    const {usedSize}=await cdp.send('Runtime.getHeapUsage')
    const data=await page.evaluate(()=>{
      const live=probe.images.map(ref=>ref.deref()).filter(Boolean)
      return {liveImageObjects:live.length,
        rgbaBytes:live.reduce((sum,img)=>sum+img.naturalHeight*img.naturalWidth*4,0),
        imageReads:probe.reads,subpackages:probe.packs.length}
    })
    marks.push({phase,jsHeapBytes:usedSize,...data})
  }
  await d.click('我的动物')
  await d.settleGallery(210)
  // Warm each local script pack once. Then visit all seven categories repeatedly,
  // using real time and real pointer dispatch. CDP GC is outside the timed interval.
  for(let round=0;round<=10;round++){
    for(const g of [...groups.slice(1),groups[0]]) {
      await d.click(g.tab)
      const f=await d.settleGallery(210)
      const elapsed=await page.evaluate(()=>performance.now()-probe.start)
      if(round) waits.push(Math.round(elapsed*10)/10)
      checkGrid(f,g,210,true)
    }
    if([0,5,10].includes(round)) await sample(round)
  }
  const previous=await d.frame(), reads=await page.evaluate(()=>probe.reads)
  await page.evaluate(()=>probe.memoryWarning())
  await page.waitForFunction(reads=>probe.reads>reads,reads,{timeout:4000})
  const refreshed=await d.settleGallery(210)
  assert.deepEqual(cards(refreshed),cards(previous))
  checkGrid(refreshed,groups[0],210,true)
  await sample('memoryWarning')
  const sorted=[...waits].sort((a,b)=>a-b)
  const pct=p=>sorted[Math.ceil(sorted.length*p)-1]
  report.switching={rounds:10,switches:waits.length,medianMs:pct(.5),p95Ms:pct(.95),maxMs:pct(1),
    samplesMs:waits,marks,restoredAfterMemoryWarning:true}
  console.log('PASS',marks,'median',pct(.5),'P95',pct(.95))
}
