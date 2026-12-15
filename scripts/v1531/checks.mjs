// In-memory LWW host only. Never link this test code into either game build.
import assert from 'node:assert/strict'
import {device,table,K1,K2,tick} from '../v1530/rank/harness.mjs'
import {keyList} from './expected.mjs'

export function events(store) {
  return store.events.map(e=>e.keys&&e.keys.length===keyList.length?{...e,keys:'keyList'}:e)
}

// A new, separate account with no local high score. Only its friend's row is
// returned by the stand-in, so neither cache nor "my local score" can pass this.
export async function spectator(store, version) {
  const view=table(0)
  const watcher=device(view,'friend',{...version,hooks:{
    read(o){o.success({KVDataList:version?.total?[{key:K1,value:'0'}]:
      [0,1,2,3,4].map(x=>({key:'acr1_p'+(5*x),value:'0'}))})},
    list(o){
      o.success({data:[{openid:'peer',nickname:'peer',KVDataList:o.keyList.filter(k=>store.fields.has(k))
        .map(key=>({key,value:String(store.fields.get(key))}))}]})
    },
  }})
  watcher.send(0,'show',version?.total)
  await tick()
  assert.equal(watcher.writes().length,0)
  const labels=watcher.texts.filter(x=>/^\d+ 只$/.test(x))
  assert(labels.every(label=>label===labels[0]))
  const list=view.events.find(e=>e.op==='list')
  assert(list,'friend request missing')
  if(!version?.total)assert.deepEqual(list.keys,keyList)
  return {score:labels.length?Number(labels[0].split(' ')[0]):null,labels:watcher.texts,events:events(view)}
}

export async function interleave({values,order,versions={},initial=[],pause=false,repeat=1,observer}){
  const s=table(...initial)
  const writers=values.map((_,i)=>device(s,'ABCDEF'[i],versions[i]))
  s.defer=true
  for(const [i,n] of values.entries())writers[i].send(n,'sync',versions[i]?.total)
  await tick()
  assert.equal(s.pending.length,values.length)
  const snapshots=s.events.filter(e=>e.op==='read').map(e=>e.snapshot)
  assert.equal(snapshots.length,values.length)
  const timeline=[]
  for(const [j,i] of order.entries()) {
    s.release('ABCDEF'[i])
    await tick()
    if(pause&&j===0)await writers[i].expire(1200)
    writers[i].send(0,'suspend',versions[i]?.total)
    await tick()
    assert.equal(writers[i].timers.size,0)
    timeline.push({writer:'ABCDEF'[i],value:values[i],event:'committed, suspended',fields:Object.fromEntries(s.fields)})
  }
  assert.equal(s.pending.length,0)
  s.defer=false
  assert.equal(s.events.filter(e=>e.op==='submit').length,values.length)
  const repeated=[]
  for(let i=0;i<repeat;i++)repeated.push(await spectator(s,observer))
  assert(repeated.every(x=>x.score===repeated[0].score))
  return {values,order,initial,pause,events:events(s),timeline,reader:repeated[0],freshReaders:repeated.length,score:repeated[0].score}
}

export async function verifyCodes(){
  // Derive all footprints from the real handler, not the expected mapping.
  const rows=[]
  const all=new Set()
  for(let n=0;n<=210;n++){
    const s=table(),d=device(s,'A')
    d.send(n);await tick()
    const batch=s.events.find(x=>x.op==='submit').batch
    assert(batch.every(x=>x.value===String(n)))
    const keys=batch.map(e=>e.key)
    assert.equal(new Set(keys).size,keys.length)
    if(n>=125)assert(keys.includes('acr1_s'+n))
    const guardCount=n<25?0:(Math.floor(n/5)%5+1).toString(2).replaceAll('0','').length
    assert.equal(keys.length,n<125?5+guardCount:n===125||n===210?2:1)
    assert.equal(keys.includes(K1),n===125)
    assert.equal(keys.includes(K2),n===210)
    keys.forEach(k=>all.add(k))
    rows.push(keys)
  }
  assert.deepEqual([...all].sort(),keyList.slice().sort())
  const stats={uniqueKeys:all.size,highVsAllLower:0,lowVsOne:0,lowVsTwoDistinct:0,lowVsThreeDistinct:0,maxBaseOverlap:0,minSurvivors:5}
  let witness
  for(let n=1;n<=210;n++){
    const full=(1<<rows[n].length)-1
    const masks=rows.slice(0,n).map(low=>rows[n].reduce((m,k,i)=>low.includes(k)?m|(1<<i):m,0))
    const pop=m=>m.toString(2).replaceAll('0','').length
    const counts=Array.from({length:128},(_,i)=>pop(i))
    for(let i=0;i<n;i++){
      const left=rows[n].filter(k=>!rows[i].includes(k))
      if(n>=125){
        stats.highVsAllLower++
        assert(left.includes('acr1_s'+n))
        continue
      }
      stats.lowVsOne++
      stats.maxBaseOverlap=Math.max(stats.maxBaseOverlap,pop(masks[i]&31))
      assert(left.length>=3)
      for(let j=0;j<i;j++){
        stats.lowVsTwoDistinct++
        const rest=left.filter(k=>!rows[j].includes(k))
        assert(rest.length>=1)
        stats.minSurvivors=Math.min(stats.minSurvivors,rest.length)
        for(let z=0;z<j;z++){
          stats.lowVsThreeDistinct++
          const survivors=full&~(masks[i]|masks[j]|masks[z])
          if(!survivors)throw Error('three stale writes '+[n,i,j,z])
          stats.minSurvivors=Math.min(stats.minSurvivors,counts[survivors])
          if(n===124&&z>1&&!witness){
            for(let w=1;w<z;w++)if((survivors&masks[w])===survivors){
              witness=[n,i,j,z,w]
              break
            }
          }
        }
      }
    }
  }
  assert(witness)
  return {stats,witness,rows}
}
