import {launch} from '../v1520/web/driver.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
const [before,after]=process.argv.slice(2)
const rows=[]
for(let trial=0;trial<3;trial++)for(const build of ['before','after','after','before']){
  const row={build}
  const d=await launch(build==='before'?before:after,row)
  try{
    const p=await d.open()
    await p.evaluate(()=>{
      const fs=wx.getFileSystemManager
      wx.getFileSystemManager=()=>{
        const reader=fs(),read=reader.readFile
        return {readFile(o){
          probe.trace.reads.push([o.filePath,Math.round(performance.now()-probe.start)])
          return read(o)
        }}
      }
      document.addEventListener('pointerdown',()=>{
        probe.start=performance.now()
        const trace=probe.trace={reads:[],draws:{},first:{}}
        const base=CanvasRenderingContext2D.prototype,draw=base.drawImage
        base.drawImage=function(img,...rect){
          const r=draw.apply(this,arguments)
          if(this.canvas.id==='surface' && img?.width===512 && rect.length===8 && rect[2]===64 && rect[3]===64)
            trace.first.assembly??=Math.round(performance.now()-probe.start)
          return r
        }
        const observe=()=>{
          const ms=Math.round(performance.now()-probe.start)
          if(probe.at('已捕捉 0 / 210'))trace.first.counter??=ms
          if(probe.at('开始捕捉'))trace.first.start??=ms
          for(const img of probe.pictures)trace.draws[img.path]??=ms
          if(probe.pictures.length>=8)trace.first.eight??=ms
          if(probe.actor)trace.first.actor??=ms
          if(!trace.first.actor || !trace.first.eight)requestAnimationFrame(observe)
        }
        requestAnimationFrame(observe)
      },{once:true,capture:true})
    })
    await d.click('新玩家')
    await d.home(0)
    await p.waitForFunction(()=>probe.trace.first.actor&&probe.trace.first.eight)
    row.trace=await p.evaluate(()=>probe.trace)
    assert(row.trace.first.counter&&row.trace.first.start&&row.trace.reads.length)
    console.log(build,row.trace.first)
  }finally{await d.close()}
  assert.deepEqual(row.errors,[])
  rows.push(row)
}
writeFileSync(join(after,'reports/timeline.json'),JSON.stringify(rows,null,2)+'\n')
