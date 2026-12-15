// Small CPU profile for attribution only. Profiling overhead excludes these runs from benchmarks.
import {launch} from '../v1520/web/driver.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const [before,after]=process.argv.slice(2)
const result=[]
for(const dir of [before,after,after,before]){
  const row={build:dir===before?'before':'after'}
  const lines=readFileSync(join(dir,'wechat-review/game.js'),'utf8').split('\n')
  const d=await launch(dir,row)
  try{
    const p=await d.open()
    const session=await p.context().newCDPSession(p)
    await session.send('Profiler.enable')
    await p.evaluate(()=>{
      const start=()=>{probe.click=performance.now()}
      document.addEventListener('pointerdown',start,true)
      const read=wx.getFileSystemManager
      wx.getFileSystemManager=()=>{
        const fs=read(),load=fs.readFile
        return {readFile(opt){probe.firstRead??=performance.now()-probe.click;return load(opt)}}
      }
    })
    await session.send('Profiler.start')
    await d.click('新玩家');await d.home(0)
    row.times=await p.evaluate(()=>({firstRead:probe.firstRead,home:performance.now()-probe.click}))
    const {profile}=await session.send('Profiler.stop')
    const buckets=new Map()
    for(const node of profile.nodes){
      const {functionName,url,lineNumber,columnNumber}=node.callFrame
      if(!node.hitCount)continue
      const k=functionName+'@'+(url||'').split('/').at(-1)+':'+lineNumber+':'+columnNumber
      if(!buckets.has(k))buckets.set(k,{id:k,hits:0,symbol:url.endsWith('/game.js')?lines[lineNumber].slice(columnNumber,columnNumber+75):''})
      buckets.get(k).hits+=node.hitCount
    }
    row.samples=profile.samples.length
    row.top=[...buckets.values()].sort((a,b)=>b.hits-a.hits).slice(0,10)
  }finally{await d.close()}
  assert.deepEqual(row.errors,[])
  result.push(row)
  console.log(row.build,row.times,row.top.slice(0,3).map(x=>[x.hits,x.symbol||x.id]))
}
writeFileSync(join(after,'reports/profile.json'),JSON.stringify(result,null,2)+'\n')
