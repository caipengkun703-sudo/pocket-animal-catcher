import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {readOfficialEntries} from '../scripts/v0300/stage2-content.mjs'
import {digest,prepareStage51Content,readFrozenIndex,readLegacyIndex,readStage51Proof} from '../scripts/v1510/content/index.mjs'

const {outputFiles}=await build({
  stdin:{resolveDir:fileURLToPath(new URL('../wechat-minigame/src/',import.meta.url)),
    contents:['operations-session','content-save','platform','capture-practice'].map(m=>'export * from "./'+m+'.ts"').join(';')},
  bundle:true,platform:'node',format:'esm',write:false
})
const {OperationsSession,contentJournal,firstLaunchStorage,CapturePractice,practiceFlag}=await import(
  'data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))

// Use the frozen RC2 board and the selected B1 input, never a mutable generated catalog.
const {entries:rc2}=await prepareStage51Content()
const [chick,second]=rc2
const oldPath=readStage51Proof(readFrozenIndex().levels[0]).path
const legacyFingerprints=Object.fromEntries(readLegacyIndex().map(e=>[e.levelId,e.fingerprint]))
const level=JSON.parse(readFileSync(new URL('../campaign/v121-chick/R001/level.json',import.meta.url)))
const b1Path=JSON.parse(readFileSync(new URL('../campaign/v121-chick/R001/proof.json',import.meta.url))).path
const b1={...chick,version:4,level,fingerprint:digest(level)}
const updated=[b1,...rc2.slice(1)]
assert.equal(chick.version,3)
assert.equal(b1.level.id,chick.levelId)
assert.notEqual(b1.fingerprint,chick.fingerprint)
const pass=result=>assert.equal(result.ok,true,result.message)
const play=(session,path)=>{for(const col of path)pass(session.pick(col))}

function isolated(){
  const data=new Map()
  const host={getStorageSync:key=>data.get(key),setStorageSync:(key,v)=>data.set(key,v),removeStorageSync:key=>data.delete(key)}
  const store=firstLaunchStorage(host,'release')
  let serial=0
  const open=(entries=updated)=>new OperationsSession(entries,store,{
    content210:true,catalogAnimals:entries,legacyFingerprints,
    now:()=>1780000000000,makeId:()=>'chick-'+(++serial)
  })
  return {data,store,open}
}

test('V1.2.1 · 首关旧局完整续玩，跨两次重启保留撤回历史，结算后重玩进入 B1',()=>{
  const {store,open}=isolated()
  const old=open(rc2)
  pass(old.start(chick.levelId))
  play(old,oldPath.slice(0,7))
  const snapshot=structuredClone(old.challenge)
  const session=open()
  assert.equal(session.recoveryRequired,false)
  assert.equal(session.hasFormalProgress,true)
  pass(session.start(chick.levelId))
  assert.deepEqual(session.challenge,snapshot)
  assert.equal(session.entry.fingerprint,chick.fingerprint)
  assert.deepEqual(session.runtime,snapshot.runtime)
  pass(session.tool('undo'))
  assert.deepEqual(session.runtime,snapshot.history.at(-1))
  const again=open()
  pass(again.resume())
  assert.deepEqual(again.challenge,session.challenge)
  play(again,oldPath.slice(6))
  assert.equal(again.outcome,'win')
  assert.equal(again.firstCatch,true)
  const won=contentJournal(store).read()
  assert.equal(won.player.completed[chick.levelId].version,3)
  assert.equal(won.settlements[snapshot.id].status,'won')
  assert.equal(won.economy.inventory.undo,old.economy.inventory.undo-1)
  assert.deepEqual(won.economy.energy,old.economy.energy)
  assert.equal(won.economy.ledger.filter(x=>x.kind==='tool-use').length,1)
  const replay=open()
  assert.equal(replay.isUnlocked(second.levelId),true)
  pass(replay.start(chick.levelId))
  assert.equal(replay.entry.fingerprint,b1.fingerprint)
  assert.deepEqual(replay.challenge.level,b1.level)
  assert.deepEqual(replay.stats.collected,[chick.animalId])
  assert.deepEqual(replay.stats.completed,[chick.levelId])
  play(replay,b1Path)
  assert.equal(replay.outcome,'win')
  assert.equal(replay.firstCatch,false)
  assert.deepEqual(replay.stats,again.stats)
  assert.deepEqual(contentJournal(store).read().player,won.player)
})

test('V1.2.1 · 主动重试只结算旧局一次，第六槽不带入新局，不重复扣体力或道具',()=>{
  const {open}=isolated()
  const old=open(rc2)
  pass(old.start(chick.levelId))
  pass(old.pick(oldPath[0]))
  pass(old.tool('extra'))
  const session=open()
  pass(session.resume())
  assert.equal(session.runtime.slots.length,6)
  pass(session.retry())
  assert.equal(session.runtime.slots.length,5)
  assert.equal(session.entry.version,4)
  assert.deepEqual(session.runtime.grid,b1.level.board.cells)
  assert.deepEqual(session.challenge.level.queue,b1.level.queue)
  pass(session.pick(0))
  const current=open()
  pass(current.resume())
  assert.deepEqual(current.challenge,session.challenge)
  assert.deepEqual(current.economy.energy,old.economy.energy)
  assert.deepEqual(current.economy.inventory,old.economy.inventory)
  assert.equal(current.economy.ledger.filter(x=>x.kind==='settlement'&&x.sessionId===old.challenge.id).length,1)
  assert.equal(current.economy.ledger.filter(x=>x.kind==='tool-use').length,1)
})

test('V1.2.1 · 已完成首关及第2关进行中存档原样保留，跳过教学标记不变',()=>{
  const {open,store}=isolated()
  store.set(practiceFlag,'skipped')
  const old=open(rc2)
  pass(old.start(chick.levelId))
  play(old,oldPath)
  pass(old.start(second.levelId))
  pass(old.pick(readStage51Proof(readFrozenIndex().levels[1]).path[0]))
  const before=contentJournal(store).read()
  const now=open()
  pass(now.resume())
  assert.equal(now.entry.fingerprint,second.fingerprint)
  assert.deepEqual(now.challenge,old.challenge)
  assert.deepEqual(now.stats,old.stats)
  assert.deepEqual(contentJournal(store).read().player,before.player)
  assert.equal(store.get(practiceFlag),'skipped')
  assert.equal(new CapturePractice(store).shouldOffer(now.hasFormalProgress),false)
})

test('V1.2.1 · 首关 v2 历史棋盘仍可完整恢复，未修改其他旧关卡的版本规则',async()=>{
  const {open}=isolated()
  const legacy=(await readOfficialEntries())[0]
  assert.equal(digest(legacy.level),legacyFingerprints[chick.levelId])
  const old=open([{...chick,version:legacy.version,level:legacy.level,fingerprint:digest(legacy.level)},...rc2.slice(1)])
  pass(old.start(chick.levelId))
  pass(old.pick(legacy.proof.path[0]))
  const now=open()
  pass(now.resume())
  assert.equal(now.entry.version,2)
  assert.equal(now.entry.fingerprint,legacyFingerprints[chick.levelId])
  assert.deepEqual(now.challenge,old.challenge)
  play(now,legacy.proof.path.slice(1))
  assert.equal(now.outcome,'win')
  pass(now.retry())
  assert.equal(now.entry.fingerprint,b1.fingerprint)
})

test('V1.2.1 · 未知版本、伪装版本和混合关卡拒绝加载，原始存档不改写',()=>{
  for(const mutate of [
    v=>{v.version=1},v=>{v.version=2},v=>{v.version=4},
    v=>{v.level.queue=b1.level.queue},v=>{v.level.board=b1.level.board},
    v=>{v.level.name+='!'}
  ]){
    const {open,store,data}=isolated()
    const old=open(rc2)
    pass(old.start(chick.levelId))
    pass(old.pick(oldPath[0]))
    const journal=contentJournal(store),save=journal.read()
    mutate(save.economy.sessions[save.economy.activeSessionId])
    journal.write(save)
    journal.mirrorSettlement(save)
    const original=new Map(data)
    const now=open()
    assert.equal(now.recoveryRequired,true)
    assert.equal(now.start(chick.levelId).ok,false)
    assert.equal(now.resume().ok,false)
    assert.deepEqual(data,original)
  }
})
