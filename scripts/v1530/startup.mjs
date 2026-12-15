// A separate, paired start-up sample, without long scrolling or GC between launches.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {launch} from '../v1520/web/driver.mjs'
const [before,after]=process.argv.slice(2)
const result={started:new Date().toISOString(),viewport:[390,844],runs:[],passed:false}
const flush=()=>writeFileSync(join(after,'reports','startup.json'),JSON.stringify(result,null,2)+'\n')
async function visit(build){
  const root=build==='before'?before:after
  const row={build,sha256:createHash('sha256').update(readFileSync(join(root,'wechat-review/game.js'))).digest('hex'),launches:[]}
  result.runs.push(row)
  const d=await launch(root,row)
  try{
    for(const [mode,n] of [['新玩家',0],['旧档 125',125],['继续试玩',125]]){
      const p=await d.open()
      await p.evaluate(()=>document.addEventListener('pointerdown',()=>{probe.start=performance.now()},true))
      const entryMs=await p.evaluate(()=>performance.now())
      await d.click(mode)
      await d.home(n)
      const home=await p.evaluate(()=>({homeMs:performance.now()-probe.start,reads:probe.reads,
        packs:probe.packs.slice(),actor:probe.actor}))
      assert.deepEqual(home.packs,[])
      assert.equal(Object.keys((await d.save()).player.unlocked).length,n)
      await d.click('我的动物')
      await d.settleGallery(n)
      const albumMs=await p.evaluate(()=>performance.now()-probe.start)
      row.launches.push({mode,entryMs,...home,albumMs})
    }
  }finally{await d.close();flush()}
  assert.deepEqual(row.errors,[])
  console.log(build,row.launches.map(l=>[l.mode,Math.round(l.homeMs),Math.round(l.albumMs)]))
}
for(let i=0;i<3;i++)for(const build of ['before','after','after','before'])await visit(build)
result.ended=new Date().toISOString()
result.passed=true
flush()
