// QA only. Actual ranking page and open domain on separate, memory-only hosts.
// Also exercise a packaged ODC with STAGE54_TRIAL_DIR=<wechat-trial>.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {build} from 'esbuild'

const root=fileURLToPath(new URL('../',import.meta.url))
const src=join(root,'wechat-minigame')
const trial=process.env.STAGE54_TRIAL_DIR && resolve(process.env.STAGE54_TRIAL_DIR)
const read=(...p)=>readFileSync(join(...p),'utf8')
const catalog=JSON.parse(read(root,'campaign/v120-stage51/index.json')).levels
const domain=join(trial||src,'ranking-open-data')
const openCode=read(domain,'index.js')
const geometry=read(domain,'geometry.js')
const {outputFiles}=await build({stdin:{resolveDir:src,contents:[
  "import {FriendRankingPage} from './src/friend-ranking-page'",
  "import {firstLaunchEnvironment,firstLaunchStorage} from './src/platform'",
  "import {formalScore} from './src/ranking-probe'",
  "import {rankingHomeEntry,rankingPageLayout} from './src/ranking-view'",
  "send({FriendRankingPage,firstLaunchEnvironment,firstLaunchStorage,formalScore,rankingHomeEntry,rankingPageLayout})"
].join('\n')},platform:'neutral',bundle:true,write:false,format:'iife',define:{__RANK_RELEASE__:'true'}})
let main
runInNewContext(outputFiles[0].text,{send:v=>{main=v},setTimeout,clearTimeout})
const scope='scope.WxFriendInteraction'
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const prefix={develop:'acf12d_',trial:'acf12t_',release:'acf12_'}
const names=env=>Array.from({length:112},(_,i)=>prefix[env]+String(i).padStart(3,'0'))

function fixture(env='trial',count=126,bundle=undefined){
  const cloud=new Map(), storage=new Map(), calls=[], messages=[], reads=[], writes=[], auth=[], ids=[]
  const ctx=new Proxy({measureText:t=>({width:t.length*9}),clearRect:()=>{text.length=0},fillText:t=>text.push(t)},
    {get:(o,k)=>o[k]??(()=>{})})
  const text=[],canvas={width:0,height:0,getContext:()=>ctx}
  let receive
  const state={count,env,privacy:true,allowed:undefined,offline:false,fail:'',deny:false}
  const items=keys=>keys.filter(k=>cloud.has(k)).map(key=>({key,value:cloud.get(key)}))
  const isolated={
    getSharedCanvas:()=>canvas,onMessage:fn=>{receive=fn},
    getUserCloudStorage(o){
      calls.push('self');reads.push([...o.keyList]);o.success({KVDataList:items(o.keyList)})
    },
    setUserCloudStorage(o){
      calls.push('write');writes.push(structuredClone(o.KVDataList))
      if(state.fail==='write')return o.fail({errMsg:'cloud:fail quota'})
      for(const {key,value} of o.KVDataList)cloud.set(key,value)
      o.success({})
    },
    getFriendCloudStorage(o){
      calls.push('friends');reads.push([...o.keyList])
      if(state.fail==='friends')return o.fail({errMsg:'getFriendCloudStorage:fail network'})
      const fields=items(o.keyList)
      // Only the isolated test host knows these identities.
      o.success({data:[{openid:'other',nickname:'同分好友',KVDataList:fields},
        {openid:'self',nickname:'本机',KVDataList:fields},{openid:'other',nickname:'重复行',KVDataList:fields},
        {openid:'max',nickname:'满分',KVDataList:[{key:names(env)[111],value:'210'}]}]})
    },
    getUserInfo(o){calls.push('id');ids.push([...o.openIdList]);o.success({data:[{openId:'self'}]})}
  }
  const geometryModule={exports:{}}
  runInNewContext(bundle?read(bundle,'ranking-open-data/geometry.js'):geometry,{module:geometryModule})
  runInNewContext(bundle?read(bundle,'ranking-open-data/index.js'):openCode,{wx:isolated,setTimeout,clearTimeout,require:file=>{
    assert.equal(file,'./geometry.js');return geometryModule.exports
  }})
  const wx={
    getDeviceInfo:()=>({platform:'ios'}),getAccountInfoSync:()=>({miniProgram:{envVersion:env}}),
    getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),
    getNetworkType(o){calls.push('network');o.success({networkType:state.offline?'none':'wifi'})},
    getPrivacySetting(o){calls.push('privacy');o.success({needAuthorization:state.privacy})},
    requirePrivacyAuthorize(o){calls.push('consent');state.privacy=false;o.success({})},
    getSetting(o){calls.push('grants');o.success({authSetting:{[scope]:state.allowed}})},
    authorize(o){calls.push('authorize');auth.push(o.scope)
      if(state.deny)return o.fail({errno:1026,errMsg:'authorize:fail please go to mp to announce your privacy usage'})
      state.allowed=true;o.success({})
    },
    getOpenDataContext(){calls.push('context');return {canvas,postMessage(m){messages.push(structuredClone(m));receive(m)}}}
  }
  const actual=main.firstLaunchEnvironment(wx)
  assert.equal(actual,env)
  const score=()=>main.formalScore([...catalog.slice(0,state.count).map(r=>r.animalId),
    ...catalog.slice(0,Math.min(2,state.count)).map(r=>r.animalId),'unknown',''],catalog)
  const page=new main.FriendRankingPage(wx,main.firstLaunchStorage(wx,actual),score,210,()=>{},false,actual)
  page.view={width:390,height:844,left:0,top:42,right:0,bottom:34}
  const join=async()=>{page.act('open');page.act('read');page.act('read');await tick()}
  return {join,score,page,state,storage,cloud,text,calls,messages,reads,writes,auth,ids,wx,canvas}
}

