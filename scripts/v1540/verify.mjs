// Inspect two local builds and replay the compiled catalog. No WeChat calls.
import {readFileSync as read,writeFileSync as write,readdirSync,statSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {openStage} from '../../wechat-minigame/packed-level.mjs'
import {prepareStage51Content} from '../v1510/content/index.mjs'
import {replayAll} from '../v1510/content/replay.mjs'
import {withGallery} from '../v1520/integration.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const project=join(root,'wechat-minigame')
const trial=resolve(process.argv[2]||join(root,'../wechat-trial'))
const lab=resolve(process.argv[3]||join(root,'../wechat-offline-review'))
const out=resolve(process.argv[4]||join(root,'var/verify54'))
mkdirSync(out,{recursive:true})
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const json=p=>JSON.parse(read(p,'utf8'))
const save=(f,v)=>write(join(out,f),JSON.stringify(v,null,2)+'\n')
const script='game.js', odc='ranking-open-data/index.js',cfg='project.config.json'
const ids=json(join(project,'ad-units.production.json'))
assert.deepEqual(ids,{revive:'adunit-d5ee38cba21d4393',energy:'adunit-8134d6da97655b4f',...Object.fromEntries(['undo','extra','grab','net'].map(x=>[x,'adunit-9d77862b76061ebd']))})
function inventory(dir) {
  const config=json(join(dir,cfg)),game=json(join(dir,'game.json'))
  assert.equal(config.compileType,'game')
  assert.equal(config.appid,'wx56489b7ba013ff7a')
  assert.equal(game.openDataContext,'ranking-open-data')
  assert.equal(game.subpackages.length,9)
  const bytes={main:0},hashes={}
  for(const {root,name} of game.subpackages){
    assert.equal(root,name+'/');assert(read(join(dir,root,script)).length>0)
    bytes[name]=0
  }
  let total=0
  for(const path of readdirSync(dir,{recursive:true}).sort()){
    const abs=join(dir,path)
    if(!statSync(abs).isFile()||path==='project.private.config.json')continue
    const k=path.replaceAll('\\','/'),data=read(abs)
    const pkg=game.subpackages.find(x=>k.startsWith(x.root))?.name||'main'
    bytes[pkg]+=data.length; total+=data.length
    hashes[k]=sha(data)
  }
  assert(Object.values(bytes).every(n=>n>0&&n<4*1024*1024)&&total<30*1024*1024)
  return {project:config.projectname,total,bytes,files:Object.keys(hashes).length,hashes}
}
const live=inventory(trial),offline=inventory(lab)
assert.equal(live.project,'animal-catcher-120-wechat-trial')
assert.equal(offline.project,'animal-catcher-120-r2-local')
assert.deepEqual(Object.keys(live.hashes),Object.keys(offline.hashes))
const changed=Object.keys(live.hashes).filter(k=>live.hashes[k]!==offline.hashes[k])
assert.deepEqual(changed.sort(),[script,odc,cfg].sort())
const code=read(join(trial,script),'utf8'),domain=read(join(trial,odc),'utf8')
for(const k of ['createRewardedVideoAd','adAmount:1','getOpenDataContext','getPrivacySetting','requirePrivacyAuthorize','scope.WxFriendInteraction','getAccountInfoSync','pocket.animals.launch.'])assert(code.includes(k),k)
assert.deepEqual((code.match(/adunit-[a-f0-9]{16}/g)||[]).sort(),Object.values(ids).sort())
for(const k of ['getFriendCloudStorage','getUserCloudStorage','setUserCloudStorage','acf12d_','acf12t_','acf12_'])assert(domain.includes(k),k)
assert(!/isolated-self|仅在本机体验|本机查看|pocket\.animals\.lab\.r2|新建模拟进度|查看诊断|removeUserCloudStorage|animal_collection_count_v1|createBannerAd|createInterstitialAd|\.choose\("complete"\)/.test(code+domain))
assert(read(join(lab,odc),'utf8').includes('isolated-self'))
assert(read(join(lab,script),'utf8').includes('仅在本机体验'))
const guards=[]
for(const conflict of ['--test-ads','--stage53-r2','--friend-ranking-probe']){
 const r=spawnSync(process.execPath,[join(project,'build.mjs'),'--wechat-trial',conflict],{cwd:root,encoding:'utf8'})
 assert(r.status!==0&&r.stderr.includes('微信联调必须独立构建'))
 guards.push(conflict)
}
const packedPath=join(project,'generated/runtime-stage53.json')
const packed=json(packedPath)
const digest=sha(read(packedPath))
assert.equal(digest,'844a9490895dc61d0e0f9357e09498e549251d1f163aad633a292dc647296cf6')
const compact=(await import(pathToFileURL(join(project,'generated/runtime-stage53.mjs')).href)).default
assert.deepEqual(compact,packed)
const entries=packed.map(openStage),base=await withGallery(await prepareStage51Content())
assert.deepEqual(entries,base.entries)
const labels={},categories={},paths=new Set()
for(const [i,s] of entries.entries()){
  for(const v of [s.levelId,s.animalId,s.fingerprint,s.collection,s.silhouette,s.caption,packed[i].level.board.cells,...packed[i].level.queue])assert(code.includes(v),s.levelId)
  for(const k of [s.collection,s.silhouette]){
    const file=k+'.bin'
    assert.equal(live.hashes[file],sha(base.images.get(file)))
    paths.add(file)
  }
  labels[s.label]=(labels[s.label]||0)+1
  categories[s.category]=(categories[s.category]||0)+1
}
assert.equal(paths.size,420)
assert.deepEqual(labels,{'轻松':32,'普通':48,'困难':83,'挑战':47})
assert.deepEqual(Object.values(categories),Array(7).fill(30))
const replay=await replayAll(entries)
assert.equal(replay.summary.wins,210)
assert.equal(replay.summary.remaining,0)
assert.equal(replay.summary.peak,5)
save('replay.json',replay)
const result={timestamp:new Date().toISOString(),catalog:digest,labels,categories,registeredGallery:paths.size,guards,changed,...replay.summary}
save('build-check.json',{...result,live,offline})
console.log(JSON.stringify(result),live.files,live.total,offline.files,offline.total)
