// Both wx domains are VM fixtures. No WeChat session, network, or device storage.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {isolateLaunch} from '../scripts/v1532/offline.mjs'

const dir=fileURLToPath(new URL('../wechat-minigame/',import.meta.url))
async function code(contents){
  const result=await build({stdin:{contents,resolveDir:dir},define:{__RANK_RELEASE__:'true'},
    platform:'neutral',format:'iife',bundle:true,write:false})
  return result.outputFiles[0].text
}
const main=await code("import {FriendRankingPage} from './src/friend-ranking-page'; import {firstLaunchEnvironment,firstLaunchStorage} from './src/platform'; capture(FriendRankingPage,firstLaunchEnvironment,firstLaunchStorage)")
const domain=await code("import './ranking-open-data/index.js'")
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const forbidden=['getFriendCloudStorage','getUserCloudStorage','setUserCloudStorage','removeUserCloudStorage',
  'getRankManager','getSetting','getPrivacySetting','requirePrivacyAuthorize','authorize','getUserInfo',
  'request','login','shareAppMessage','createRewardedVideoAd','createBannerAd','clearStorageSync']
function lab(){
  const calls=[],saves=new Map(),messages=[],prompts=[],draws=[]
  const ctx=new Proxy({measureText:s=>({width:s.length*10}),fillText:t=>draws.push(t)},{get:(obj,k)=>obj[k]??(()=>{})})
  const canvas={getContext:()=>ctx}
  let receive
  const platform={
    ...Object.fromEntries(forbidden.map(name=>[name,()=>{calls.push(name);throw Error(name)}])),
    getSharedCanvas:()=>canvas,onMessage:fn=>{receive=fn},
    getOpenDataContext:()=>({canvas,postMessage(m){messages.push(m);receive?.(m)}}),
    getStorageSync:k=>saves.get(k),setStorageSync:(k,v)=>saves.set(k,v),removeStorageSync:k=>saves.delete(k),
    getDeviceInfo:()=>({platform:'ios'}),getAccountInfoSync:()=>({miniProgram:{envVersion:'release'}}),
    showModal:m=>prompts.push(m)
  }
  const vm=(src,isDomain=false)=>runInNewContext(isolateLaunch(src,isDomain),{wx:platform,setTimeout,clearTimeout})
  return {platform,vm,draws,calls,saves,messages,prompts}
}
let Page,environment,storage
runInNewContext(main,{setTimeout,clearTimeout,capture(...args){[Page,environment,storage]=args}})
function page(host,score){
  const env=environment(host)
  const p=new Page(host,storage(host,env),score,210,()=>{},false,env)
  p.view={width:390,height:844,left:0,top:42,right:0,bottom:34}
  return p
}

test('R2 offline / main and open data contexts cannot use real ad, cloud, privacy, identity or share APIs',()=>{
  const {vm,calls}=lab(), a=vm('return wx'), b=vm('return wx',true)
  for(const api of [a,b]){
    assert(Object.isFrozen(api))
    for(const name of forbidden){
      if(api===a&&['getSetting','getPrivacySetting','authorize'].includes(name))continue
      if(api===b&&['getUserInfo','setUserCloudStorage','getFriendCloudStorage','getUserCloudStorage'].includes(name))continue
      assert.equal(api[name],undefined,name)
    }
  }
  assert.equal(b.getStorageSync,undefined)
  assert.equal(b.setStorageSync,undefined)
  for(const src of ['globalThis.wx','GameGlobal.wx','window["wx"]','fetch("/")','new WebSocket()','XMLHttpRequest'])
    for(const mode of [true,false])assert.throws(()=>isolateLaunch(src,mode))
  assert.equal(environment(a),'develop')
  let refused=false
  a.authorize({scope:'scope.userInfo',fail(){refused=true}})
  assert(refused)
  for(const key of ['acf12_000','acf12t_000','legacy','acf12d_1234']){
    let error
    b.setUserCloudStorage({KVDataList:[{key:'acf12d_000',value:'x'},{key,value:'x'}],fail:e=>{error=e}})
    assert(error)
  }
  let result
  b.getUserCloudStorage({keyList:['acf12d_000'],success:r=>{result=r}})
  assert.equal(result.KVDataList.length,0)
  assert.deepEqual(calls,[])
})