test('Stage5.4 / native ODC, no isolated local wrapper or synthetic one-player row',()=>{
  assert.doesNotMatch(openCode,/isolated-self|pocket\.animals\.lab|localDomain\(/)
  for(const api of ['getFriendCloudStorage','getUserCloudStorage','setUserCloudStorage','getUserInfo'])assert(openCode.includes(api))
  if(trial){
    assert.equal(JSON.parse(read(trial,'game.json')).openDataContext,'ranking-open-data')
    assert.equal(JSON.parse(read(trial,'project.config.json')).appid,'wx56489b7ba013ff7a')
    const code=read(trial,'game.js')
    for(const api of ['getOpenDataContext','getPrivacySetting','requirePrivacyAuthorize',scope,'authorize','getSetting'])assert(code.includes(api),api)
    assert.doesNotMatch(code,/isolated-self|pocket\.animals\.lab\.r2|本机查看|查看诊断|本机隔离验收/)
  }
})
for(const env of ['develop','trial','release']){
  test('Stage5.4 / '+env+' permission sequence, actual 112-key contract and automatic refresh',async()=>{
    const f=fixture(env)
    f.page.act('open');await tick()
    assert.deepEqual(f.calls,[])
    f.page.act('read');f.page.act('read');await tick()
    assert.deepEqual(f.calls,['network','privacy','consent','privacy','grants','authorize','context','self','write','self','friends','id'])
    assert.deepEqual(f.auth,[scope]);assert.deepEqual(f.ids,[['selfOpenId']])
    assert.equal(f.reads.length,3)
    for(const keys of f.reads)assert.deepEqual(keys,names(env))
    assert.equal(f.writes.length,1)
    assert.equal(new Set(f.writes[0].map(x=>x.key)).size,7)
    assert(f.writes[0].every(({key,value})=>names(env).includes(key)&&value==='126'))
    assert.deepEqual([...f.storage.keys()],['pocket.animals.launch.'+env+':animal-catcher.wechat.friend-ranking.v1'])
    assert(f.text.includes('我的排名：第2名'),f.text.join(' '))
    assert(f.text.includes('已捕捉 126/210'));assert(!f.text.includes('重复行'))
    f.page.act('back');f.page.act('open');await tick()
    assert.equal(f.calls.filter(c=>c==='friends').length,2)
    assert.equal(f.writes.length,1)
    assert.equal(f.messages.filter(m=>m.type==='show').length,2)
    assert(f.messages.filter(m=>m.type==='show').every(m=>m.launchEnv===env&&m.catalogTotal===210&&!m.reviewDiagnostics))
    assert.deepEqual(f.auth,[scope])
    assert(!JSON.stringify(f.messages).includes('同分好友'))
  })
}
test('Stage5.4 / unlocked counts through 210 sync without opening the friend list, unchanged scores are idempotent',async()=>{
  const f=fixture('trial',0);await f.join()
  f.page.act('back')
  for(const n of [1,100,125,126,175,209,210]){
    f.state.count=n;assert.equal(f.score(),n);f.page.observe(f.score());await tick()
    const sent=f.writes.at(-1)
    assert.equal(sent.length,n<208?7:1);assert(sent.every(r=>r.value===String(n)))
    f.page.observe(n);await tick()
  }
  assert.deepEqual(f.writes.map(r=>r[0].value),['0','1','100','125','126','175','209','210'])
  assert.equal(f.calls.filter(c=>c==='friends').length,1)
  f.page.act('open');await tick()
  assert.equal(f.calls.filter(c=>c==='friends').length,2)
  assert(f.text.includes('已捕捉 210/210'));assert(f.text.includes('我的排名：第1名'))
  assert.equal(f.writes.length,8)
})
test('Stage5.4 / aborted authorization, explicit retry, revoked grant, and offline re-entry',async()=>{
  const f=fixture();f.state.deny=true;await f.join()
  assert.equal(f.reads.length,0);assert.equal(f.storage.size,0);assert.equal(f.page.service.message,'')
  f.state.deny=false;f.page.act('read');await tick()
  assert.equal(f.writes.length,1);assert.deepEqual(f.auth,[scope,scope])
  assert.equal(f.calls.filter(x=>x==='privacy').length,3)
  f.page.act('back');f.state.allowed=false;f.page.act('open');await tick()
  assert.equal(f.page.service.state,'denied');assert.equal(f.auth.length,2)
  f.page.act('back');f.state.offline=true;f.page.act('open');await tick()
  assert.equal(f.page.service.state,'network');assert.equal(f.reads.length,3)
  f.page.act('back');assert.equal(f.page.opened,false)
})
test('Stage5.4 / quota error and failed friend read do not fabricate a score or change local collection',async()=>{
  const f=fixture('trial',175)
  f.state.fail='write';await f.join()
  assert.equal(f.cloud.size,0);assert(!f.calls.includes('friends'));assert(f.text.join('').includes('成绩同步失败'))
  f.page.act('back');f.state.fail='friends';f.page.act('open');await tick()
  assert(f.text.join('').includes('网络连接异常'));assert.deepEqual(f.ids,[])
  f.page.act('back');f.state.fail='';f.page.act('open');await tick()
  assert.equal(f.writes.length,2);assert(f.text.includes('我的排名：第2名'));assert.equal(f.score(),175)
  assert.equal(f.storage.size,1)
})

// Package tests execute both entry points byte-for-byte with no direct service calls.
// Only the in-memory host below sees the touch coordinates, native requests and frames.
const offline=process.env.STAGE54_OFFLINE_DIR&&resolve(process.env.STAGE54_OFFLINE_DIR)
for(const [label,bundle,env] of [['trial',trial,'trial'],['develop',trial,'develop'],['offline',offline,'trial']]){
  if(!bundle)continue
  test('Stage5.4 / delivered '+label+' game.js trophy + participate + reopen by touch only',async()=>{
    const f=fixture(env,0,bundle)
    const view={width:390,height:844,top:42,bottom:34,left:0,right:0}
    const modals=[],labels=[],events={},frames=new Map(),tmp=new Map(),shared=[]
    let serial=0
    const ctx=new Proxy({globalAlpha:1,measureText:s=>({width:s.length*9}),fillText:t=>labels.push(t),
      drawImage(img){if(img===f.canvas)shared.push(img)}},
      {get:(o,k)=>k in o?o[k]:k==='createLinearGradient'||k==='createRadialGradient'?undefined:()=>{}})
    ctx.canvas={getContext:()=>ctx}
    const wx={...f.wx,
      getWindowInfo:()=>({windowWidth:390,windowHeight:844,pixelRatio:2,safeArea:{left:0,top:42,right:390,bottom:810}}),
      getDeviceInfo:()=>({platform:env==='develop'?'devtools':'ios'}),
      createCanvas:()=>ctx.canvas,createImage:()=>({width:512,height:512,set src(path){queueMicrotask(()=>this.onload?.())}}),
      getFileSystemManager:()=>({readFile(o){
        const data=readFileSync(join(bundle,o.filePath)).toString('base64')
        queueMicrotask(()=>o.success({data}))
      }}),
      loadSubpackage:o=>queueMicrotask(()=>o.success({})),
      onTouchStart:fn=>{events.down=fn},onTouchEnd:fn=>{events.up=fn},
      onTouchCancel(){},onHide(){},onShow(){},removeStorageSync:k=>f.storage.delete(k),
      showModal:o=>{modals.push(o.title);if(o.title==='仅在本机体验')o.success({confirm:true})}
    }
    const timer=fn=>{tmp.set(++serial,fn);return serial}
    runInNewContext(read(bundle,'game.js'),{wx,setTimeout:timer,clearTimeout:id=>tmp.delete(id),
      setInterval:timer,clearInterval:id=>tmp.delete(id),structuredClone,
      requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial},cancelAnimationFrame:id=>frames.delete(id)})
    async function render(){
      await tick()
      for(let i=0;i<4;i++){
        const current=[...frames.values()]
        frames.clear()
        for(const fn of current)fn(Date.now())
        await tick()
      }
    }
    async function tap(r){
      const point={identifier:1,clientX:r.x+r.w/2,clientY:r.y+r.h/2}
      events.down({touches:[point]})
      events.up({touches:[],changedTouches:[point]})
      await render()
    }
    await render()
    assert.deepEqual(modals,[])
    assert(labels.includes('排行榜'),labels.join(' '))
    const {back,retry}=main.rankingPageLayout(view),trophy=main.rankingHomeEntry(view)
    await tap(trophy)
    assert(labels.includes('参与上榜'))
    assert.deepEqual(f.calls,[])
    await tap(retry)
    assert(f.text.includes('已捕捉 0/210'),f.text.join(' '))
    await tap(back)
    await tap(trophy)
    assert(shared.length>0)
    assert.equal(f.messages.filter(m=>m.type==='show').length,2)
    assert(!labels.includes('查看诊断'))
    assert(!labels.includes('手动刷新'))
    const local=label==='offline'
    const storagePrefix=local?'pocket.animals.lab.r2:':'pocket.animals.launch.'+env+':'
    assert(f.storage.size>0&&[...f.storage.keys()].every(k=>k.startsWith(storagePrefix)))
    if(local){
      assert.deepEqual(modals,['仅在本机体验'])
      assert.deepEqual(f.auth,[])
      assert.deepEqual(f.reads,[])
      assert.deepEqual(f.writes,[])
      assert(!f.text.includes('同分好友'))
    }else{
      assert.deepEqual(modals,[])
      assert.deepEqual(f.auth,[scope])
      assert.equal(f.calls.filter(c=>c==='friends').length,2)
      assert.equal(f.writes.length,1)
      assert.equal(f.writes[0].length,7)
      for(const keys of f.reads)assert.deepEqual(keys,names(env))
      assert(f.text.includes('同分好友'))
      assert.equal(f.text.includes('重复行'),false)
    }
    await tap(back)
  })
}
