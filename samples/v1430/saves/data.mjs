import {readFileSync as read} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {readDiagonalEntries} from '../../../scripts/diagonal-bonds/release-entries.mjs'
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs'

export const here=dirname(fileURLToPath(import.meta.url))
export const repo=resolve(here,'../../..')
export const root=resolve(process.argv[2]||'D:/AnimalCatcher')
export const out=join(root,'v120-stage4.3-final')
export const registry=join(root,'animal-catcher-210-v1.2.0-final/index.json')
export const animals=JSON.parse(read(registry,'utf8')).levels
export const groups=['domestic','forest','grassland','ocean','zoo','prehistoric','insect']
export const when=Date.UTC(2026,0,1)
export const sha=x=>createHash('sha256').update(x).digest('hex')
export const digest=items=>sha(JSON.stringify([...items].sort()))
export const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim()
export const paths=[
 'wechat-minigame/src/operations-save.ts','wechat-minigame/src/operations-session.ts','wechat-minigame/src/session.ts',
 'wechat-minigame/src/main.ts','wechat-minigame/build.mjs','packages/operations/model.mjs','packages/economy/config.mjs',
 'packages/economy/model.mjs','scripts/diagonal-bonds/release-entries.mjs','scripts/visible-bonds/release-entries.mjs',
 'scripts/v0300/stage2-content.mjs','public/expert100-v2/release.json','campaign/v0251/stage1',
 'campaign/v0262.1-visible/entries','campaign/v0262.1-diagonal/entries','campaign/v0300'
]
export const release=git('rev-parse','v1.1.0^0')
assert.equal(release,'62bc7a249acd309f53a739cc5adc490fd402ef33')
assert.equal(git('diff','--name-only',release,'--',...paths),'')
export const [old100,old125]=await Promise.all([readDiagonalEntries(),readOfficialEntries()])
export const ids=entries=>entries.map(x=>x.animalId)
export const counts=owned=>Object.fromEntries(groups.map(category=>[category,animals.filter(a=>a.category===category&&owned.has(a.animalId)).length]))
assert.deepEqual([animals.length,new Set(ids(animals)).size],[210,210])
const current=new Map(animals.map(x=>[x.animalId,x]))
for(const [db,n] of [[old100,100],[old125,125]]){
  assert.deepEqual([db.length,new Set(ids(db)).size,new Set(db.map(x=>x.levelId)).size],[n,n,n])
  for(const entry of db){
    assert.equal(current.get(entry.animalId)?.levelId,entry.levelId)
  }
}
