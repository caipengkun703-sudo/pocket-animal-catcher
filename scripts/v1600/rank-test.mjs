// Run explicitly against the final candidate from the repository root.
// Neither VM has a network bridge. Only the in-memory host below is substituted;
// do not inject a leaderboard class, build flags or test code into either bundle.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { importTypeScript } from '../v0300/difficulty-audit-save.mjs'

assert(process.env.STAGE6_RC_DIR, 'Set STAGE6_RC_DIR to the WeChat release-candidate project')
const dir = resolve(process.env.STAGE6_RC_DIR)
const read = file => readFileSync(join(dir, file), 'utf8')
const odc = JSON.parse(read('game.json')).openDataContext
assert.equal(odc, 'ranking-open-data')
const game = read('game.js'), open = read(odc + '/index.js'), geometry = read(odc + '/geometry.js')
for (const [file, code] of [['game.js',game],['index.js',open],['geometry.js',geometry]]) {
  console.log(file, createHash('sha256').update(code).digest('hex'))
}
const { levels } = JSON.parse(readFileSync(new URL('../../campaign/v120-stage51/index.json', import.meta.url)))
const { contentJournal } = await importTypeScript('wechat-minigame/src/content-save.ts')
const { rankingHomeEntry, rankingPageLayout } = await importTypeScript('wechat-minigame/src/ranking-view.ts')
const view = { width:390, height:844, left:0, right:0, top:42, bottom:34 }
const regions = { trophy:rankingHomeEntry(view), ...rankingPageLayout(view) }
const scope = 'scope.WxFriendInteraction'
const prefixes = { develop:'acf12d_', trial:'acf12t_', release:'acf12_' }
const prefix = env => 'pocket.animals.launch.' + env + ':'
const memory = () => ({ save:new Map(), cloud:new Map() })
const tick = () => new Promise(resolve => setImmediate(resolve))

// Populate a fresh journal previously created by the actual game. The score
// isn't supplied to the game: its entry must count valid collection IDs itself.
function localSave(state, env) {
  const k = prefix(env)
  return contentJournal({
    get:key => state.save.get(k + key), set:(key,value) => state.save.set(k + key,value),
    remove:key => state.save.delete(k + key)
  })
}
function collect(state, env, count) {
  const journal = localSave(state,env), data = journal.read(), firstAt = new Date().toISOString()
  for (const {animalId,levelId,levelVersion} of levels.slice(0,count)) {
    data.player.completed[levelId] = { animalId, version:levelVersion??1, firstAt, usedTools:false }
    data.player.unlocked[animalId] = { levelId, firstAt }
  }
  journal.write(data,true)
  assert.equal(Object.keys(localSave(state,env).read().player.unlocked).length,count)
}