test('R2 offline / only local lab keys may be read, written and removed on a simulated release host',()=>{
  const {vm,saves}=lab(),api=vm('return wx')
  const prefix='pocket.animals.launch.develop:'
  const bad=['pocket.animals.launch.release:progress','pocket.animals.launch.trial:progress',
    'pocket.animals.launch.unverified:progress','pocket.animals.lab.r2:progress','legacy',prefix,'',null,12]
  bad.forEach(k=>saves.set(k,'untouched'))
  const before=new Map(saves)
  for(const k of bad)for(const name of ['getStorageSync','setStorageSync','removeStorageSync'])
    assert.throws(()=>api[name](k,'wrong'),/验收存档隔离/)
  api.setStorageSync(prefix+'valid','test')
  assert.equal(saves.get('pocket.animals.lab.r2:valid'),'test')
  assert.equal(api.getStorageSync(prefix+'valid'),'test')
  api.removeStorageSync(prefix+'valid')
  assert.deepEqual(saves,before)
})

test('R2 offline / refusal, consent, automatic refresh and sync reach the actual open data renderer only in memory',async()=>{
  const {vm,prompts,saves,messages,calls,draws}=lab()
  vm(domain,true)
  let n=124
  const p=page(vm('return wx'),()=>n)
  p.act('open')
  p.act('read')
  await tick()
  assert.match(prompts[0].content,/不读取微信好友/)
  prompts[0].success({confirm:false})
  await tick()
  assert.equal(p.service.state,'denied')
  assert.equal(p.service.message,'')
  assert.equal(saves.size,0)
  assert.equal(messages.length,0)
  p.act('read')
  await tick()
  prompts[1].success({confirm:true})
  await tick()
  assert.equal(p.service.state,'shared')
  assert(draws.includes('124 只'),draws.join(','))
  p.act('back')
  n=125
  p.observe(n)
  await tick()
  p.act('open')
  await tick()
  assert(draws.includes('125 只'))
  const published=messages.filter(m=>['show','sync'].includes(m.type))
  assert.deepEqual(published.map(m=>[m.type,m.launchEnv,m.catalogTotal,m.localCount]),
    [['show','develop',210,124],['sync','develop',210,125],['show','develop',210,125]])
  assert.notEqual(published[0].requestId,published[2].requestId)
  assert.equal(prompts.length,2)
  assert.equal(saves.size,1)
  assert([...saves.keys()][0].startsWith('pocket.animals.lab.r2:'))
  assert.deepEqual(calls,[])
})

test('R2 primary / opted-in re-entry rechecks permission and forwards exactly one verified environment per message',async()=>{
  for(const env of ['develop','trial','release']){
    const {platform,messages,saves,calls}=lab()
    let allowed=true
    platform.getAccountInfoSync=()=>({miniProgram:{envVersion:env}})
    platform.getPrivacySetting=o=>o.success({needAuthorization:false})
    platform.getSetting=o=>o.success({authSetting:{'scope.WxFriendInteraction':allowed}})
    const p=page(platform,()=>210)
    p.act('open')
    p.act('read')
    await tick()
    p.act('back')
    allowed=false
    p.act('open')
    await tick()
    assert.equal(p.service.state,'denied')
    assert.equal(messages.filter(m=>m.type==='show').length,1)
    p.act('back')
    allowed=true
    p.act('open')
    await tick()
    const entries=messages.filter(m=>m.type==='show')
    assert.equal(entries.length,2)
    assert(entries.every(m=>m.launchEnv===env&&m.localCount===210&&m.catalogTotal===210&&!m.reviewDiagnostics))
    assert.equal(saves.size,1)
    assert([...saves.keys()][0].startsWith('pocket.animals.launch.'+env+':'))
    assert.deepEqual(calls,[])
  }
})
