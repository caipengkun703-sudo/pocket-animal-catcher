import {out,audit,errors,launch,open,ready,go,json,assert} from './common.mjs'
import {execFileSync} from 'node:child_process'
import os from 'node:os'
const browser=await launch()
const control=await browser.newBrowserCDPSession()
const data={date:new Date().toISOString(),browser:browser.version(),cpu:os.cpus()[0].model,ram:os.totalmem(),viewport:[390,844],platform:os.version(),network:'offline',errors,cold:[],switches:[],memory:[],loadedPerScroll:[]}
try{
  let p
  const seen=new Set()
  for(let i=0;i<7;i++){
    p=await open(browser)
    p.on('request',r=>{if(r.url().endsWith('-card-hd.webp'))seen.add(r.url())})
    data.cold.push(await ready(p))
    assert.ok(data.cold.at(-1).loaded<31)
    if(i<6)await p.close()
    else for(const url of await p.evaluate(()=>[...document.querySelectorAll('.card img[src]')].map(x=>x.src)))seen.add(url)
  }
  const cdp=await p.context().newCDPSession(p)
  await cdp.send('Performance.enable')
  const ids=audit.scenes.map(a=>a.id)
  async function sample(label){
    const renderers=(await control.send('SystemInfo.getProcessInfo')).processInfo.filter(x=>x.type==='renderer').map(x=>x.id)
    const ps='$p=@(Get-Process -Id '+renderers.join(',')+' -ErrorAction SilentlyContinue);@{ws=($p|Measure-Object WorkingSet64 -Sum).Sum;private=($p|Measure-Object PrivateMemorySize64 -Sum).Sum;n=$p.Count}|ConvertTo-Json -Compress'
    const mem=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{encoding:'utf8',windowsHide:true}))
    const {metrics}=await cdp.send('Performance.getMetrics')
    const counters=Object.fromEntries(metrics.filter(x=>['JSHeapUsedSize','Nodes','Documents'].includes(x.name)).map(x=>[x.name,x.value]))
    data.memory.push({label,...mem,...counters,...await ready(p)})
  }
  await sample('initial')
  for(let round=1;round<=10;round++){
    for(const id of ids.slice(1).concat(ids[0])){
      const timing=await go(p,id)
      data.switches.push({round,id,...timing})
      for(const k of [0.25,0.5,0.75,1]){
        await p.evaluate(k=>{const l=document.querySelector('#cards');l.scrollTop=(l.scrollHeight-l.clientHeight)*k},k)
        data.loadedPerScroll.push(await ready(p))
      }
      await p.evaluate(()=>document.querySelector('.card:last-child').click())
      await ready(p)
      await p.evaluate(()=>document.querySelector('.close').click())
    }
    await sample('round'+round)
  }
  await cdp.send('HeapProfiler.collectGarbage')
  await sample('gc')
  data.distinctThumbnails=seen.size
  assert.equal(seen.size,210)
  assert.deepEqual(errors,[])
  assert.equal(data.switches.length,70)
  console.log(data.cold.map(t=>t.end),data.memory.map(x=>[x.ws,x.JSHeapUsedSize]))
  data.passed=true
}finally{json('perf',data);await browser.close()}