async function boot(state, env, platform='ios') {
  const {save,cloud} = state
  const calls = [], scopes = [], reads = [], writes = [], keys = [], events = [], access = []
  const ui = [], board = [], frames = new Map(), touches = {}, timers = new Map(), modals = []
  const flags = { network:true, privacy:true, grant:undefined }
  let receive, sequence=0, drawn=0
  const canvas = lines => {
    const context = new Proxy({
      globalAlpha:1, measureText:s=>({width:String(s).length*9}),
      clearRect(){lines.length=0}, fillText:s=>lines.push(s),
      drawImage(image){if(image===shared)drawn++}
    }, {get:(o,k)=>k in o ? o[k] : /Gradient$/.test(String(k)) ? undefined : ()=>{}})
    return context.canvas = {getContext:()=>context}
  }
  const shared=canvas(board), screen=canvas(ui)
  const failure = { errno:1026, errMsg:'authorize:fail please go to mp to announce your privacy usage' }
  const values = request => {
    keys.push([...request.keyList])
    return keys.at(-1).filter(k=>cloud.has(k)).map(key=>({key,value:cloud.get(key)}))
  }
  const domain = {
    getSharedCanvas:()=>shared, onMessage:fn=>{receive=fn},
    getUserCloudStorage(o){calls.push('read');reads.push(values(o));o.success({KVDataList:reads.at(-1)})},
    setUserCloudStorage(o){
      calls.push('write');writes.push(structuredClone(o.KVDataList))
      if(flags.quota)return o.fail({errMsg:'setUserCloudStorage:fail quota'})
      for (const {key,value} of writes.at(-1))cloud.set(key,value)
      o.success({})
    },
    getFriendCloudStorage(o){
      calls.push('friends')
      const data=values(o)
      if(flags.disconnect)return o.fail({errMsg:'getFriendCloudStorage:fail network'})
      o.success({data:[
        {openid:'a',nickname:'同分好友',KVDataList:data},
        {openid:'b',nickname:'本人',KVDataList:data},
        {openid:'a',nickname:'重复行',KVDataList:data}
      ]})
    },
    getUserInfo(o){calls.push('self');access.push([...o.openIdList]);o.success({data:[{openId:'b'}]})}
  }
  const module={exports:{}}
  runInNewContext(geometry,{module})
  runInNewContext(open,{wx:domain,setTimeout,clearTimeout,require:path=>{
    assert.equal(path,'./geometry.js');return module.exports
  }})
  const wx={
    getWindowInfo:()=>({windowWidth:390,windowHeight:844,pixelRatio:2,safeArea:{left:0,top:42,right:390,bottom:810}}),
    getDeviceInfo:()=>({platform}),getAccountInfoSync:()=>({miniProgram:{envVersion:env}}),
    getStorageSync:k=>{io.push(k);return save.get(k)},
    setStorageSync:(k,v)=>{io.push(k);save.set(k,v)},removeStorageSync:k=>{io.push(k);save.delete(k)},
    createCanvas:()=>screen,createImage:()=>({width:512,height:512,set src(path){queueMicrotask(()=>this.onload?.())}}),
    getFileSystemManager:()=>({readFile(o){
      const data=readFileSync(join(dir,o.filePath)).toString('base64')
      queueMicrotask(()=>o.success({data}))
    }}),
    loadSubpackage:o=>queueMicrotask(()=>o.success({})),
    onTouchStart:fn=>{touches.down=fn},onTouchEnd:fn=>{touches.up=fn},
    onTouchCancel(){},onHide(){},onShow(){},showModal:o=>modals.push(o.title),
    getNetworkType(o){calls.push('network');o.success({networkType:flags.network?'wifi':'none'})},
    getPrivacySetting(o){calls.push('privacy');o.success({needAuthorization:flags.privacy})},
    requirePrivacyAuthorize(o){calls.push('consent');flags.privacy=false;o.success({})},
    getSetting(o){calls.push('permission');o.success({authSetting:{[scope]:flags.grant}})},
    authorize(o){
      calls.push('authorize');scopes.push(o.scope)
      if(flags.deny)return o.fail(failure)
      flags.grant=true;o.success({})
    },
    getOpenDataContext(){
      calls.push('domain')
      return {canvas:shared,postMessage(m){events.push(structuredClone(m));receive(m)}}
    }
  }
  const io=[], timer=fn=>{timers.set(++sequence,fn);return sequence}, clear=id=>timers.delete(id)
  runInNewContext(game,{wx,structuredClone,setTimeout:timer,setInterval:timer,clearTimeout:clear,clearInterval:clear,
    requestAnimationFrame:fn=>{frames.set(++sequence,fn);return sequence},cancelAnimationFrame:id=>frames.delete(id)})
  async function render(){
    await tick()
    for(let i=0;i<4;i++){
      const scheduled=[...frames.values()];frames.clear()
      for(const fn of scheduled)fn(Date.now())
      await tick()
    }
    assert.deepEqual(modals,[])
    assert.doesNotMatch([...ui,...board].join(' '), /查看诊断|手动刷新|errno=|1026|:fail|本机隔离/)
  }
  async function tap(target){
    const {x,y,w,h}=regions[target]
    const point={identifier:1,clientX:x+w/2,clientY:y+h/2}
    touches.down({touches:[point]});touches.up({touches:[],changedTouches:[point]})
    await render()
  }
  await render()
  return {calls,scopes,reads,writes,keys,events,access,io,ui,board,flags,tap,drawn:()=>drawn}
}

