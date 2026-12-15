import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {canonical} from '../packages/analysis/index.mjs'
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs'
import {readOfficialEntries} from '../scripts/v0300/stage2-content.mjs'
import {readLegacyIndex,readFrozenIndex,prepareStage51Content,readStage51Proof} from '../scripts/v1510/content/index.mjs'

const bundle=await build({stdin:{contents:['operations-session','operations-save','content-save','save-digest','session','capture-practice'].map(m=>'export * from "./'+m+'.ts"').join(';'),
  resolveDir:fileURLToPath(new URL('../wechat-minigame/src/',import.meta.url))},bundle:true,platform:'node',format:'esm',write:false})
const {OperationsSession,SaveJournal,SAVE_KEY,OPERATIONS_KEY:oldKey,CONTENT_READY,CONTENT_PREFIX,
       canonicalBoard,saveDigest,contentJournal,CapturePractice,practiceFlag}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const meta=readLegacyIndex()
const old=(await readOfficialEntries()).map((e,i)=>({...e,...meta[i]}))
const {entries}=await prepareStage51Content()
const expected=readFrozenIndex().levels
const legacyFingerprints=Object.fromEntries(meta.map(a=>[a.levelId,a.fingerprint]))
const targetKey=CONTENT_PREFIX+oldKey, stamp=Date.UTC(2026,11,15,1),now=()=>stamp,when=new Date(stamp).toISOString()
const previous=store=>new OperationsSession(old,store,{catalogAnimals:old,now})
const open=(store,patch={})=>new OperationsSession(entries,store,{content210:true,legacyFingerprints,catalogAnimals:entries,now,...patch})
const pass=result=>assert.equal(result.ok,true,result.message)
const unchanged=(before,store)=>{for(const [k,v] of before)assert.equal(store.get(k),v,k)}
function seed(n=0){
  const s=new Map()
  previous(s)
  const save=JSON.parse(s.get(oldKey))
  for(const a of old.slice(0,n)){
    save.player.completed[a.levelId]={animalId:a.animalId,version:a.version,firstAt:when,usedTools:false}
    save.player.unlocked[a.animalId]={levelId:a.levelId,firstAt:when}
  }
  save.olderExtension={intact:true}
  s.set(oldKey,JSON.stringify(save))
  return s
}
function checkBlocked(session){
  assert.equal(session.recoveryRequired,true)
  assert.equal(session.start(entries[0].levelId).ok,false)
  assert.equal(session.resume().ok,false)
  assert.equal(session.claimMilestone('domestic-5').ok,false)
  assert.match(session.notice,/保留存档/)
}
const win=(s,path)=>{for(const c of path)pass(s.pick(c));assert.equal(s.outcome,'win')}

