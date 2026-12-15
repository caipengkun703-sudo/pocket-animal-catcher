import {test} from 'node:test'
import assert from 'node:assert/strict'
import {K1,K2,device,table,tick} from '../scripts/v1530/rank/harness.mjs'
import {keyList,marker} from '../scripts/v1531/expected.mjs'
import {interleave,spectator,verifyCodes} from '../scripts/v1531/checks.mjs'

test('R1 · actual handler writes valid footprints, covers every trio of stale lower values',async()=>{
  const {rows,stats}=await verifyCodes()
  assert.equal(stats.lowVsThreeDistinct,9691375)
  assert.equal(stats.lowVsTwoDistinct,317750)
  assert.equal(stats.minSurvivors,1)
  assert.equal(stats.maxBaseOverlap,2)
  assert.equal(stats.highVsAllLower,14405)
  assert.equal(stats.uniqueKeys,125)
  assert(keyList.every(k=>Buffer.byteLength(k)<=128))
  assert(rows.every((keys,n)=>keys.every(k=>Buffer.byteLength(k+String(n))<=1024)))
})
test('R1 · two and three writers exit before a fresh friend reads the board',async()=>{
  for(const values of [[175,150],[126,125],[176,175],[210,209],[125,100],[100,25],[175,175],[175,150,126],[124,98,95]]){
    const orders=values.length===2?[[0,1],[1,0]]:[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
    for(const order of orders){
      const r=await interleave({values,order,initial:[1]})
      assert.equal(r.score,values[0])
      assert(!r.events.some(e=>e.op==='list'))
    }
  }
})
test('R1 · regression for 124 overwritten by 98, 95 and 119 with all four orders of the high writer',async()=>{
  for(const order of [[0,1,2,3],[1,0,2,3],[1,2,0,3],[1,2,3,0]]){
    const r=await interleave({values:[124,98,95,119],order})
    assert.equal(r.score,124)
  }
})
test('R1 · no lower score can touch a 125+ witness or either previous field',async()=>{
  for(const n of [1,25,100,124,126,175,209]){
    const s=table(0), c=device(s,'A')
    c.send(n);await tick()
    assert.equal(s.fields.get(K1),0)
    assert.equal(s.fields.has(K2),false)
    assert.equal((await spectator(s)).score,n)
  }
})
test('R1 · real equal local score seals a legacy high; a lower device never promotes itself',async()=>{
  for(const n of [100,125,126,175,210]){
    const s=n>125?table(125,n):table(n)
    const c=device(s,'A')
    c.send(n-1);await tick()
    assert.equal(c.writes().length,0)
    c.send(n);await tick()
    assert.equal(c.writes().length,1)
    c.send(n);await tick()
    assert.equal(c.writes().length,1)
    s.fields.set(n>125?K2:K1,1)
    assert.equal((await spectator(s)).score,n)
  }
})
test('R1 · corrupt and duplicate witnesses never cause a fabricated upload or rank',async()=>{
  for(const [k,v] of [['acr1_s175',176],['acr1_s125',210],['acr1_p0',125],['acr1_g0',124],
    ['acr1_p1','01'],['acr1_s211',211],['acr1_g1',0],['acr1_s150',null]]){
    const s=table(0), c=device(s,'A',{hooks:{read:o=>o.success({KVDataList:[{key:k,value:v==null?v:String(v)}]})}})
    c.send(210,'show');await tick()
    assert.equal(c.writes().length,0)
    assert(c.texts.join('').includes('失败'))
    assert(!c.texts.join('').includes(k))
  }
  const dup={key:marker(175),value:'175'}
  const c=device(table(1),'A',{hooks:{read:o=>o.success({KVDataList:[dup,dup]})}})
  c.send(210);await tick();assert.equal(c.writes().length,0)
})
test('R1 · after a lost callback the next authorized attempt can complete, including very late writes',async()=>{
  const s=table(19), d=device(s,'A')
  s.defer=true;d.send(150,'show');await tick();await d.expire(8000)
  assert.match(d.texts.join(''),/网络连接异常/)
  assert.equal(s.pending.length,1)
  s.defer=false;d.send(175,'show');await tick()
  assert(d.texts.includes('175 只'))
  s.release('A');await tick()
  assert.equal((await spectator(s)).score,175)
  assert.equal(d.timers.size,0)
})
test('R1 · rejected write cannot degrade to overwriting a legacy key, authorization suspension cancels reads',async()=>{
  const s=table(25),d=device(s,'A')
  s.defer=true;d.send(124,'show');await tick()
  s.release('A',false);await tick()
  assert.deepEqual([...s.fields],[[K1,25]])
  assert.equal(d.writes().length,1)
  assert.equal(d.timers.size,0)
  let respond
  const delayed=device(s,'later',{hooks:{read:o=>{respond=o.success}}})
  delayed.send(210);await tick();delayed.send(0,'suspend')
  respond({KVDataList:[]});await tick()
  assert.equal(delayed.writes().length,0)
})
test('R1 · rank order, tie competition, own vs local and restricted identity remain separate',async()=>{
  const s=table(19)
  s.fields.set(marker(175),175)
  const d=device(s,'A',{peers:[['first',new Map([[K1,125],[K2,175]])],
    ['third',new Map([[K1,125]])],['third',new Map([[K1,1]])],['broken',new Map([[marker(175),210]])]]})
  d.send(1,'show');await tick()
  assert.deepEqual(d.texts.filter(t=>/^第 \d 名$/.test(t)),['第 1 名','第 1 名','第 3 名'])
  assert(d.texts.includes('已捕捉 1/210'))
  assert(d.texts.includes('我的排名：第1名'))
  assert(!d.texts.includes('broken'))
  assert.equal(d.writes().length,0)
})
test('R1 · at most one read and one batched write per sync, no background polling or friend lookup',async()=>{
  const s=table(),c=device(s,'A')
  for(let n=0;n<=210;n++){c.send(n);await tick();c.send(n);await tick()}
  assert.equal(c.timers.size,0)
  assert.equal(s.fields.size,125)
  assert.equal(c.writes().length,211)
  assert.equal(s.events.filter(e=>e.op==='read').length,422)
  assert(!s.events.some(e=>e.op==='list'||e.op==='identity'))
  assert.equal((await spectator(s)).score,210)
})