test('RC1 / one shared host, distinct develop, trial and release saves, consent, collection, 112 keys and re-entry',async()=>{
  const state=memory()
  for(const [env,platform,score] of [['develop','devtools',1],['trial','ios',125],['release','android',175]]){
    // DevTools must never select a release journal, even with release metadata.
    const version=platform==='devtools'?'release':env
    const fresh=await boot(state,version,platform)
    assert.deepEqual(fresh.calls,[])
    assert.equal(Object.keys(localSave(state,env).read().player.unlocked).length,0)
    collect(state,env,score)
    const f=await boot(state,version,platform)
    assert(f.ui.includes('排行榜'))
    await f.tap('trophy')
    assert(f.ui.includes('参与上榜'));assert.deepEqual(f.calls,[])
    await f.tap('retry')
    assert.deepEqual(f.calls,['network','privacy','consent','privacy','permission','authorize','domain','read','write','read','friends','self'])
    assert.deepEqual(f.access,[['selfOpenId']]);assert.deepEqual(f.scopes,[scope])
    assert(f.board.includes('我的排名：第1名'));assert(f.board.includes('同分好友'));assert(!f.board.includes('重复行'))
    assert(f.board.includes('已捕捉 '+score+'/210'),f.board)
    assert(f.drawn()>0)
    await f.tap('back');await f.tap('trophy')
    assert.equal(f.calls.filter(c=>c==='friends').length,2)
    assert.equal(f.writes.length,1)
    assert.deepEqual(f.scopes,[scope])
    const expected=Array.from({length:112},(_,i)=>prefixes[env]+String(i).padStart(3,'0'))
    for(const keys of f.keys)assert.deepEqual(keys,expected)
    assert.equal(new Set(f.writes[0].map(r=>r.key)).size,7)
    assert(f.writes[0].every(r=>r.value===String(score)&&expected.includes(r.key)))
    assert([...fresh.io,...f.io].every(k=>k.startsWith(prefix(env))))
    const shows=f.events.filter(e=>e.type==='show')
    assert.equal(shows.length,2)
    assert(shows.every(e=>e.catalogTotal===210&&e.localCount===score&&e.launchEnv===env&&!e.reviewDiagnostics))
    assert(!JSON.stringify(f.events).includes('同分好友'))
    await f.tap('back')
  }
  assert.equal(state.cloud.size,21)
})

test('RC1 / release opt-in, rejected 1026, no offline access, retry and recovery from quota or friend read failure',async()=>{
  const state=memory(), f=await boot(state,'release')
  await f.tap('trophy')
  f.flags.deny=true;await f.tap('retry')
  assert.deepEqual(f.scopes,[scope]);assert.deepEqual(f.reads,[]);assert.deepEqual(f.writes,[])
  assert(f.ui.includes('重试'))
  f.flags.network=false;await f.tap('retry')
  assert(f.ui.includes('网络连接异常'));assert.deepEqual(f.reads,[])
  f.flags.network=true;f.flags.deny=false;f.flags.quota=true;await f.tap('retry')
  assert.deepEqual(f.scopes,[scope,scope]);assert.equal(state.cloud.size,0)
  assert(!f.calls.includes('friends'));assert.match(f.board.join(''),/成绩同步失败/)
  await f.tap('back');f.flags.quota=false;f.flags.disconnect=true;await f.tap('trophy')
  assert.match(f.board.join(''),/网络连接异常/)
  await f.tap('back');f.flags.disconnect=false;await f.tap('trophy')
  assert(f.board.includes('已捕捉 0/210'));assert.equal(state.cloud.size,7)
  await f.tap('back');assert(f.ui.includes('排行榜'))
  assert.deepEqual(localSave(state,'release').read().player.unlocked,{})
})

test('RC1 / release top score 210 uses only acf12_111, no unverified environment fallback',async()=>{
  const state=memory()
  await boot(state,'release')
  collect(state,'release',210)
  const f=await boot(state,'release')
  await f.tap('trophy');await f.tap('retry')
  assert.deepEqual(f.writes,[[{key:'acf12_111',value:'210'}]])
  assert(f.board.includes('已捕捉 210/210'))
  const isolated=await boot(state,'release','unknown')
  assert(!isolated.ui.includes('排行榜'));assert.deepEqual(isolated.calls,[])
  assert(isolated.io.length>0&&isolated.io.every(k=>k.startsWith(prefix('unverified'))))
  assert.equal(state.cloud.size,1)
})
