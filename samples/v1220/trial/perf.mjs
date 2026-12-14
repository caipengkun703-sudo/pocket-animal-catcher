import {chromium} from 'playwright-core'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {cpus} from 'node:os'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const out=resolve(root,'trial/evidence')
mkdirSync(out,{recursive:true})
const path=f=>resolve(root,f)
const read=f=>JSON.parse(readFileSync(path(f),'utf8'))
const save=(f,j)=>writeFileSync(resolve(out,f),JSON.stringify(j,null,2)+'\n')
const hash=f=>createHash('sha256').update(readFileSync(path(f))).digest('hex')
const session=await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']})
const errors=[],calls=[]
const env={environment:'Windows Chrome headless offline mobile viewport emulation, not a device test',cpu:cpus()[0].model,version:session.version()}
async function open(f,width=390,height=844,dpr=2) {
 const c=await session.newContext({viewport:{width,height},deviceScaleFactor:dpr,offline:true,hasTouch:true})
 const page=await c.newPage()
 page.setDefaultTimeout(6500)
 page.on('pageerror',e=>{console.log(String(e));errors.push(String(e))})
 page.on('request',r=>{if(/^https?:/.test(r.url()))calls.push(r.url())})
 const dev=await c.newCDPSession(page)
 await dev.send('Performance.enable')
 const heap=async(gc=false)=>{if(gc)await dev.send('HeapProfiler.collectGarbage');return (await dev.send('Performance.getMetrics')).metrics.find(m=>m.name==='JSHeapUsedSize').value}
 await page.goto(pathToFileURL(path(f)).href)
 await page.waitForSelector('#field[data-level]')
 return {c,page,field:page.locator('#field'),dev,heap}
}

const cases=[4,12,49,50,81,122,124,-50]
try{
for(const order of cases) {
 const id='R'+String(Math.abs(order)).padStart(3,'0'),rate=order<0?4:1
 const {c,page,field,dev,heap}=await open('index.html',order<0?360:390,order<0?640:844)
 if(rate>1)await dev.send('Emulation.setCPUThrottlingRate',{rate})
 const proof=read('data/new/'+id+'.proof.json'),stats=read('data/new/'+id+'.stats.json')
 await page.locator('#jump').selectOption(String(Math.abs(order)-1))
 await page.waitForTimeout(150)
 const geometry=JSON.parse(await field.getAttribute('data-canvas'))
 assert.equal(await field.getAttribute('data-level'),id)
 assert.equal(await field.getAttribute('data-fly-ms'),'180')
 await page.locator('[data-column="'+proof.path[0]+'"]').tap()
 assert.equal(await field.getAttribute('data-step'),'1')
 await page.locator('#restart').tap()
 const initMs=await page.evaluate(()=>Array.from({length:7},()=>{
  document.querySelector('#restart').click();return +document.querySelector('#field').dataset.initMs
 }))

  const before=await heap(true);
  const replay=await page.evaluate(async ({path,expected})=>new Promise((resolve,reject)=>{
    const field=document.querySelector('#field').dataset;
    const buttons=Array.from(document.querySelectorAll('[data-column]'));
    const t0=performance.now(),frames=[],elapsed=[],parallel=[],picks=[],draws=[];
    let lastPick=-500,last=0,blockedFrames=0,previousCount=-1,peakHeap=0;
    const percentile=(values,f)=>values.length?values.sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*f)-1)]:null;
    const round=n=>Math.round(n*100)/100;
    const tick=ts=>{
      if(ts-t0>180000){reject(new Error('Replay timed out at '+field.step));return}
      if(last){
        elapsed.push(ts-last);
        if(field.active==='1'){
          frames.push(ts-last);
          if(+field.air>=2)parallel.push(ts-last);
        }
      }
      last=ts;
      if(previousCount!==+field.activeFrames&&+field.activeFrames>0){
        draws.push(+field.renderMs);previousCount=+field.activeFrames;
      }
      peakHeap=Math.max(peakHeap,performance.memory?.usedJSHeapSize||0);
      if(field.status!=='play'){
        const spent=+field.playMs;
        resolve({outcome:field.status,steps:+field.step,left:+field.remaining,percent:document.querySelector('#progress b').textContent,
          elapsedMs:spent,rafIntervals:elapsed.length,rafHz:round(1000*elapsed.length/elapsed.reduce((a,b)=>a+b,0)),
          activeRafCount:frames.length,activeP95Ms:percentile(frames,.95),submittedPaintP95Ms:percentile(draws,.95),
          parallelRafCount:parallel.length,parallelP95Ms:percentile(parallel,.95),maxSimultaneousTargets:+field.peak,
          parallelPaintCount:+field.parallel,framesWithFullSlots:blockedFrames,peakPageHeapApprox:peakHeap,picks});
        return;
      }
      if(!+field.free){blockedFrames++;
        if(buttons.some(b=>!b.disabled)){reject(new Error('Physical full gate'));return}
      }
      const c=path[+field.step];
      if(c!==undefined&&ts-lastPick>=105&&buttons[c].dataset.legal==='true'){
        const index=+field.step;
        buttons[c].click();
        lastPick=ts;
        const actual={step:+field.step,column:c+1,chosen:field.chosen,remaining:+field.remaining,free:+field.free,dispatchMs:+field.pickMs};
        const expectedTurn=expected[index];
        if(actual.step!==index+1||actual.chosen!==expectedTurn.chosen||actual.remaining!==expectedTurn.remaining||actual.free<0){
          reject(new Error(JSON.stringify({actual,expectedTurn})));return;
        }
        picks.push(actual);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }),{path:proof.path,expected:proof.frames.slice(1).map(row=>({chosen:row.selected.map(b=>b.id).sort((a,b)=>a-b).join(','),remaining:row.remainingPixels}))});
  assert.equal(replay.steps,proof.path.length);
  assert.equal(replay.outcome,'win');
  assert.equal(replay.left,0);
  assert.equal(replay.percent,'100%');
  assert.ok(replay.maxSimultaneousTargets>=2);
  const settled=await heap(),collected=await heap(true);
  const {picks,...summary}=replay;

 assert.deepEqual(calls,[])
 assert.deepEqual(errors,[])
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
 const summaryRow={...env,id,hash:hash('index.html'),cpuThrottle:rate,fingerprint:proof.fingerprint,geometry,pixels:stats.pixels,ballCount:stats.balls,initMs,initMedianMs:initMs.slice().sort((a,b)=>a-b)[3],...summary,jsHeap:{before,settled,collected,delta:collected-before},checkedAgainstProof:true,picks}
 save(id+'-'+rate+'x.json',summaryRow)
 console.log(id,rate,summary.rafHz,summary.maxSimultaneousTargets)
 await c.close()
}
}finally{await session.close()}