test('Stage5.1 · 125 份历史快照与 210 份当前关卡的同步校验同源，涵盖分块及多字节字符',()=>{
  for(const a of [...old,...entries]){
    assert.equal(canonicalBoard(a.level),canonical(a.level))
    assert.equal(saveDigest(canonicalBoard(a.level)),a.fingerprint)
  }
  for(const t of ['','abc','a'.repeat(55),'a'.repeat(56),'a'.repeat(64),'存档𠀀'.repeat(50000)]){
    assert.equal(saveDigest(t),createHash('sha256').update(t).digest('hex'))
  }
})
test('Stage5.1 · 新玩家隔离写入 0/210，体验关与第一关正常开放',()=>{
  const store=new Map(),s=open(store)
  assert.equal(s.recoveryRequired,false)
  assert.deepEqual(s.stats.completed,[])
  assert.deepEqual(s.stats.collected,[])
  assert.equal(new CapturePractice(store,()=>{},()=>'',now).shouldOffer(s.hasFormalProgress),true)
  assert.deepEqual(entries.filter(a=>s.isUnlocked(a.levelId)),[entries[0]])
  pass(s.start(entries[0].levelId))
  assert.equal(s.entry.fingerprint,entries[0].fingerprint)
  assert.ok([...store.keys()].every(k=>k.startsWith(CONTENT_PREFIX)))
})
for(const n of [1,25,50,100,124,125])test('Stage5.1 · 旧 '+n+' 关可重玩且下一关可进入，多次打开保持全部记录',()=>{
  const source=seed(n),before=new Map(source),oldPlayer=JSON.parse(source.get(oldKey)).player
  for(let i=0;i<3;i++){
    const s=open(source)
    assert.equal(s.recoveryRequired,false,s.notice)
    assert.deepEqual(s.stats.completed,old.slice(0,n).map(e=>e.levelId))
    assert.deepEqual(s.stats.collected,old.slice(0,n).map(e=>e.animalId))
    assert.deepEqual(entries.filter(a=>s.isUnlocked(a.levelId)),entries.slice(0,n+1))
    assert.equal(new CapturePractice(source,()=>{},()=>'',now).shouldOffer(s.hasFormalProgress),false)
    const raw=contentJournal(source).read()
    assert.deepEqual(raw.player,oldPlayer)
    assert.deepEqual(raw.olderExtension,{intact:true})
    assert.equal(s.start(entries[n+1].levelId).ok,false)
    pass(s.start(entries[n].levelId))
    assert.equal(s.entry.fingerprint,entries[n].fingerprint)
    pass(s.exitChallenge())
    unchanged(before,source)
  }
})
test('Stage5.1 · 非连续旧记录与部分图鉴按稳定 ID 映射，前置未齐不跳关',()=>{
  const source=seed(1),raw=JSON.parse(source.get(oldKey)),a=old[124],b=old[101]
  raw.player.completed[a.levelId]={animalId:a.animalId,version:a.version,firstAt:when}
  for(const x of [a,b])raw.player.unlocked[x.animalId]={levelId:x.levelId,firstAt:when}
  source.set(oldKey,JSON.stringify(raw))
  const s=open(source)
  assert.deepEqual(s.stats.collected,[old[0].animalId,a.animalId,b.animalId])
  assert.equal(s.isUnlocked(a.levelId),true)
  assert.equal(s.isUnlocked(entries[125].levelId),false)
  assert.equal(s.start(entries[125].levelId).ok,false)
  pass(s.start(a.levelId))
})
test('Stage5.1 · V1.1.0 已扣体力与剩余间隔、道具消耗、历史结算、排行参与最高分和设置保留',()=>{
  const store=seed(5),v=previous(store)
  pass(v.start(old[5].levelId));pass(v.tool('extra'));pass(v.exitChallenge())
  assert.equal(v.economy.energy.value,4)
  for(const [k,value] of Object.entries({
    'preferences.sound.v1':'off','preferences.music.v1':'on','preferences.haptics.v1':'off',
    'friend-ranking.v1':JSON.stringify({participating:true,desired:110}),'other.retained':'custom'
  }))store.set('animal-catcher.wechat.'+k,value)
  store.set(practiceFlag,'skipped')
  const before=new Map(store),saved=new SaveJournal(store).read()
  for(const t of [1,2,3]){
    const session=open(store,{now:()=>stamp+t*60000})
    assert.equal(session.recoveryRequired,false)
    assert.equal(session.getEnergy().remainingMs,(10-t)*60000)
    const after=contentJournal(store).read()
    assert.deepEqual(after.economy.ledger,saved.economy.ledger)
    assert.deepEqual(after.economy.energy,saved.economy.energy)
    assert.deepEqual(after.economy.inventory,saved.economy.inventory)
    assert.deepEqual(after.settlements,saved.settlements)
    unchanged(before,store)
  }
  assert.equal(open(store,{now:()=>stamp+600000}).getEnergy().value,5)
})
test('Stage5.1 · 第125关进行中切换版本，原棋盘及撤回历史可继续，胜利结算后进入126关，重玩走新版',()=>{
  const store=seed(124),v=previous(store),last=old[124]
  pass(v.start(last.levelId));pass(v.pick(last.proof.path[0]))
  const before=new Map(store),active=structuredClone(v.challenge)
  const first=open(store);pass(first.resume())
  assert.deepEqual(first.challenge,active)
  assert.deepEqual(first.entry.level,last.level)
  assert.equal(first.entry.fingerprint,last.fingerprint)
  const recovered=open(store);pass(recovered.resume())
  win(recovered,last.proof.path.slice(1))
  assert.equal(recovered.firstCatch,true)
  assert.equal(recovered.stats.collected.length,125)
  const completed=contentJournal(store).read()
  assert.equal(completed.player.completed[last.levelId].version,last.version)
  assert.equal(completed.settlements[active.id].status,'won')
  assert.equal(completed.settlements[active.id].energyCharged,0)
  const next=open(store)
  pass(next.start(entries[125].levelId))
  assert.equal(next.entry.animalId,entries[125].animalId)
  pass(next.exitChallenge())
  pass(next.start(last.levelId));assert.equal(next.entry.fingerprint,entries[124].fingerprint)
  win(next,readStage51Proof(expected[124]).path)
  assert.equal(next.firstCatch,false)
  assert.equal(next.stats.collected.length,125)
  assert.deepEqual(contentJournal(store).read().player,completed.player)
  unchanged(before,store)
})
test('Stage5.1 · 升级前进行中的付费关退出仅扣一次，旧版重启仍可恢复原局',()=>{
  const store=seed(5),oldSession=previous(store)
  pass(oldSession.start(old[5].levelId));pass(oldSession.pick(old[5].proof.path[0]))
  const before=new Map(store),session=open(store)
  pass(session.resume());pass(session.exitChallenge());pass(session.exitChallenge())
  const again=open(store)
  assert.equal(again.getEnergy().value,4)
  assert.equal(again.economy.ledger.filter(r=>r.kind==='settlement').length,1)
  unchanged(before,store)
  const rollback=previous(store)
  pass(rollback.resume());assert.deepEqual(rollback.runtime,oldSession.runtime)
  pass(rollback.exitChallenge())
  const conflict=new Map(store);checkBlocked(open(store));assert.deepEqual(store,conflict)
})
test('Stage5.1 · 旧关待救援及救援后重入均保留原局，放弃失败重复结算只扣一次',async()=>{
  const store=seed(5),oldSession=previous(store)
  pass(oldSession.start(old[5].levelId))
  for(let n=0;n<100&&oldSession.outcome==='play';n++)pass(oldSession.pick(oldSession.firstLegalColumn()))
  assert.equal(oldSession.rescuePending,true)
  const before=new Map(store),s=open(store),id=oldSession.challenge.id
  pass(s.resume())
  assert.deepEqual(s.challenge,oldSession.challenge)
  assert.ok(s.presentation().rescue.available)
  const declined=open(new Map(store))
  pass(declined.resume());pass(declined.abandonRescue(id));pass(declined.abandonRescue(id))
  assert.equal(declined.getEnergy().value,4)
  assert.equal(declined.economy.ledger.filter(e=>e.kind==='settlement').length,1)
  // No adapter or network. Feed a synthetic receipt to the isolated in-memory reducer.
  const receipt='restore-rescue'
  for(const action of [
    {type:'ad-begin',id:receipt,sessionId:id,scene:'revive',provider:'platform'},
    {type:'ad-state',id:receipt,state:'playing'},
    {type:'ad-state',id:receipt,state:'completed'},
    {type:'ad-claim',id:receipt}
  ])await s.adStore.dispatch(action)
  assert.equal(s.challenge.status,'revived')
  assert.equal(s.runtime.rescueSlots.filter(Boolean).length,2)
  const r=open(store);pass(r.resume())
  assert.deepEqual(r.challenge,s.challenge)
  assert.equal(r.entry.fingerprint,old[5].fingerprint)
  assert.equal(r.economy.ledger.filter(e=>e.kind==='revive').length,1)
  unchanged(before,store)
})
test('Stage5.1 · 离线构造完播回执只补发一次，非完播与测试广告不补发',async()=>{
  const store=seed(5),oldSession=new OperationsSession(old,store,{now,config:DEFAULT_CONFIG})
  for(const id of ['paid','stopped','test-only']){
    await oldSession.adStore.dispatch({type:'ad-begin',scene:'net',provider:id==='test-only'?'simulated':'platform',id})
    await oldSession.adStore.dispatch({type:'ad-state',id,state:'playing'})
  }
  await oldSession.adStore.dispatch({type:'ad-state',id:'paid',state:'completed'})
  await oldSession.adStore.dispatch({type:'ad-state',id:'test-only',state:'completed'})
  const before=new Map(store)
  for(let i=0;i<3;i++){
    const s=open(store)
    assert.equal(s.stats.inventory.net,oldSession.stats.inventory.net+1)
    assert.equal(s.economy.ads.paid.claimed,true)
    assert.equal(s.economy.ads.stopped.claimed,false)
    assert.equal(s.economy.ads['test-only'].claimed,false)
    assert.equal(s.economy.ads.stopped.state,'closed')
    unchanged(before,store)
  }
})
test('Stage5.1 · 主档损坏时使用有效备份，两代均损坏、迁移后双键丢失及读取异常进入安全恢复',()=>{
  const store=seed(50)
  store.set(oldKey+'.previous',store.get(oldKey));store.set(oldKey,'bad-json')
  const before=new Map(store),recovered=open(store)
  assert.equal(recovered.stats.completed.length,50)
  assert.match(recovered.notice,/恢复进度/)
  unchanged(before,store)
  store.set(targetKey,'broken')
  assert.equal(open(store).stats.completed.length,50)
  for(const k of [targetKey,targetKey+'.previous'])store.delete(k)
  const missing=new Map(store)
  checkBlocked(open(store));assert.deepEqual(store,missing)
  const bad=new Map([[oldKey,'{'],[oldKey+'.previous','{']])
  const damaged=new Map(bad)
  checkBlocked(open(bad));assert.deepEqual(bad,damaged)
  const io=seed(1),snap=new Map(io)
  checkBlocked(open({get:k=>{if(k===oldKey)throw Error('io');return io.get(k)},set:(k,v)=>io.set(k,v)}))
  assert.deepEqual(io,snap)
})
test('Stage5.1 · 旧局指纹或关卡与动物身份不符时保护原档，早期 V1 缺原棋盘时不丢弃未完成局',()=>{
  const store=seed(1),v=previous(store);pass(v.start(old[1].levelId))
  const raw=new SaveJournal(store).read()
  raw.economy.sessions[raw.economy.activeSessionId].level.name='错配'
  store.set(oldKey,JSON.stringify(raw))
  const snap=new Map(store);checkBlocked(open(store));assert.deepEqual(store,snap)
  const cross=seed(1),data=JSON.parse(cross.get(oldKey))
  data.player.unlocked[old[0].animalId].levelId=old[1].levelId
  cross.set(oldKey,JSON.stringify(data))
  const bad=new Map(cross);checkBlocked(open(cross));assert.deepEqual(cross,bad)
  const legacy={version:1,stats:{completed:[],collected:[],inventory:{undo:1,net:2,grab:3,extra:4}},
    active:{levelId:old[0].levelId,version:old[0].version,fingerprint:old[0].fingerprint,state:v.runtime,history:[]}}
  const v1=new Map([[SAVE_KEY,JSON.stringify(legacy)]])
  checkBlocked(open(v1));assert.equal(v1.size,1)
  legacy.active=null
  legacy.stats.completed=[old[0].levelId];legacy.stats.collected=[old[0].animalId]
  v1.set(SAVE_KEY,JSON.stringify(legacy))
  const migrated=open(v1)
  assert.deepEqual(migrated.stats,legacy.stats)
  assert.equal(v1.get(SAVE_KEY),JSON.stringify(legacy))
})
test('Stage5.1 · 迁移标记写入丢失、读取失败时不重置进度，重新启动后可恢复',()=>{
  const store=seed(25),snapshot=new Map(store)
  const interrupted=open({get:k=>store.get(k),set:(k,v)=>{if(k!==CONTENT_READY)store.set(k,v)}})
  checkBlocked(interrupted);unchanged(snapshot,store)
  const valid=open(store)
  assert.equal(valid.stats.completed.length,25)
  assert.ok(store.has(CONTENT_READY))
  const after=new Map(store)
  checkBlocked(open({get:k=>{if(k===targetKey)throw Error('read fault');return store.get(k)},set:(k,v)=>store.set(k,v)}))
  assert.deepEqual(store,after)
  assert.equal(open(store).stats.completed.length,25)
})
test('Stage5.1 · 分块迁移每一步模拟中断，重试仅一份存档，无重复扣发',()=>{
  const store=seed(125),journal=new SaveJournal(store),raw=journal.read()
  raw.olderExtension.payload='a'.repeat(200000)
  journal.write(raw,true);journal.mirrorSettlement(raw)
  const copy=new Map(store),counter=new Map(store)
  let total=0
  assert.equal(open({get:k=>counter.get(k),set:(k,v)=>{total++;counter.set(k,v)}}).recoveryRequired,false)
  assert.ok(total>=7)
  for(let failAt=1;failAt<=total;failAt++){
    const data=new Map(store)
    let n=0
    open({get:k=>data.get(k),set:(k,v)=>{
      assert.ok(k.startsWith(CONTENT_PREFIX));assert.ok(v.length<=160000)
      if(++n>=failAt)throw Error('power loss')
      data.set(k,v)
    }})
    const resumed=open(data)
    assert.equal(resumed.recoveryRequired,false,'failed to recover at write '+failAt)
    assert.equal(resumed.stats.completed.length,125)
    const result=contentJournal(data).read()
    assert.deepEqual(result.player,raw.player)
    assert.deepEqual(result.economy.ledger,raw.economy.ledger)
    assert.equal(result.olderExtension.payload.length,200000)
    assert.ok(data.has(CONTENT_READY));unchanged(copy,data)
  }
})
