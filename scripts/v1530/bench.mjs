// Alternate two sealed, offline review builds. No synthetic time and no production storage.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {launch} from '../v1520/web/driver.mjs'
import {groups,checkGrid} from '../v1520/web/catalog.mjs'
import {detail} from '../v1520/web/gallery.mjs'
const [before,after,count='4']=process.argv.slice(2)
const result={started:new Date().toISOString(),viewport:[390,844],runs:[],passed:false}
const flush=()=>writeFileSync(join(after,'reports','bench.json'),JSON.stringify(result,null,2)+'\n')
const round=v=>Math.round(v*10)/10
async function visit(build){
  const root=build==='before'?before:after
  const row={build,sha256:createHash('sha256').update(readFileSync(join(root,'wechat-review/game.js'))).digest('hex'),
    switches:[],heap:[],details:0}
  result.runs.push(row)
  const d=await launch(root,row)
  try{
    const p=await d.open(), cdp=await p.context().newCDPSession(p)
    row.entryMs=round(await p.evaluate(()=>performance.now()))
    await p.evaluate(()=>document.addEventListener('pointerdown',()=>{probe.start=performance.now()},true))
    const time=async()=>round(await p.evaluate(()=>performance.now()-probe.start))
    async function measure(afterGC=false){
      if(afterGC)await cdp.send('HeapProfiler.collectGarbage')
      const {usedSize}=await cdp.send('Runtime.getHeapUsage')
      const data=await p.evaluate(()=>{
        const alive=probe.images.map(x=>x.deref()).filter(Boolean)
        return {alive:alive.length,rgba:alive.reduce((v,img)=>v+img.naturalWidth*img.naturalHeight*4,0),
          reads:probe.reads,packs:probe.packs.length,frames:probe.frames}
      })
      row.heap.push({afterGC,usedSize,...data})
    }
    await d.click('旧档 125');await d.home(125);row.homeMs=await time()
    row.entryToHomeMs=round(await p.evaluate(()=>performance.now()))
    await p.waitForTimeout(450)
    await measure()
    await d.click('我的动物')
    let frame=await d.settleGallery(125)
    row.albumMs=await time()
    checkGrid(frame,groups[0],125,true)
    for(let cycle=0;cycle<2;cycle++){
      for(const g of [...groups.slice(1),groups[0]]){
        await d.click(g.tab);frame=await d.settleGallery(125)
        row.switches.push({cycle,category:g.id,ms:await time()})
        const names=new Set()
        for(let i=0;i<5;i++){
          const cards=checkGrid(frame,g,125,true)
          cards.forEach(l=>names.add(l.t))
          const target=cards[Math.floor(cards.length/2)]
          await detail(d,frame,g.rows.find(a=>a.name===target.t),125)
          row.details++
          if(names.size===30)break
          await d.swipe(329);frame=await d.settleGallery(125)
        }
        assert.equal(names.size,30)
        await measure()
      }
      await measure(true)
    }
  }finally{await d.close();flush()}
  assert.deepEqual(row.errors,[])
  console.log(build,row.entryMs,row.homeMs,row.albumMs,row.details,Math.max(...row.heap.map(h=>h.usedSize)))
}
for(let n=0;n<Number(count);n++)for(const k of ['before','after','after','before'])await visit(k)
result.ended=new Date().toISOString()
result.passed=true
flush()
