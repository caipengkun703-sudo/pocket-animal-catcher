import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {readOfficialEntries} from '../scripts/v0300/stage2-content.mjs'
import {readLegacyIndex,prepareStage51Content,readFrozenIndex,readStage51Proof} from '../scripts/v1510/content/index.mjs'

// No external account, API, shared test slot, generated directory or active Git worktree is needed.
const archive=readFileSync(new URL('../scripts/v1530/save/legacy-saves.json.gz',import.meta.url))
const sha=data=>createHash('sha256').update(data).digest('hex')
const {source,checkpoints}=JSON.parse(gunzipSync(archive))
assert.equal(source.commit,'62bc7a249acd309f53a739cc5adc490fd402ef33')
assert.equal(source.steps,6013)
assert.equal(sha(JSON.stringify({source,checkpoints})), '482191da93c0209cafe4257c1f3229f2b371591b6d1c64bd093ee3d30e038bde')
const modules=['operations-session','operations-save','content-save','platform','haptics','friend-ranking','ranking-probe','capture-practice']
const buildResult=await build({
  stdin:{contents:modules.map(m=>'export * from "./'+m+'.ts"').join(';'),
    resolveDir:fileURLToPath(new URL('../wechat-minigame/src/',import.meta.url))},
  bundle:true,platform:'node',format:'esm',write:false
})
const {OperationsSession,SaveJournal,OPERATIONS_KEY,CONTENT_PREFIX,CONTENT_READY,
  contentJournal,wxStorage,HapticService,FriendRanking,formalScore,CapturePractice}=await import(
  'data:text/javascript;base64,'+Buffer.from(buildResult.outputFiles[0].contents).toString('base64'))
const primary=CONTENT_PREFIX+OPERATIONS_KEY
const {entries}=await prepareStage51Content(),frozen=readFrozenIndex().levels,legacy=readLegacyIndex()
const legacyFingerprints=Object.fromEntries(legacy.map(a=>[a.levelId,a.fingerprint]))
const prefix='animal-catcher.wechat.'
const pass=r=>assert.equal(r.ok,true,r.message)
const isolated=(memory,onChange=()=>{})=>wxStorage({
  getStorageSync:key=>memory.get(key)??'',
  setStorageSync:(key,val)=>{assert(key.startsWith(CONTENT_PREFIX));memory.set(key,val);onChange(key)},
  removeStorageSync:key=>{assert(key.startsWith(CONTENT_PREFIX));memory.delete(key);onChange(key)}
})
const options={content210:true,catalogAnimals:entries,legacyFingerprints}
const migrate=(store,time)=>new OperationsSession(entries,store,{...options,now:()=>time})
const mustBlock=(s,data,before)=>{
  assert.equal(s.recoveryRequired,true)
  assert.match(s.notice,/保留存档/)
  assert.equal(s.start(entries[0].levelId).ok,false)
  assert.equal(s.resume().ok,false)
  assert.equal(s.claimMilestone('domestic-5').ok,false)
  assert.deepEqual(data,before)
}
function sample(key){
  const {time,storage,sha256}=checkpoints[key]
  assert.equal(sha(JSON.stringify(storage)),sha256)
  // Back up the entire old namespace including pointers, chunks, preferences and previous slots.
  const backup=new Map(storage),data=new Map(backup),store=isolated(data)
  const before=new SaveJournal(isolated(backup),true).read()
  assert(before)
  const verify=()=>{
    const retained=[...data].filter(([k])=>!k.startsWith(CONTENT_PREFIX))
    assert.equal(sha(JSON.stringify(retained)),sha256)
  }
  return {time,backup,data,store,before,verify}
}
function sameProgress(before,store){
  const after=contentJournal(store).read()
  assert.equal(after.source210,'v2-'+sha(JSON.stringify(before)))
  assert.equal(store.get(CONTENT_READY),after.source210)
  assert.deepEqual(after.player,before.player)
  assert.deepEqual(after.settlements,before.settlements)
  assert.deepEqual(after.reviveAds,before.reviveAds)
  assert.deepEqual(after.legacyCollected,before.legacyCollected)
  assert.deepEqual(after.legacyCompleted,before.legacyCompleted)
  for(const key of ['inventory','ledger','sessions','activeSessionId','ads','adDays','milestones','migration','signIn','badges']){
    assert.deepEqual(after.economy[key],before.economy[key],key)
  }
}

