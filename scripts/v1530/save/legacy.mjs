// Generate isolated, deterministic upgrade inputs using a read-only V1.1.0 checkout.
// No WeChat APIs, project compilation or real storage. Tests only need the resulting gzip.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {readLegacyIndex,digest} from '../../v1510/content/index.mjs'

const commit='62bc7a249acd309f53a739cc5adc490fd402ef33'
assert(process.argv[2], 'Pass the unmodified V1.1.0 source directory')
const root=resolve(process.argv[2])
const git=(...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd:root,encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'),commit)
assert.equal(git('status','--porcelain'),'')
const sha=data=>createHash('sha256').update(data).digest('hex')
const {readOfficialEntries}=await import(pathToFileURL(join(root,'scripts/v0300/stage2-content.mjs')))
const metadata=readLegacyIndex()
const original=await readOfficialEntries()
assert.equal(original.length,125)
const stages=original.map(({level,animalId,levelId,version,proof},i)=>{
  const e=metadata[i]
  assert.deepEqual([animalId,levelId,version,digest(level)],[e.animalId,e.levelId,e.version,e.fingerprint])
  assert.equal(proof.fingerprint,e.fingerprint)
  return {...e,level}
})
const code=await build({stdin:{contents:'export * from "./operations-session.ts";export * from "./operations-save.ts";export * from "./platform.ts";',
  resolveDir:join(root,'wechat-minigame/src')},bundle:true,platform:'node',write:false,format:'esm'})
const {OperationsSession,SaveJournal,wxStorage}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].contents).toString('base64'))
const checkpoints={},stats=[]
const pass=r=>assert.equal(r.ok,true,r.message)
let time=Date.UTC(2026,11,15,1),serial=0
const inMemory=data=>wxStorage({
  getStorageSync:k=>data.get(k)??'',
  setStorageSync:(k,v)=>data.set(k,v),
  removeStorageSync:k=>data.delete(k)
})
const load=data=>new OperationsSession(stages,inMemory(data),{catalogAnimals:stages,now:()=>time,makeId:()=>'save53-'+(++serial)})
function snapshot(name,data){
  const row=new SaveJournal(inMemory(data)).read()
  const storage=[...data]
  const bytes=Buffer.from(JSON.stringify(storage))
  checkpoints[name]={time,storage,sha256:sha(bytes)}
  const active=row.economy.sessions[row.economy.activeSessionId]
  const meta={name,bytes:bytes.length,sha256:sha(bytes),keys:storage.length,completed:Object.keys(row.player.completed).length,
    collected:Object.keys(row.player.unlocked).length,settled:Object.keys(row.settlements).length,revision:row.economy.revision,
    inventory:row.economy.inventory,energy:row.economy.energy,active:active?.levelId,steps:active?.revision}
  stats.push(meta)
  console.log(name,meta.bytes,meta.completed)
}
const data=new Map(),session=load(data)
assert.equal(session.config.simulatedAds,false)
assert.equal(session.config.energy.enabled,true)
let steps=0
for(const [i,e] of stages.entries()){
  pass(session.start(e.levelId))
  for(const c of original[i].proof.path){
    time+=1000
    pass(session.pick(c))
    steps++
  }
  assert.equal(session.outcome,'win')
  assert.equal(session.stats.completed.length,i+1)
  if(![1,25,50,100,125].includes(i+1))continue
  snapshot('won-'+(i+1),data)
  if(i+1===25){
    // Preferences live outside the operations journal. No API calls or grants.
    const opts=new Map(data)
    const prefixed='animal-catcher.wechat.'
    for(const [key,value] of Object.entries({
      'preferences.music.v1':'off','preferences.sound.v1':'on','preferences.haptics.v1':'off',
      'capture-practice.v1':'skipped','friend-ranking.v1':JSON.stringify({participating:true,desired:25})
    }))opts.set(prefixed+key,value)
    const s=load(opts)
    pass(s.start(stages[25].levelId))
    pass(s.pick(original[25].proof.path[0]))
    pass(s.tool('extra'))
    pass(s.exitChallenge())
    assert.equal(s.getEnergy().value,4)
    assert.equal(s.stats.inventory.extra,2)
    snapshot('spent-25',opts)
    // Create an actual V1.1.0 retry after a simulated rollback.
    time+=1000
    const retry=new Map(opts),oldAgain=load(retry)
    snapshot('rollback-restart',retry)
    pass(oldAgain.start(stages[25].levelId))
    for(const c of original[25].proof.path)pass(oldAgain.pick(c))
    assert.equal(oldAgain.outcome,'win')
    snapshot('rollback-won-26',retry)
  }
  if(i+1===100){
    const active=new Map(data),s=load(active)
    pass(s.start(stages[100].levelId))
    for (const c of original[100].proof.path.slice(0,11))pass(s.pick(c))
    assert.equal(s.outcome,'play')
    snapshot('active-101',active)
    for (const c of original[100].proof.path.slice(11,25))pass(s.pick(c))
    snapshot('active-101-later',active)
  }
}
{
  const replay=new Map(data),s=load(replay)
  pass(s.start(stages[124].levelId))
  for(const c of original[124].proof.path.slice(0,23))pass(s.pick(c))
  snapshot('replay-125',replay)
}
assert.equal(git('status','--porcelain'),'')
const source={commit,steps,stats}
const gzip=gzipSync(JSON.stringify({source,checkpoints}),{level:9})
writeFileSync(new URL('legacy-saves.json.gz',import.meta.url),gzip)
console.log('total legacy proof steps',steps,'gzip bytes',gzip.length,'sha256',sha(gzip))
