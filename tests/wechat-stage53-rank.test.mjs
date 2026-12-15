import test from 'node:test'
import assert from 'node:assert/strict'
import {keyList,marker} from '../scripts/v1531/expected.mjs'
import {K1,K2,tick,scope,table,device,race} from '../scripts/v1530/rank/harness.mjs'
import {client,samples} from '../scripts/v1530/rank/client.mjs'
import {readFrozenIndex,prepareStage51Content} from '../scripts/v1510/content/index.mjs'
import {gameSession,checkLevel} from '../scripts/v1510/content/replay.mjs'

test('Stage5.3 RANK · 1/100/125/126/175/210 逐步同步，仅上传本机不重复的正式动物，重玩不上分',async()=>{
  const c=client()
  for (const n of samples){
    c.observe(n);c.observe(n);await tick()
    assert.equal(c.score(),n)
    assert.equal(c.shared.fields.get(marker(n)),n)
    if(n>125)assert.equal(c.shared.fields.get(K1),125)
    await c.board.expire(1200)
    assert.equal(c.board.timers.size,0)
    assert.deepEqual(c.saved(),{participating:true,desired:n,carry:'legacy-field'})
    assert.equal(c.messages.at(-1).catalogTotal,210)
    assert.equal(c.messages.at(-1).localCount,n)
    assert.equal(c.messages.at(-1).type,'sync')
    assert(!('reviewDiagnostics' in c.messages.at(-1)))
  }
  assert.equal(c.messages.length,samples.length)
  assert.deepEqual(c.board.writes(),samples.map(n=>[marker(n),n]))
  assert(!c.shared.events.some(e=>['list','identity'].includes(e.op)))
})

test('Stage5.3 RANK · 首次加入核验隐私和关系授权，打开与刷新取榜，拒绝后被动前台不弹窗',async()=>{
  const c=client({n:126,participating:false,need:true,accepted:null})
  c.observe(126);c.rank.open();await tick()
  assert.deepEqual(c.events,[])
  c.rank.participate();c.rank.participate();await tick()
  assert.deepEqual(c.events,['network','privacy','privacy-confirm','privacy','relationship',scope,'domain'])
  assert.deepEqual(c.saved(),{participating:true,desired:126})
  assert.deepEqual(c.board.writes(),[[marker(126),126]])
  assert(!c.shared.fields.has(K1))
  const lists=()=>c.shared.events.filter(e=>e.op==='list').length
  c.model.time+=1199;c.rank.participate();await tick()
  assert.equal(lists(),1)
  c.model.time++;c.rank.participate();await tick()
  assert.equal(lists(),2)
  c.rank.close();c.rank.open();await tick()
  assert.equal(lists(),3)
  c.rank.visibility(false)
  c.model.accepted=false;c.rank.visibility(true);await tick()
  assert.equal(c.rank.state,'denied')
  assert.equal(c.events.filter(e=>e===scope).length,1)
  assert.equal(lists(),3)
  assert(c.saved().participating)
})

test('Stage5.3 RANK · 拒绝隐私或朋友关系不触云端，未响应的网络检查不影响离线第 126 关实际通关',async()=>{
  const refuse=o=>o.fail({errMsg:'deny'})
  for(const overrides of [{requirePrivacyAuthorize:refuse},{authorize:refuse}]){
    const c=client({n:125,participating:false,need:true,accepted:null,overrides})
    c.rank.open();c.rank.participate();await tick()
    assert.equal(c.rank.state,'denied')
    assert.equal(c.saved(),null)
    assert.equal(c.shared.events.length,0)
    c.rank.close();c.observe(126);await tick()
    assert.equal(c.shared.events.length,0)
  }
  let pending
  const c=client({n:125,overrides:{getNetworkType:o=>{pending=o}}})
  c.rank.open();await tick()
  assert.equal(c.rank.state,'loading')
  c.rank.close()
  const entry=(await prepareStage51Content()).entries[125]
  const proof=checkLevel(entry,readFrozenIndex().levels[125],await gameSession([entry]))
  assert.equal(proof.verdict,'win')
  assert.equal(proof.remaining,0)
  pending.success({networkType:'wifi'});await tick()
  assert.deepEqual(c.events,[])
  assert.deepEqual(c.shared.events,[])
})