for(const n of [1,25,50,100,125])test('SAVE-001 · V1.1.0 逐关实算 '+n+' 关旧档，三次重启后记录不变并开放第 '+(n+1)+' 关',()=>{
  const {time,data,before,verify}=sample('won-'+n)
  let markers=0
  const store=isolated(data,k=>{if(k===CONTENT_READY)markers++})
  assert.equal(Object.keys(before.settlements).length,n)
  assert.equal(before.economy.ledger.filter(row=>row.kind==='settlement'&&row.status==='won').length,n)
  const animalIds=legacy.slice(0,n).map(a=>a.animalId)
  for(let boot=0;boot<=3;boot++){
    const s=migrate(store,time+boot*1000)
    assert.equal(s.recoveryRequired,false,s.notice)
    assert.equal(new CapturePractice(store,()=>{},()=>'',Date.now).shouldOffer(s.hasFormalProgress),false)
    assert.deepEqual(s.stats.completed,legacy.slice(0,n).map(a=>a.levelId))
    assert.deepEqual(s.stats.collected,animalIds)
    assert.equal(formalScore(s.stats.collected,entries),n)
    for(const a of entries.slice(0,n))assert.equal(before.player.unlocked[a.animalId].levelId,a.levelId)
    assert.deepEqual(entries.filter(a=>s.isUnlocked(a.levelId)),entries.slice(0,n+1))
    assert.equal(s.getEnergy().value,before.economy.energy.value)
    assert.equal(s.start(entries[n+1].levelId).ok,false)
    sameProgress(before,store)
    verify()
  }
  assert.equal(markers,1)
  const s=migrate(store,time+4000)
  pass(s.start(entries[n].levelId))
  assert.equal(s.entry.animalId,entries[n].animalId)
  assert.equal(s.entry.fingerprint,frozen[n].fingerprint)
  verify()
})
test('SAVE-001 · 第26关主动退出后的体力时钟、道具、设置、好友参与与历史目标分数',()=>{
  const {time,before,store,verify}=sample('spent-25')
  assert.equal(before.economy.energy.value,4)
  assert.equal(before.economy.energy.anchor,time)
  for(const elapsed of [0,182000,599999,600000,1200000]){
    const s=migrate(store,time+elapsed)
    assert.equal(s.recoveryRequired,false)
    const e=s.getEnergy()
    assert.equal(e.value,elapsed<600000?4:5)
    if(elapsed<600000)assert.equal(e.remainingMs,600000-elapsed)
    assert.deepEqual(s.stats.inventory,{undo:3,extra:2,grab:3,net:3})
    assert.equal(s.economy.ledger.filter(r=>r.kind==='tool-use').length,1)
    assert.equal(s.economy.ledger.filter(r=>r.kind==='settlement'&&r.energy<0).length,1)
    const haptic=new HapticService({},store)
    assert.equal(haptic.enabled,false)
    assert.equal(store.get(prefix+'preferences.music.v1'),'off')
    assert.equal(store.get(prefix+'preferences.sound.v1'),'on')
    assert.equal(store.get(prefix+'capture-practice.v1'),'skipped')
    const rank=new FriendRanking({},store,()=>formalScore(s.stats.collected,entries),()=>{},()=>time,false,210)
    assert.equal(rank.opted,true)
    assert.equal(rank.historical,25)
    assert.equal(rank.desired,25)
    sameProgress(before,store)
    verify()
  }
})
test('SAVE-001 · 旧版第101关进行中断开，按旧棋盘恢复并通过，重玩进入新版',async()=>{
  const {time,store,before,verify}=sample('active-101')
  const a=legacy[100],v=before.economy.sessions[before.economy.activeSessionId]
  assert.equal(v.revision,11)
  const s=migrate(store,time+500)
  assert.equal(s.resumeLevelId,a.levelId)
  pass(s.resume())
  assert.deepEqual(s.challenge,v)
  assert.equal(s.entry.fingerprint,a.fingerprint)
  const old=(await readOfficialEntries())[100]
  for(const c of old.proof.path.slice(v.revision))pass(s.pick(c))
  assert.equal(s.outcome,'win')
  assert.equal(s.firstCatch,true)
  const done=contentJournal(store).read()
  assert.equal(done.player.completed[a.levelId].version,a.version)
  const retry=migrate(store,time+1000)
  pass(retry.start(a.levelId))
  assert.equal(retry.entry.fingerprint,frozen[100].fingerprint)
  assert.notEqual(retry.entry.fingerprint,a.fingerprint)
  for(const c of readStage51Proof(frozen[100]).path)pass(retry.pick(c))
  assert.equal(retry.outcome,'win')
  assert.equal(retry.firstCatch,false)
  assert.equal(retry.stats.collected.length,101)
  assert.deepEqual(contentJournal(store).read().player,done.player)
  verify()
})
test('SAVE-001 · 迁移写入边界逐次中断，恢复旧版生成的多分块模拟档不会二次扣发',t=>{
  const {time,backup,before}=sample('replay-125')
  const main=JSON.parse(backup.get(OPERATIONS_KEY))
  assert.equal(main.type,'wx-chunks')
  assert(main.count>=2)
  const images=[new Map(backup)],data=new Map(backup)
  const session=migrate(isolated(data,()=>images.push(new Map(data))),time)
  assert.equal(session.recoveryRequired,false)
  assert(images.length>8)
  for(const [i,image] of images.entries()){
    const store=isolated(image)
    const restored=migrate(store,time+1000)
    assert.equal(restored.recoveryRequired,false,'write boundary '+i)
    assert.deepEqual(restored.challenge,before.economy.sessions[before.economy.activeSessionId])
    sameProgress(before,store)
    for(const [k,v] of backup)assert.equal(image.get(k),v,k)
  }
  t.diagnostic('restart points='+images.length+', parts='+main.count)
})
test('SAVE-001 · 主分块损坏回读上一份，主备失效只读保护，备份还原后可继续',()=>{
  const {data,time,backup,before}=sample('replay-125')
  const hurt=key=>{
    const {bank,count}=JSON.parse(data.get(key))
    assert(count>=2)
    data.set(OPERATIONS_KEY+'.'+bank+'.0','truncated')
  }
  hurt(OPERATIONS_KEY)
  const recoverable=new Map(data),s=migrate(isolated(recoverable),time)
  assert.equal(s.recoveryRequired,false)
  assert.match(s.notice,/恢复进度/)
  assert.equal(s.challenge.revision,before.economy.sessions[before.economy.activeSessionId].revision-1)
  hurt(OPERATIONS_KEY+'.previous')
  const saved=new Map(data)
  mustBlock(migrate(isolated(data),time),data,saved)
  const recovered=migrate(isolated(new Map(backup)),time)
  assert.equal(recovered.recoveryRequired,false)
  assert.deepEqual(recovered.challenge,before.economy.sessions[before.economy.activeSessionId])
})
test('SAVE-001 · 容量不足中途写入失败，保留旧记录并在恢复空间后继续',()=>{
  const {data,time,before,store,verify}=sample('replay-125')
  const quota={...store,set:(key,value)=>{
    if(key===primary)throw Error('simulated storage full')
    store.set(key,value)
  }}
  const failed=migrate(quota,time)
  assert.equal(failed.recoveryRequired,true)
  assert.equal(data.has(CONTENT_READY),false)
  verify()
  const recovered=migrate(store,time+10)
  assert.equal(recovered.recoveryRequired,false)
  sameProgress(before,store)
  verify()
})
for(const key of ['rollback-restart','rollback-won-26'])test('SAVE-001 · 降级分叉 '+key+'，阻止静默合并并从完整副本验证恢复',()=>{
  const {time,data,store,verify}=sample('spent-25')
  const s=migrate(store,time+500)
  pass(s.start(entries[25].levelId))
  pass(s.pick(readStage51Proof(frozen[25]).path[0]))
  pass(s.exitChallenge())
  assert.equal(s.getEnergy().value,3)
  verify()
  const newer=new Map(data)
  const rolled=sample(key)
  for(const [k,v] of rolled.backup)data.set(k,v)
  const fork=new Map(data)
  for(let i=1;i<=2;i++)mustBlock(migrate(store,time+2000*i),data,fork)
  assert.equal(Object.keys(new SaveJournal(store,true).read().player.completed).length,key==='rollback-restart'?25:26)
  assert.equal(Object.keys(contentJournal(store).read().player.completed).length,25)
  assert.equal(contentJournal(store).read().economy.energy.value,3)
  const restored=migrate(isolated(newer),time+5000)
  assert.equal(restored.recoveryRequired,false)
  assert.equal(restored.getEnergy().value,3)
  assert.equal(restored.stats.completed.length,25)
  assert.deepEqual(data,fork)
})
test('SAVE-001 · 后段旧局出现读取故障时不切换成其他档，恢复后仍能读出第25步和撤回历史',()=>{
  const {time,data,store,before,verify}=sample('active-101-later')
  for(const failed of [OPERATIONS_KEY,OPERATIONS_KEY+'.previous',CONTENT_READY,primary]){
    const temp={...store,get:key=>{if(key===failed)throw Error('simulated IO error');return store.get(key)}}
    const original=new Map(data)
    mustBlock(migrate(temp,time),data,original)
  }
  const s=migrate(store,time)
  pass(s.resume())
  assert.equal(s.challenge.revision,25)
  const original=before.economy.sessions[before.economy.activeSessionId]
  assert.deepEqual(s.challenge.history,original.history)
  assert(original.history.length>0)
  pass(s.tool('undo'))
  assert.deepEqual(s.runtime,original.history.at(-1))
  assert.equal(s.stats.inventory.undo,2)
  const again=migrate(store,time+20)
  pass(again.resume())
  assert.equal(again.stats.inventory.undo,2)
  assert.deepEqual(again.runtime,s.runtime)
  verify()
})
test('SAVE-001 · 新版结算备份保留第 126 只，主备同时损坏禁止退回 125 只',()=>{
  const {time,data,store,verify}=sample('won-125')
  const s=migrate(store,time)
  pass(s.start(entries[125].levelId))
  for(const c of readStage51Proof(frozen[125]).path)pass(s.pick(c))
  assert.equal(s.outcome,'win')
  assert.equal(s.stats.collected.length,126)
  const saved=new Map(data)
  data.set(primary,'not JSON')
  const partial=migrate(isolated(new Map(data)),time+2000)
  assert.equal(partial.recoveryRequired,false)
  assert.match(partial.notice,/恢复进度/)
  assert.equal(partial.stats.collected.length,126)
  assert.equal(partial.isUnlocked(entries[126].levelId),true)
  data.set(primary+'.previous','not JSON')
  const damaged=new Map(data)
  mustBlock(migrate(store,time+5000),data,damaged)
  assert.equal(migrate(isolated(saved),time+5000).stats.collected.length,126)
  verify()
})
test('SAVE-001 · 部分收藏和历史最高记录分离，迁移不得用本地较低计数覆盖排行或跳关',()=>{
  const {time,backup}=sample('spent-25')
  // An isolated alternate device image. These preference values are test inputs, not grants.
  const altered=new Map(backup)
  const key=prefix+'friend-ranking.v1'
  altered.set(key,JSON.stringify({participating:true,desired:125}))
  const store=isolated(altered)
  const s=migrate(store,time)
  assert.equal(s.stats.collected.length,25)
  const rank=new FriendRanking({},store,()=>formalScore(s.stats.collected,entries),()=>{},()=>time,false,210)
  rank.visibility(false)
  assert.equal(rank.opted,true)
  assert.equal(rank.historical,125)
  assert.equal(formalScore(s.stats.collected,entries),25)
  assert.equal(s.isUnlocked(entries[25].levelId),true)
  assert.equal(s.isUnlocked(entries[26].levelId),false)
  assert.equal(s.isUnlocked(entries[125].levelId),false)
  assert.deepEqual(JSON.parse(store.get(key)),{participating:true,desired:125})
})
