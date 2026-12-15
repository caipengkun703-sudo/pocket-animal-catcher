// One-off offline import. Build/test use only the checked-in campaign snapshot.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {prepareOfficialContent} from '../../../wechat-minigame/build.mjs'
import {canonical} from '../../../packages/analysis/index.mjs'

const target=fileURLToPath(new URL('../../../campaign/v120-stage51/',import.meta.url))
const sha=b=>createHash('sha256').update(b).digest('hex')
const [source,art]=process.argv.slice(2)
assert(source&&art,'Usage: node scripts/v1510/content/import.mjs <frozen-level-root> <frozen-art-root>')
for(const dir of [resolve(source),resolve(art)])assert(!resolve(target).startsWith(dir))
function checked(dir,file,sum){
  const raw=readFileSync(join(dir,file))
  assert.equal(sha(raw),sum,file)
  return raw
}
function install(name,bytes){
  const path=join(target,name)
  if(existsSync(path))assert.equal(sha(readFileSync(path)),sha(bytes),'Existing snapshot differs: '+name)
  else writeFileSync(path,bytes,{flag:'wx'})
}
checked(source,'SHA256SUMS.txt','86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31')
checked(art,'SHA256SUMS.txt','9bcd31fc19baa5f271ecedaa4c8ff654a3d76735a2f7300729d0e1aac9b1c663')
const index=checked(source,'index.json','b877b9cfea21f4113c36838c2c95f9a10c9475e2971abd1c8da1ceb4328b44b3')
const gallery=checked(art,'gallery/index.json','3075a3ccf1ce3086b9c08eca1131798e438add37d848b69138ceac887aa6de16')
const levels=JSON.parse(index).levels
const byAnimal=JSON.parse(gallery).byAnimalId
assert.equal(levels.length,210)
assert.equal(Object.keys(byAnimal).length,210)
const {entries}=await prepareOfficialContent()
assert.equal(entries.length,125)
const legacy=entries.map(({level,...meta},i)=>{
  assert.equal(sha(canonical(level)),meta.fingerprint)
  assert.equal(meta.levelId,levels[i].levelId)
  assert.equal(meta.animalId,levels[i].animalId)
  assert.equal(meta.version,levels[i].levelVersion)
  return {...meta,sortOrder:i+1}
})
for(const dir of ['levels','proofs'])mkdirSync(join(target,dir),{recursive:true})
const previous=JSON.stringify(legacy,null,2)+'\n'
install('legacy.json',previous)
console.log('legacy index',sha(previous))
install('index.json',index)
for(const row of levels){
  const e=byAnimal[row.animalId]
  for(const k of ['id','levelId','animalId','category','categoryName','displayOrder','categoryOrder','name','V2','label'])assert.equal(e[k],row[k])
  assert.equal(e.status,'approved')
  assert.equal(e.pixel.sha256,row.art.pixel.sha256)
  install('levels/'+row.id+'.json',checked(source,row.data.file,row.data.sha256))
  install('proofs/'+row.id+'.json.gz',gzipSync(checked(source,row.proof.file,row.proof.sha256),{level:6}))
}
console.log('Imported 210 immutable boards, 210 losslessly compressed proofs. All 210 art IDs matched.')
