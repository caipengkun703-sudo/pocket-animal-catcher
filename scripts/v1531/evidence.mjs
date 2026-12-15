// node scripts/v1531/evidence.mjs <review root>. No network.
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {transform} from 'esbuild'
import assert from 'node:assert/strict'
import {current,device,table,K1,K2,tick,pairs} from '../v1530/rank/harness.mjs'
import {keyList} from './expected.mjs'
import {events,verifyCodes,interleave,spectator} from './checks.mjs'

const root=resolve(process.argv[2])
const sha=b=>createHash('sha256').update(b).digest('hex')
const report=(name,obj)=>writeFileSync(resolve(root,'reports',name+'.json'),JSON.stringify(obj,null,2)+'\n')
const prior=JSON.parse(readFileSync(resolve(root,'reports/legacy-repro.json')))
function fixture(name,hash,total){
  const file=resolve(root,'replay-fixtures',name,'index.js')
  const code=readFileSync(file,'utf8')
  assert.equal(sha(code),hash)
  assert.equal(sha(readFileSync(resolve(file,'../geometry.js'))),'bb26ca5d474f2108ebf6d2295e34a9d3c3b383e6be86fb9cc538b755287f4160')
  return {file,code,total}
}
const old=fixture('v110',prior.subjects.v110,125)
const base=fixture('stage53',prior.subjects.stage53,210)
const release={code:(await transform(current,{target:'es2018',format:'iife',treeShaking:true,define:{__RANK_RELEASE__:'true'},minify:true,charset:'utf8'})).code}
const meta={at:new Date().toISOString(),node:process.version,scope:'Isolated VM, generated test records, deterministic callback ordering. No real identity, network or WeChat service.',sha256:{...prior.subjects,r1:sha(current),r1Min:sha(release.code)},keyList}
const codes=await verifyCodes()
report('footprints',{...meta,...codes})
const cases=[],more=[],gaps=[],special=[]
for(const {kind,label,after} of prior.cases){
  const highFirst=label!=='lowFirst', high=after.high, low=after.low
  const versions=kind==='legacy high'?{0:old}:kind==='legacy low'?{1:old}:{}
  const x=await interleave({values:[high,low],versions,order:highFirst?[0,1]:[1,0],pause:label==='lateLow',
    initial:high>125?[125,after.before]:[after.before]})
  assert.equal(x.score,high)
  const read=await spectator(table(x.timeline[1].fields[K1],x.timeline[1].fields[K2]),old)
  // Old code asks only for K1. Keep the observation separate from R1.
  cases.push({kind,label,baselineAtCheck:after.afterCheck,baselineAfterRefresh:after.afterRefresh,...x,oldReader:read})
  console.log(kind,label,'baseline',after.afterCheck,'R1',x.score,'V110',read.score)
}
assert.equal(cases.length,12)
assert.equal(cases.filter(t=>t.baselineAtCheck!==t.score).length,5)
const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
for(const [values,legacy] of [
  [[175,150]],[[126,125],true],[[176,175]],[[210,209]],[[175,175]],[[124,100]],
  [[175,150,126]],[[125,100,99]],[[124,98,95]],[[210,175,209]],[[126,125,100]],
  [[175,125,100],true]
]){
  for(const order of (values.length===3?orders:[[0,1],[1,0]])){
    const versions=Object.fromEntries(values.map((n,i)=>[i,legacy&&n<=125?old:release]))
    const x=await interleave({values,order,versions,observer:release,initial:[1],repeat:values[0]===175&&values.length===2&&order[0]===0?20:1})
    assert.equal(x.score,values[0])
    more.push({...x,writers:values.map((_,i)=>versions[i]===old?'V110':'R1min')})
  }
}
// An unmodified client writes its own old key over and over while R1 is gone.
{
  const s=table(1)
  device(s,'high').send(175);await tick()
  const sequence=[]
  for(const n of [2,19,25,50,100,124,125]){
    device(s,'v110-'+n,old).send(n,'sync',125);await tick()
    const r=await spectator(s)
    assert.equal(r.score,175)
    assert.equal(s.fields.get(K1),n)
    sequence.push({n,r})
  }
  special.push({name:'old keeps writing',events:events(s),sequence})
}
for(const kind of ['write-timeout','lost-callback','read-offline','quota-failure','partial-fail','retry-same']){
  const s=table(1)
  let once=true
  const hooks={
    read(o,snapshot){
      if(kind==='read-offline'&&once){once=false;return o.fail({errMsg:'offline'})}
      o.success({KVDataList:snapshot})
    },
    write(o,batch){
      if(once){
        once=false
        if(kind==='partial-fail'){
          s.fields.set(batch[0].key,Number(batch[0].value))
          return o.fail({errMsg:'partial failure'})
        }
        if(kind==='quota-failure')return o.fail({errMsg:'storage limit'})
        if(kind==='write-timeout'||kind==='lost-callback'){
          s.pending.push({name:'A',finish:()=>{for(const k of batch)s.fields.set(k.key,Number(k.value));o.success({})}})
          return
        }
      }
      for(const k of batch)s.fields.set(k.key,Number(k.value))
      o.success({})
    }}
  const a=device(s,'A',{hooks})
  const n=kind==='partial-fail'?124:150
  a.send(n,'show');await tick();await a.expire(8000)
  const first=[...a.texts]
  if(kind!=='retry-same')assert(first.some(t=>/失败|异常/.test(t)))
  const target=kind==='write-timeout'?175:n
  a.send(target,'show');await tick()
  if(kind==='write-timeout'){s.release('A');await tick()}
  for(let i=0;i<3;i++){a.send(target,'show');await tick()}
  assert.equal(a.writes().length,['read-offline','retry-same'].includes(kind)?1:2)
  assert(!a.timers.size)
  const view=await spectator(s)
  assert.equal(view.score,target)
  special.push({name:kind,first,target,reader:view,events:events(s),final:Object.fromEntries(s.fields)})
}
{
  const four=await interleave({values:[124,98,95,119],order:[0,1,2,3]})
  assert.equal(four.score,124)
  special.push({name:'former four-device counterexample',...four})
}
for(const [name,values,versions,expected] of [

  ['exhaustive witness',codes.witness,{},codes.witness[1]],
  ['two unchanged V110 writers',[125,100],{0:old,1:old},100],
  ['two unchanged Stage53 writers',[175,150],{0:base,1:base},150],
]){
  const r=await interleave({values,order:values.map((_,i)=>i),versions,initial:[1]})
  assert.equal(r.score,expected)
  assert(r.score<values[0])
  gaps.push({name,...r})
}
for(const [n,version] of [[100,old],[175,base]]){
  const s=table(19,126)
  if(n===100)s.fields.delete(K2)
  device(s,'new').send(n);await tick()
  const a=await spectator(s), b=await spectator(s,version)
  assert.equal(a.score,n)
  assert.equal(b.score,n===100?19:126)
  gaps.push({name:'old reader visibility',n,events:events(s),r1:a,prior:b})
}
console.log('matched',cases.length,'permutations',more.length,'recovery/legacy',special.length,'known boundaries',gaps.length)
report('timelines',{...meta,cases,more,special,gaps})
// Synthetic sizes and CPU only, not WeChat transport, server limits or latency.
const full=table(),d=device(full,'sequential')
for(let i=0;i<=210;i++){d.send(i);await tick()}
assert.equal(full.fields.size,keyList.length)
const result=await spectator(full);assert.equal(result.score,210)
const sizes=[]
for(const [kind,store,keys,domain] of [
  ['stage53',table(125,175),[K1,K2],base],
  ['sparse',table(125),keyList,release],
  ['dense',full,keyList,release]]){
  for(const count of [50,300]){
    const peers=Array.from({length:count},(_,i)=>['friend-'+i,store.fields])
    const body=JSON.stringify(peers.map(([openid,fields])=>({openid,nickname:openid,KVDataList:pairs(fields,keys)})))
    const s=table(125,210)
    const board=device(s,'benchmark',{...domain,peers})
    const times=[]
    for(let i=0;i<23;i++){
      const start=performance.now()
      board.send(19,'show');await tick()
      if(i>=3)times.push(performance.now()-start)
    }
    assert(board.texts.some(t=>t==='210 只'))
    const sorted=times.slice().sort((a,b)=>a-b)
    sizes.push({kind,count,keys:keys.length,requestKeyListBytes:Buffer.byteLength(JSON.stringify(keys)),fieldsPerPeer:store.fields.size,
      peerJSONBytes:Buffer.byteLength(body),localMs:times,p50:sorted[9],p95:sorted[18]})
  }
}
report('rank-cost',{...meta,fullSweep:events(full),sizes})
console.table(sizes.map(({localMs,...s})=>s))
