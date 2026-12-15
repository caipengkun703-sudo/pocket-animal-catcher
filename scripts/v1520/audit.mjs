// Read-only audit of the emitted review build, before a developer tool adds local preferences.
import {readFileSync as read, readdirSync,writeFileSync,statSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {runInNewContext} from 'node:vm'
import {createHash} from 'node:crypto'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {prepareStage51Content} from '../v1510/content/index.mjs'
import {replayAll} from '../v1510/content/replay.mjs'
import {openStage} from '../../wechat-minigame/packed-level.mjs'
import {reviewBoundary} from './integration.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
const project=join(root,'wechat-minigame')
const args=process.argv.slice(2).filter(arg=>arg!=='--stage53')
const stage53=process.argv.includes('--stage53')||/dist-stage53[\\/]?$/.test(args[0]??'')
const stage=stage53?'53':'52',storage='pocket.animals.'+stage+'.r1:'
const dist=resolve(args[0]??join(project,'dist-stage'+stage))
const out=resolve(args[1]??join(root,'var/stage'+stage))
mkdirSync(out,{recursive:true})
const output=(p,data)=>writeFileSync(join(out,p),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n')
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=p=>JSON.parse(read(p,'utf8'))
const projectJson=json(join(dist,'project.config.json')), game=json(join(dist,'game.json'))
assert.equal(projectJson.compileType,'game')
assert.equal(projectJson.projectname,'animal-catcher-stage'+stage+'-review')
assert.equal(projectJson.appid,'wx56489b7ba013ff7a')
assert.equal(game.openDataContext,undefined)
const code=read(join(dist,'game.js'),'utf8')
const host=reviewBoundary(stage53)
assert.equal(host,read(new URL('review-host.js',import.meta.url),'utf8').replace('pocket.animals.52.r1:',storage))
assert(code.startsWith(';(function(wx){\n')&&code.endsWith('\n})(('+host+')(wx));\n'))
assert(!/adunit-[a-f0-9]{16}|\bhttps?:\/\/|wss?:\/\/|globalThis\.wx|GameGlobal\.wx|\bXMLHttpRequest|\bWebSocket\b|\bfetch\s*\(/i.test(code))
const forbidden=['setUserCloudStorage','removeUserCloudStorage','getUserCloudStorage','getFriendCloudStorage','getOpenDataContext','createRewardedVideoAd','createInterstitialAd','createBannerAd','createGameClubButton','shareAppMessage','onShareAppMessage','request','uploadFile','downloadFile','connectSocket','login','authorize','requirePrivacyAuthorize','cloud','clearStorage','clearStorageSync','getStorageInfoSync','getStorage','setStorage','removeStorage','reportAnalytics']
const touched=[],db=new Map()
const platform={...Object.fromEntries(forbidden.map(k=>[k,()=>assert.fail(k)])),
  setStorageSync:(k,v)=>{touched.push(k);db.set(k,v)},getStorageSync:k=>{touched.push(k);return db.get(k)},removeStorageSync:k=>{touched.push(k);db.delete(k)},
  loadSubpackage:o=>o.success(),getFileSystemManager:()=>({readFile:o=>o.success({data:'ok'})})}
const wx=runInNewContext('('+host+')(platform)',{platform})
for(const k of forbidden)assert.equal(wx[k],undefined)
const blockedKeys=['animal-catcher.wechat.player.v2','animal-catcher.wechat.friend-ranking.v1','v120:animal-catcher.wechat.player.v2','animal-catcher.wechat.player.v1','pocket.animals.51.r1:a:key','pocket.animals.52.r1:a:key','pocket.animals.53.r1:a:key','key','']
for(const k of blockedKeys){
  for(const op of ['getStorageSync','setStorageSync','removeStorageSync'])assert.throws(()=>wx[op](k,'attempt'))
}
assert.equal(touched.length,0)
const k='pocket.animals.51.local:a:test'
wx.setStorageSync(k,'s');assert.equal(wx.getStorageSync(k),'s');wx.removeStorageSync(k)
assert.deepEqual(touched,Array(3).fill(storage+'a:test'))
assert.throws(()=>wx.loadSubpackage({name:'remote'}))
const groups={main:{files:0,bytes:0}}
for(const {name,root} of game.subpackages){
  assert.equal(root,name+'/')
  assert(read(join(dist,root,'game.js')).length)
  wx.loadSubpackage({name,success(){}})
  groups[name]={files:0,bytes:0}
}
const paths=readdirSync(dist,{recursive:true}).filter(p=>statSync(join(dist,p)).isFile()).map(p=>p.replaceAll('\\','/')).sort()
let binary=0
for(const path of paths){
  if(path==='project.private.config.json')continue
  const file=join(dist,path),part=path.split('/')[0]
  if(part.startsWith('gallery'))assert(groups[part])
  const group=groups[part]??groups.main
  group.files++
  group.bytes+=statSync(file).size
  if(path.endsWith('.bin'))wx.getFileSystemManager().readFile({filePath:path,encoding:'base64',success(){binary++},fail:()=>assert.fail(path)})
}
const total=Object.values(groups).reduce((s,g)=>s+g.bytes,0)
assert(total<30*1024*1024&&Object.values(groups).every(g=>g.bytes<4*1024*1024))
const catalogFile=join(project,'generated/runtime-stage'+stage+'.json')
const catalog=json(catalogFile)
if(stage53){
  const moduleFile=join(project,'generated/runtime-stage53.mjs')
  const compact=(await import(pathToFileURL(moduleFile).href)).default
  assert.deepEqual(compact,catalog)
  assert.equal(JSON.stringify(compact),JSON.stringify(catalog))
  // Pinned catalog hash from the approved 5.2 review package.
  assert.equal(sha(read(catalogFile)),'844a9490895dc61d0e0f9357e09498e549251d1f163aad633a292dc647296cf6')
}
const entries=catalog.map(openStage)
const original=(await prepareStage51Content()).entries
const strip=({collection,silhouette,caption,...row})=>row
const art=json(join(root,'campaign/v120-stage52-art/index.json'))
const categories={},labels={}
for(const [i,row] of entries.entries()){
  assert.deepEqual(strip(row),strip(original[i]))
  assert(row.caption&&(!original[i].caption||row.caption===original[i].caption))
  for(const key of ['collection','silhouette']){
    assert.equal(row[key],art.byAnimalId[row.animalId][key].path)
    assert.equal(sha(read(join(dist,row[key]+'.bin'))),art.byAnimalId[row.animalId][key].sha256)
  }
  for(const value of [row.animalId,row.fingerprint,row.collection,row.silhouette,row.caption])assert(code.includes(value),value)
  for(const value of [catalog[i].level.board.cells,...catalog[i].level.queue])assert(code.includes(value),row.levelId)
  categories[row.category]=(categories[row.category]||0)+1
  labels[row.label]=(labels[row.label]||0)+1
}
assert.deepEqual(Object.values(categories),Array(7).fill(30))
assert.deepEqual(labels,{'轻松':32,'普通':48,'困难':83,'挑战':47})
const result=await replayAll(entries)
assert.equal(result.summary.wins,210)
output('replay.json',result)
const facts={checkedAt:new Date().toISOString(),gameJs:sha(code),catalog:sha(read(catalogFile)),labels,categories,unchangedStages:entries.length,artPaths:entries.length*2,
  packageBytesWithConfig:total,groups,binary,blockedPermissions:forbidden,blockedStorageAttempts:blockedKeys.length*3,storage,...result.summary}
output('audit.json',facts)
console.log(JSON.stringify(facts,null,2))
