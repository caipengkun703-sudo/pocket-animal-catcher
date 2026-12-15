import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareStage51Content,readFrozenIndex,readLegacyIndex,digest} from '../scripts/v1510/content/index.mjs'
import {checkLevel,gameSession} from '../scripts/v1510/content/replay.mjs'
import {packStage,openStage} from '../wechat-minigame/packed-level.mjs'
import {readOfficialEntries} from '../scripts/v0300/stage2-content.mjs'
import {emptyPlayer,emptyLibrary,protectUsed,assertLibrary,completeLevel,levelAccess} from '../packages/operations/model.mjs'

const frozen=readFrozenIndex()
const {entries}=await prepareStage51Content()
const stages=JSON.parse(JSON.stringify(entries.map(packStage))).map(openStage)
const names=['家养动物','森林动物','草原动物','海洋动物','动物园','史前动物','昆虫王国']
const groups=['domestic','forest','grassland','ocean','zoo','prehistoric','insect']

test('Stage5.1 冻结原件与打包后210关指纹、ID和全局编号一致，五槽证明全部有效',()=>{
  assert.equal(stages.length,210)
  assert.deepEqual(stages,entries)
  for(const [i,s] of stages.entries()){
    const r=frozen.levels[i]
    assert.equal(s.sortOrder,i+1)
    assert.equal(digest(s.level),r.fingerprint)
    assert.equal(s.fingerprint,r.fingerprint)
    assert.equal(s.categoryOrder,r.categoryOrder)
    assert.deepEqual([s.levelId,s.animalId,s.name,s.level.order],[r.levelId,r.animalId,r.name,r.internalOrder])
    for(const k of ['proof','referenceSolution','path','frames'])assert(!(k in s||k in s.level))
  }
  assert.deepEqual(stages.filter(s=>s.level.order!==s.sortOrder).map(s=>s.sortOrder),[112,122,124,126,127,130,151,170])
  assert.deepEqual(stages.filter(s=>s.animalId.startsWith('sample-')).map(s=>s.sortOrder),[126,127,130,151,170])
})

test('Stage5.1 七类各30项且类内展示顺序不重排，难度配比32/48/83/47',()=>{
  for(const [i,id] of groups.entries()){
    const rows=stages.filter(e=>e.categoryId===id)
    assert.deepEqual(rows.map(x=>x.categoryOrder),Array.from({length:30},(_,i)=>i+1))
    assert(rows.every(e=>e.category===names[i]))
    assert.deepEqual(rows.slice(-5).map(e=>e.sortOrder),[0,1,2,3,4].map(n=>176+5*i+n))
  }
  const labels=['轻松','普通','困难','挑战']
  for(const s of stages){
    const d=s.V2
    assert.equal(d,frozen.levels[s.sortOrder-1].V2)
    assert.equal(s.label,labels[d<=20?0:d<=30?1:d<=40?2:3])
  }
  assert.deepEqual(labels.map(label=>stages.filter(s=>s.label===label).length),[32,48,83,47])
})

function library(){
  return assertLibrary({...emptyLibrary(),
    categories:groups.map((categoryId,i)=>({categoryId,name:names[i],sortOrder:i+1})),
    animals:stages.map(s=>({animalId:s.animalId,categoryId:s.categoryId,name:s.name,displayNumber:s.displayNumber,
      sortOrder:s.sortOrder,description:s.caption,enabled:true,image:null,silhouette:{mode:'alpha',assetId:null}})),
    entries:stages.map(s=>({...s,enabled:true,archived:false}))})
}

test('Stage5.1 旧125正式目录身份固定，独立运行版本递增，新增关初次启用',async()=>{
  const legacy=readLegacyIndex(),old=await readOfficialEntries()
  assert.equal(old.length,125)
  assert.equal(legacy.filter(s=>s.displayNumber!==s.sortOrder).length,104)
  const player=emptyPlayer()
  for(const [i,s] of old.entries()){
    const now=stages[i]
    assert.equal(s.sortOrder,i+1)
    assert.deepEqual([s.levelId,s.animalId,s.version,digest(s.level)],
      [legacy[i].levelId,legacy[i].animalId,legacy[i].version,legacy[i].fingerprint])
    assert.deepEqual([now.levelId,now.animalId,now.version,now.displayNumber],
      [s.levelId,s.animalId,s.version+1,legacy[i].displayNumber])
    player.completed[s.levelId]={animalId:s.animalId,version:s.version,firstAt:'2026-01-01'}
    player.unlocked[s.animalId]={levelId:s.levelId,firstAt:'2026-01-01'}
  }
  const lib=library()
  assert(protectUsed({entries:old,retiredLevelIds:[]},lib,player))
  assert(stages.slice(125).every(s=>s.version===1&&!s.collection&&!s.silhouette))
  const before=structuredClone(player)
  const repeat=completeLevel(lib,player,stages[124],{result:'win'})
  assert.deepEqual(repeat.player,before)
  assert.equal(repeat.newAnimal,false)
  assert.equal(levelAccess(lib,repeat.player).find(x=>!x.completed&&x.accessible).sortOrder,126)
})

test('Stage5.1 运营目录逐关准入、结算、重玩，125→126、175→176、209→210、末关无211',()=>{
  const lib=library()
  let player=emptyPlayer()
  const initial=levelAccess(lib,player)
  assert.deepEqual(initial.filter(s=>s.accessible).map(s=>s.sortOrder),[1])
  for(const [i,s] of stages.entries()){
    const allowed=levelAccess(lib,player)
    assert.equal(allowed.filter(e=>e.accessible).length,i+1)
    assert.equal(allowed.find(e=>e.accessible&&!e.completed).levelId,s.levelId)
    const unlocked=completeLevel(lib,player,s,{result:'win'})
    assert(unlocked.newAnimal)
    assert.equal(unlocked.animalId,s.animalId)
    player=unlocked.player
    if([125,126,175,176,209,210].includes(i+1)){
      const again=completeLevel(lib,player,s,{result:'win'})
      assert.equal(again.newAnimal,false)
      assert.deepEqual(again.player,player)
    }
  }
  assert.equal(Object.keys(player.unlocked).length,210)
  assert.equal(levelAccess(lib,player).find(e=>!e.completed),undefined)
})

test('Stage5.1 边界关的运行棋盘、并行吸附、已捕捉对象与逐帧证明一致',async()=>{
  for(const n of [1,112,125,126,175,176,209,210]){
    const entry=stages[n-1]
    const r=checkLevel(entry,frozen.levels[n-1],await gameSession([entry]))
    assert.equal(r.remaining,0)
    assert.equal(r.verdict,'win')
    assert(r.peak<=5)
  }
})
