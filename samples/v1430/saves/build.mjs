import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {DEFAULT_CONFIG} from '../../../packages/economy/config.mjs'
import {newEconomy} from '../../../packages/economy/model.mjs'
import {emptyPlayer,completeLevel} from '../../../packages/operations/model.mjs'
import {animals,old100,old125,when,counts,here,out,ids,sha} from './data.mjs'

// Synthetic data only. No adapter is initialized, and nothing is read from a player profile.
const at=new Date(when).toISOString()
function synthetic(entries) {
  const player=emptyPlayer()
  for(const e of [...entries].sort((a,b)=>sha(a.animalId).localeCompare(sha(b.animalId)))){
    const {levelId,animalId}=e
    player.unlocked[animalId]={levelId,firstAt:at}
    // The 85 non-production entries have no published version. Version 1 is synthetic QA metadata only.
    player.completed[levelId]={animalId,version:e.version??e.levelVersion??1,firstAt:at,usedTools:false}
  }
  return {version:2,player,economy:newEconomy({...DEFAULT_CONFIG,simulatedAds:false},when),
    settlements:{},reviveAds:{},legacyCompleted:[],legacyCollected:[]}
}
function format1(entries) {
  return {version:1,stats:{completed:entries.map(e=>e.levelId).reverse(),collected:ids(entries).reverse(),inventory:{...DEFAULT_CONFIG.initialTools}},active:null}
}
const partial=animals.filter(a=>['insect','domestic'].includes(a.category)||
  ['animal-forest-001','animal-forest-030','animal-ocean-013','animal-prehistoric-021'].includes(a.animalId))
assert.equal(partial.length,64)
const replay=old100.find(e=>e.animalId==='animal-domestic-001')
const library={entries:[{...replay,enabled:true,archived:false}],animals:[{animalId:replay.animalId,enabled:true}]}
const first=completeLevel(library,emptyPlayer(),replay,{result:'win',now:at})
const repeated=completeLevel(library,first.player,replay,{result:'win',now:new Date(when+60000).toISOString()})
assert(first.newAnimal&&!repeated.newAnimal&&repeated.recorded)
assert.deepEqual(repeated.player,first.player)
const repeat={...synthetic([]),player:repeated.player}
const invalid=format1([])
const validIds=['animal-forest-001','animal-ocean-001']
invalid.stats.collected=[...validIds,...validIds,null,{},123,'','animal-missing-000','practice-chick','__proto__',replay.levelId]
const missing=synthetic([replay])
delete missing.player.unlocked
delete missing.legacyCollected
const fixtures=[]
function add(id,label,save,expected) {
  const set=new Set(expected)
  fixtures.push({id,label,save,count:set.size,counts:counts(set)})
}
add('empty','空白存档',synthetic([]),[])
add('old100','旧版 100 种',synthetic(old100),ids(old100))
add('old125','旧版 125 种',synthetic(old125),ids(old125))
add('partial','部分分类集齐',synthetic(partial),ids(partial))
add('all','全部 210 种',synthetic(animals),ids(animals))
add('repeat','重复通关',repeat,[replay.animalId])
add('invalid','重复及未知 ID',invalid,validIds)
add('missing','缺失收藏数据',missing,[])
add('legacy100','旧格式 100 种',format1(old100),ids(old100))
const target=join(out,'app')
mkdirSync(target,{recursive:true})
copyFileSync(join(here,'collection.js'),join(target,'collection.js'))
writeFileSync(join(target,'fixtures.js'),'// QA only. Generated synthetic objects.\nglobalThis.GalleryFixtures='+JSON.stringify(fixtures)+';\n')
console.log(fixtures.map(f=>[f.id,f.count,Object.values(f.counts)]))