test('Stage5.3 RANK · 断网期间保留最高成绩提示，重连后仅传真实收藏，连发通知不重复同步',async()=>{
  const c=client({network:'none',desired:210,n:100})
  c.observe(100);await tick()
  c.observe(125);c.observe(126);c.observe(175);await tick()
  assert.equal(c.saved().desired,210)
  assert.equal(c.shared.events.length,0)
  c.reconnect(true);c.reconnect(true);await tick()
  assert.deepEqual(c.board.writes(),[[marker(175),175]])
  c.reconnect(false);await c.board.expire()
  assert.equal(c.shared.events.filter(e=>e.op==='read').length,1)
  c.reconnect(true);await tick()
  assert.equal(c.saved().desired,210)
  assert.deepEqual(c.board.writes(),[[marker(175),175]])
})

test('Stage5.3 RANK · 正式页面隐藏诊断按钮及技术报错，1026 后重查权限，超时旧回调不覆盖新榜',async()=>{
  const callbacks=[]
  const c=client({page:true,participating:false,accepted:null,n:175,
    hooks:{list:(o,d)=>callbacks.push({o,d})},
    overrides:{authorize:o=>o.fail({errno:1026,errMsg:'authorize:fail please go to mp'})}})
  c.frame()
  c.rank.act('open');c.rank.act('read');await tick()
  const forbidden=/查看诊断|诊断|测试成绩|errno|1026|authorize|please go to mp|getFriendCloudStorage/
  assert.doesNotMatch(c.frame().join(''),forbidden)
  assert.equal(c.shared.events.length,0)
  c.rank.act('diagnostics')
  assert(!c.events.includes('modal'))
  c.model.accepted=true;c.rank.act('read');await tick()
  assert.equal(c.events.filter(x=>x==='privacy').length,2)
  assert.equal(callbacks.length,1)
  assert(!('reviewDiagnostics' in c.messages.at(-1)))
  await c.board.expire()
  assert.match(c.board.texts.join(''),/网络连接异常/)
  assert.doesNotMatch(c.board.texts.join(''),forbidden)
  c.rank.act('back');c.rank.act('open');await tick()
  callbacks[1].o.success({data:callbacks[1].d});await tick()
  const actual=[...c.board.texts]
  assert(actual.includes('我的排名：第1名'))
  callbacks[0].o.success({data:[]});await tick()
  assert.deepEqual(c.board.texts,actual)
  assert.doesNotMatch(c.frame().join(''),forbidden)
  assert.equal(c.board.writes().length,1)
})

test('Stage5.3 RANK · 双版本各读各键，旧端只更新旧键，新端兼读双键与保护记录取高，分母及并列不变',async()=>{
  const shared=table(100,175)
  const legacy=client({total:125,n:125,name:'old',shared})
  legacy.rank.open();await tick()
  assert.deepEqual(legacy.board.writes(),[[K1,125]])
  assert(legacy.board.texts.includes('已捕捉 125/125'))
  assert(legacy.board.texts.includes('125 只'))
  assert(!legacy.board.texts.includes('175 只'))
  const expanded=client({n:126,name:'new',shared,peers:[
    ['peer',new Map([[K2,175]])],['other',new Map([[K1,125]])],['peer',new Map([[K1,1]])]]})
  expanded.rank.open();await tick()
  assert.deepEqual(expanded.board.writes(),[])
  assert(expanded.board.texts.includes('已捕捉 126/210'))
  assert(expanded.board.texts.includes('我的排名：第1名'))
  assert.deepEqual(expanded.board.texts.filter(x=>/^第 \d 名$/.test(x)),['第 1 名','第 1 名','第 3 名'])
  assert.deepEqual([...shared.fields],[[K1,125],[K2,175]])
  const ownReads=shared.events.filter(e=>e.op==='read')
  assert.deepEqual(ownReads.map(e=>e.keys),[[K1],keyList])
})

