import {readFileSync as read, mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {completeLevel,emptyPlayer} from '../../../packages/operations/model.mjs'
import {old100,old125,ids,counts,sha,digest,animals,root,out,repo,registry,release,paths,when} from './data.mjs'

const atlasFile=join(root,'animal-catcher-210-art-v1.2.0-final/art/manifest.json')
const art=JSON.parse(read(atlasFile,'utf8')).animals
const byAnimal=new Map(animals.map(a=>[a.animalId,a]))
assert.equal(art.length,210)
assert.equal(new Set(ids(art)).size,210)
for(const a of art)for(const f of ['id','animalId','levelId','name','category','displayOrder','categoryOrder'])
  assert.equal(a[f],byAnimal.get(a.animalId)[f])
const sandbox={},writes=[]
for(const name of ['wx','fetch','localStorage','sessionStorage','indexedDB','XMLHttpRequest']){
  Object.defineProperty(sandbox,name,{get(){writes.push(name);throw Error(name)}})
}
const scripts={}
for(const f of ['collection','fixtures']){
  const js=read(join(out,'app',f+'.js'),'utf8')
  scripts[f]=sha(js)
  runInNewContext(js,sandbox)
}
const {GalleryCollection:G,GalleryFixtures}=sandbox
const fixtures=JSON.parse(JSON.stringify(GalleryFixtures))
const item=id=>fixtures.find(row=>row.id===id)
assert.equal(fixtures.length,9)
assert.equal(new Set(fixtures.map(x=>x.id)).size,9)
const freeze=x=>{if(x&&typeof x==='object'){Object.freeze(x);for(const v of Object.values(x))freeze(v)}return x}
freeze(art);freeze(fixtures)
const reversed=[...art].reverse()
const scrambled=[...art].sort((a,b)=>sha(a.levelId).localeCompare(sha(b.levelId))).map(a=>({animalId:a.animalId}))
const misleading=art.map(a=>({animalId:a.animalId,displayOrder:1,categoryOrder:1,name:'同名',levelId:'same-id'}))
const expected={
 empty:[],old100:ids(old100),old125:ids(old125),
 partial:[...art.filter(a=>a.category==='domestic'||a.category==='insect').map(a=>a.animalId),'animal-forest-001','animal-forest-030','animal-ocean-013','animal-prehistoric-021'],
 all:ids(animals),repeat:['animal-domestic-001'],invalid:['animal-forest-001','animal-ocean-001'],missing:[],legacy100:ids(old100)
}
const normalized=v=>[...v].sort()
const check=(actual,reference)=>{
  assert.equal(Object.prototype.toString.call(actual),'[object Set]')
  assert.deepEqual(normalized(actual),normalized(reference))
}
const cases=[],checks=[]
for(const row of fixtures){
  const before=JSON.stringify(row.save)
  const target=expected[row.id]
  const current=G.read(art,row.save)
  check(current,target)
  assert.equal(row.count,current.size)
  assert.deepEqual(row.counts,counts(current))
  for(const bank of [reversed,scrambled,misleading])check(G.read(bank,row.save),target)
  current.clear()
  check(G.read(art,row.save),target)
  assert.equal(JSON.stringify(row.save),before)
  cases.push({id:row.id,label:row.label,count:target.length,counts:counts(new Set(target)),idSetSHA256:digest(target),actualSetSHA256:digest(G.read(art,row.save)),permutations:4,pass:true})
}
const extra=(title,fn)=>{fn();checks.push({title,pass:true})}
const key='animal-forest-001'
extra('不同物种同名、伪造关号和冲突关卡 ID 不增加解锁',()=>{
  const save=structuredClone(item('repeat').save)
  save.player.completed=structuredClone(item('all').save.player.completed)
  save.player.unlocked['animal-domestic-001'].levelId='same-id'
  check(G.read(misleading,save),expected.repeat)
  check(G.read(art,{version:2,player:{completed:save.player.completed,unlocked:{}}}),[])
})
extra('无收藏、缺失字段、数组或未知结构安全回退',()=>{
  for(const save of [null,undefined,0,[],{},'bad',{version:1},{version:1,stats:{collected:key}},{version:2,player:{unlocked:[key]}},{version:2,player:{unlocked:{[key]:null}}},{version:9,stats:{collected:[key]}}])check(G.read(art,save),[])
  check(G.read(null,item('all').save),[])
})
extra('重复收藏、跨字段重复及未知 ID 均不过量计数',()=>{
  const save=structuredClone(item('old125').save)
  save.player.unlocked['animal-insect-999']={levelId:'zoo-025',firstAt:'invalid'}
  save.legacyCollected=[key,key,'sample-S01','sample-S01','unknown','practice-chick','__proto__',{},null,123]
  check(G.read(art,save),[...expected.old125,'sample-S01'])
})
extra('继承属性不能解锁动物',()=>{
  const inherited=Object.create(item('all').save.player.unlocked)
  check(G.read(art,{version:2,player:{unlocked:inherited}}),[])
  check(G.read(art,Object.create(item('all').save)),[])
})
extra('210 个 ID 分别解锁，已拥有时不重复计数，未知 ID 无效',()=>{
  for(const id of ids(art)){
    check(G.unlock(scrambled,item('empty').save,id),[id])
    check(G.unlock(reversed,item('all').save,id),expected.all)
  }
  check(G.unlock(art,item('old100').save,'practice-chick'),expected.old100)
  check(G.unlock(art,item('old125').save,'animal-domestic-026'),[...expected.old125,'animal-domestic-026'])
  check(G.read(art,item('old125').save),expected.old125)
})
extra('生产结算函数重复通关保留首次时间和唯一动物 ID',()=>{
  const stage=old125.find(a=>a.animalId==='animal-zoo-013')
  const library={entries:[{...stage,enabled:true,archived:false}],animals:[{animalId:stage.animalId,enabled:true}]}
  const settle=(p,t)=>completeLevel(library,p,stage,{result:'win',now:new Date(t).toISOString()})
  const first=settle(emptyPlayer(),when), next=settle(first.player,when+60000)
  assert.equal(first.newAnimal,true);assert.equal(next.newAnimal,false);assert.equal(next.recorded,true)
  assert.deepEqual(first.player,next.player)
  check(G.read(art,{version:2,player:next.player}),[stage.animalId])
})
extra('旧 100 与 125 种均保留原 ID，新增内容不自动解锁',()=>{
  for(const [id,db] of [['old100',old100],['old125',old125],['legacy100',old100]]){
    const set=G.read(reversed,item(id).save)
    const byId=new Set(ids(db))
    assert(art.every(a=>set.has(a.animalId)===byId.has(a.animalId)))
    assert.equal(art.filter(a=>!byId.has(a.animalId)&&set.has(a.animalId)).length,0)
  }
})

// Bundle the existing production readers into memory. All storage calls terminate in a fresh Map.
const bundle=await build({stdin:{contents:[
 'export {parseSave,SAVE_KEY} from "./wechat-minigame/src/session.ts"',
 'export {SaveJournal,OPERATIONS_KEY} from "./wechat-minigame/src/operations-save.ts"',
 'export {OperationsSession} from "./wechat-minigame/src/operations-session.ts"'
].join('\n'),loader:'ts',resolveDir:repo},write:false,bundle:true,format:'esm',platform:'node'})
const {parseSave,SAVE_KEY,SaveJournal,OPERATIONS_KEY,OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const schema=[]
for(const {id,save} of fixtures){
  const v1=save.version===1
  const memory=new Map([[v1?SAVE_KEY:OPERATIONS_KEY,JSON.stringify(save)]])
  const storage={get:k=>memory.get(k),set:(k,v)=>memory.set(k,v),remove:k=>memory.delete(k)}
  const load=()=>v1?parseSave(memory.get(SAVE_KEY),old125):new SaveJournal(storage).read()
  if(['missing','invalid'].includes(id)){
    assert.throws(load,id==='invalid'?/存档格式无效/:/存档及备份无法读取/)
    schema.push({id,expected:'invalid',outcome:'rejected',pass:true})
    continue
  }
  assert.deepEqual(load(),save)
  const session=new OperationsSession(old125,storage,{now:()=>when})
  assert.equal(session.notice||'','')
  check(new Set(session.stats.collected),expected[id])
  const again=new OperationsSession(old125,storage,{now:()=>when+1000})
  assert.equal(again.notice||'','')
  check(new Set(again.stats.collected),expected[id])
  schema.push({id,expected:'valid',outcome:'loaded',reloaded:true,reader:v1?'parseSave':'SaveJournal',count:again.stats.collected.length,pass:true})
}
assert.deepEqual(writes,[])
const results={sourceTag:'v1.1.0',release,filesCheckedAgainstTag:paths,
  contentIndex:sha(read(registry)),artManifest:sha(read(atlasFile)),scripts,
  fixtureVersionFallback:animals.filter(a=>a.levelVersion==null).length,
  activeGroups:['家养动物','森林动物','草原动物','海洋动物','动物园','史前动物','昆虫王国'],
  sourceIDs:{old100:normalized(ids(old100)),old125:normalized(ids(old125))},
  cases,checks,schema,blockedAPIAccesses:writes,onlySyntheticData:true,deviceTested:false}
assert.equal(results.fixtureVersionFallback,85)
const reports=join(out,'reports')
mkdirSync(reports,{recursive:true})
writeFileSync(join(reports,'saves.json'),JSON.stringify(results,null,2)+'\n')
const report=[
 '# 第 5 节 · 模拟存档与解锁映射验证','',
 '本轮按 210 项冻结图鉴做只读验证。仅使用合成数据和独立内存，未访问个人存档或微信账号。结果不代表微信真机升级验证。','',
 '## 模拟场景','',
 '| 场景 | 输入 | 解锁数 | 家养 | 森林 | 草原 | 海洋 | 动物园 | 史前 | 昆虫 | 结果 |',
 '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|',
 ...cases.map((x,i)=>'| 5.'+(i+1)+' | '+x.label+' ('+x.id+') | '+x.count+' | '+Object.values(x.counts).join(' | ')+' | 通过 |'),'',
 '9 个场景各覆盖正常顺序、逆序、只保留动物 ID 的乱序目录、名称与关号冲突的目录，合计 36 次集合比对。每次核对完整 ID 集合和输入不变性。七类数量按原分类再次统计。','',
 '重复通关场景使用生产结算函数执行两次同关胜利。非法输入场景混合两种真实 ID、重复项、未知项、试玩动物和错误类型，仅显示两种已知动物。缺失场景刻意保留通关记录、去掉收藏字段，结果为 0。','',
 '## 旧版数据依据','',
 '- 对照 v1.1.0，提交 '+release+'。已核对存档、结算及关卡目录的生产源码与该标签一致。旧 100 种从 scripts/diagonal-bonds/release-entries.mjs 的 readDiagonalEntries 读取。旧 125 种从 scripts/v0300/stage2-content.mjs 的 readOfficialEntries 读取。两套旧记录逐项匹配冻结动物 ID 与关卡 ID，不依赖目录位置。旧 125 种迁入后 85 种新增内容仍未解锁。',
 '- 依据 wechat-minigame/src/operations-save.ts 和 operations-session.ts，V2 读取 player.unlocked 的动物 ID 键和 legacyCollected 列表。旧 V1 按 session.ts 的 stats.collected 读取。展示时只接受当前图鉴中的稳定动物 ID。关卡通关记录、全局编号、类内位置和名称均不能直接解锁。',
 '- 模拟存档的固定时间与道具字段仅为结构验证而设。新增 85 个尚无已发布 levelVersion 的条目在合成通关记录中暂用 version=1 满足格式要求。该值不参与图鉴解锁，也未写回冻结数据。','',
 '## 真实读取器的内存检查','',
 '7 组格式有效的合成存档通过原读取器校验，分别在内存中新建会话及再次载入，收藏集合匹配。另 2 组故意损坏的输入均被生产读取器按预期拒绝。独立图鉴对异常字段的容错只用于预览，未放宽生产存档校验。','',
 '## 补充验证','',
 ...checks.map(x=>'- 通过　'+x.title),'',
 '测试环境封锁了预览模块对微信、浏览器存储和网络接口的访问，未记录调用。生产读取器仅使用测试专用 Map。未写入正式存档、排行榜、广告或奖励。','',
 '[逐项结果、两套旧 ID 清单、输入摘要](saves.json)',''
].join('\n')
writeFileSync(join(reports,'saves.md'),report)
console.log('PASS',cases.length,'fixture sets × 4 catalogs,',checks.length,'additional checks,',schema.length,'production reader checks')