test('Stage5.3 RANK · 不同到达顺序下的分数隔离，旧键 125/100 和扩展键 210/175 均保持高值',async()=>{
  for(const sample of [{high:125,low:100,before:1},{high:210,low:175,before:126}]){
    for(const highFirst of [true,false]){
      const r=await race({...sample,highFirst})
      assert.equal(r.beforeCheck,sample.high)
      assert.equal(r.afterCheck,sample.high)
      assert.equal(r.afterRefresh,sample.high)
      assert.equal(r.events.filter(e=>e.op==='submit').length,2)
    }
  }
})

test('Stage5.3 RANK · 低值延迟到达，刷新前已保留最高值，不从远端捏造收藏',async()=>{
  const r=await race({late:true})
  assert.equal(r.beforeCheck,210)
  assert.equal(r.afterRefresh,210)
  const s=table(125,210),c=device(s,'low')
  c.send(175);await tick()
  s.fields.set(K2,126)
  c.send(175,'show');await tick();await c.expire()
  assert.deepEqual(c.writes(),[])
  assert(c.texts.includes('已捕捉 175/210'))
})

test('Stage5.3 RANK · 前台复查较高值到达，或键缺失、异常、断网，均不补写旧值',async()=>{
  for(const mode of ['later-higher','missing','malformed','timeout','revoked']){
    const s=table(125,126)
    let reads=0,callback
    const c=device(s,'local',{hooks:{read(o,snapshot){
      reads++
      if(mode==='later-higher'&&reads===2)snapshot[1].value='210'
      if(mode==='timeout'&&reads===2)return o.fail({errMsg:'timeout'})
      if(mode==='revoked'&&reads===2){callback=o;return}
      o.success({KVDataList:snapshot})
    }}})
    c.send(175);await tick()
    s.fields.set(K2,mode==='malformed'?211:150)
    if(mode==='missing')s.fields.delete(K2)
    c.send(175,'show');await tick()
    if(mode==='revoked'){
      c.send(0,'suspend');callback.success({KVDataList:[{key:K2,value:'150'}]});await tick()
    }
    assert.equal(reads,2)
    assert.deepEqual(c.writes(),[[marker(175),175]],mode)
    assert.equal(c.timers.size,0,mode)
    assert.equal(s.events.filter(e=>e.op==='list'||e.op==='identity').length,['missing','later-higher'].includes(mode)?2:0)
  }
})

test('Stage5.3 RANK · 补写失败不轮询、不重复写入，下一次主动授权刷新才恢复',async()=>{
  const s=table(125,126),c=device(s,'local')
  c.send(210);await tick()
  s.fields.set(K2,175);s.defer=true
  c.send(210,'show');await tick()
  assert.equal(s.pending.length,1)
  s.release('local',false);await tick()
  await c.expire();await c.expire()
  assert.equal(s.fields.get(K2),175)
  assert.equal(c.writes().length,2)
  assert.equal(c.timers.size,0)
  s.defer=false;c.send(210,'show');await tick()
  assert.equal(s.fields.get(K2),210)
  assert.equal(c.writes().length,3)
  assert(c.texts.includes('210 只'))
})

test('Stage5.3 RANK · 同一设备快速新增收藏无轮询，挂起后无任何延迟请求',async()=>{
  const s=table(125),c=device(s,'local')
  for(const n of [126,175,210]){c.send(n);await tick()}
  assert.deepEqual(c.writes(),[126,175,210].map(n=>[marker(n),n]))
  assert.equal(c.timers.size,0)
  c.send(0,'suspend')
  assert.equal(c.timers.size,0)
  const events=s.events.length
  await c.expire()
  assert.equal(s.events.length,events)
  assert.equal(s.fields.get(K2),210)
})
