// No network, no real wx runtime or device storage. Exercise either a source
// entry or the exact compiled Stage5.4 game.js against an in-memory platform.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {createContext,runInContext} from 'node:vm'
import {build} from 'esbuild'
import {DEFAULT_CONFIG,TOOLS} from '../packages/economy/config.mjs'
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs'
import {prepareStage51Content,readLegacyIndex} from '../scripts/v1510/content/index.mjs'
import {packStage} from '../wechat-minigame/packed-level.mjs'
import {productionAdUnits} from '../wechat-minigame/production-ads.mjs'
const [{entries},{OperationsSession},units]=await Promise.all([
  prepareStage51Content(),importTypeScript('wechat-minigame/src/operations-session.ts'),productionAdUnits()
])
const legacyFingerprints=Object.fromEntries(readLegacyIndex().map(row=>[row.levelId,row.fingerprint]))
const scenes=['energy','revive',...TOOLS]
const when=Date.UTC(2026,11,16,4)
const next=()=>new Promise(resolve=>setImmediate(resolve))
// The candidate must always exercise its actual game.js, never a source fallback.
const candidate=process.env.STAGE6_RC_DIR
const bundle=candidate?join(candidate,'game.js'):process.env.WECHAT_STAGE54_AD_BUNDLE
const envVersion=candidate?'release':'trial'
const appId='wx56489b7ba013ff7a'
const label=candidate?'Stage6 RC2':'Stage5.4'
async function entry(){
  if(bundle)return readFileSync(bundle,'utf8')
  const result=await build({
    entryPoints:['wechat-minigame/src/main.ts'],platform:'node',format:'iife',write:false,bundle:true,
    define:{__WECHAT_TRIAL54__:'true',__WECHAT_DEV_ADS__:'false',__WECHAT_ENERGY__:'true',
      __STAGE51_LOCAL__:'false',__STAGE52_ART__:'true',__STAGE53__:'true',
      __FIRST_LAUNCH_R2__:'true',__RANK_RELEASE__:'true',__FRIEND_RANK_MODE__:'"review"',
      __WECHAT_AD_UNITS__:JSON.stringify(units),__LEGACY_LEVEL_DIGESTS__:JSON.stringify(legacyFingerprints)},
    plugins:[{name:'in-memory-catalog',setup(b){
      b.onResolve({filter:/runtime-campaign\.json$/},()=>({path:'catalog',namespace:'frozen54'}))
      b.onLoad({filter:/.*/,namespace:'frozen54'},()=>({contents:JSON.stringify(entries.map(packStage)),loader:'json'}))
    }}]
  })
  return result.outputFiles[0].text
}
const code=await entry()
console.log(bundle?'Compiled game.js':'Source VM',createHash('sha256').update(code).digest('hex'))
test(label+' / three established placement IDs, no global economy change',()=>{
  if(candidate)assert.equal(JSON.parse(readFileSync(join(candidate,'project.config.json'),'utf8')).appid,appId)
  assert.equal(units.energy,'adunit-8134d6da97655b4f')
  assert.equal(units.revive,'adunit-d5ee38cba21d4393')
  for(const tool of TOOLS)assert.equal(units[tool],'adunit-9d77862b76061ebd')
  assert.deepEqual(DEFAULT_CONFIG.energy,{enabled:true,initial:5,maximum:5,intervalMinutes:10,protectedLevels:5,adAmount:2,adDailyLimit:5})
})

async function launch(t,scene,{initial=0,failure,platform='ios'}={}){
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:when})
  const store=new Map(),config=structuredClone(DEFAULT_CONFIG)
  // Establish the same pre-ad board and inventory in memory for each run.
  // Only the application entry sets the actual size of its energy award.
  config.simulatedAds=false
  config.energy.initial=scene==='energy'?initial:3
  for(const key of TOOLS)config.initialTools[key]=0
  const open=()=>new OperationsSession(entries,new Map(store),{config,now:()=>Date.now(),content210:true,legacyFingerprints,catalogAnimals:entries})
  const game=new OperationsSession(entries,store,{config,now:()=>Date.now(),content210:true,legacyFingerprints,catalogAnimals:entries})
  if(scene!=='energy'){
    assert(game.start(entries[0].levelId).ok)
    if(scene==='undo')assert(game.pick(0).ok)
    if(scene==='revive'){
      // Nine ordinary selections in column 1 of the accepted first level fill the row.
      for(let i=0;i<9;i++)assert(game.pick(0).ok)
      assert(game.rescuePending)
    }
  }
  const frames=new Map(),labels=[],ads=[],players=[],modals=[]
  let regions=[],serial=0
  const ctx=new Proxy({globalAlpha:1,measureText:text=>({width:String(text).length*9}),fillText:s=>labels.push(s)},
    {get:(obj,k)=>k in obj?obj[k]:k==='createLinearGradient'||k==='createRadialGradient'?undefined:()=>{}})
  ctx.canvas={getContext:()=>ctx}
  const prefix='pocket.animals.launch.'+envVersion+':'
  const accessed=new Set()
  const scoped=k=>{accessed.add(k);assert(k.startsWith(prefix),k);return k.slice(prefix.length)}
  // Also catch cross-environment accesses suppressed by optional storage readers.
  t.after(()=>{assert(accessed.size>0);for(const k of accessed)assert(k.startsWith(prefix),k)})
  const wx={
    getDeviceInfo:()=>({platform}),
    getAccountInfoSync:()=>({miniProgram:{envVersion,appId}}),getAppBaseInfo:()=>({SDKVersion:'3.18.2'}),
    getWindowInfo:()=>({windowWidth:390,windowHeight:844,pixelRatio:2,safeArea:{left:0,top:88,right:390,bottom:810}}),
    getStorageSync:k=>store.get(scoped(k)),setStorageSync:(k,v)=>store.set(scoped(k),v),removeStorageSync:k=>store.delete(scoped(k)),
    createCanvas:()=>ctx.canvas,createImage:()=>({width:512,height:512,set src(path){queueMicrotask(()=>this.onload?.())}}),
    loadSubpackage:({success})=>queueMicrotask(success),showModal:m=>modals.push(m),
    onTouchStart(fn){this.down=fn},onTouchEnd(fn){this.up=fn},onTouchCancel(){},
    onHide(fn){this.hide=fn},onShow(fn){this.show=fn},
    createInnerAudioContext(){
      const p={paused:true,currentTime:0,onPlay(fn){this.started=fn},onStop(fn){this.ended=fn},
        onPause(fn){this.suspended=fn},play(){this.paused=false;this.started?.()},
        pause(){this.paused=true;this.suspended?.()},stop(){this.paused=true;this.ended?.()},destroy(){this.paused=true}}
      players.push(p);return p
    },
    createRewardedVideoAd(options){
      const ad={options,shows:0,disposals:0,
        onError(fn){this.error=fn},offError(){},onClose(fn){this.close=fn},offClose(){},
        async load(){if(failure==='no-fill')throw {errCode:1004}},
        async show(){this.shows++;if(failure==='show')throw Error('fixture')},
        destroy(){this.disposals++}}
      ads.push(ad);return ad
    }
  }
  const vm=createContext({wx,Date,setTimeout,clearTimeout,setInterval,clearInterval,structuredClone,console,
    requestAnimationFrame(fn){frames.set(++serial,fn);return serial},cancelAnimationFrame:id=>frames.delete(id),
    observe:a=>{regions=a}})
  // Observe normal touch targets in this VM only. Do not rewrite the game bundle.
  runInContext('const push=Array.prototype.push;Array.prototype.push=function(...a){const n=push.apply(this,a);if(a[0]?.action?.type&&Number.isFinite(a[0].w))observe(this);return n}',vm)
  runInContext(code,vm)
  async function step(ms=32){
    t.mock.timers.tick(ms);await next()
    const tasks=[...frames.values()];frames.clear()
    for(const task of tasks)task(Date.now())
    await next();assert.deepEqual(modals,[])
  }
  function tap(type,fields={}){
    const r=regions.find(({action:a})=>a.type===type&&Object.entries(fields).every(([k,v])=>a[k]===v))
    assert(r,type+' '+JSON.stringify(regions.map(r=>r.action)))
    const p={identifier:1,clientX:r.x+r.w/2,clientY:r.y+r.h/2}
    const press=()=>{wx.down({touches:[p]});wx.up({touches:[],changedTouches:[p]})}
    press();return press
  }
  const music=()=>players.filter(p=>p.loop&&!p.paused).length
  await step()
  assert.equal(ads.length,0)
  tap(scene==='energy'?'energy':'resume')
  await step(650);await step(650);await step(500)
  assert.equal(music(),1)
  assert.equal(ads.filter(a=>a.shows).length,0)
  if(scene==='energy'){
    assert(labels.some(l=>/^本次可恢复 1 点/.test(l)),JSON.stringify(labels.slice(-15)))
    assert(labels.some(l=>/补充体力 \+1/.test(l)))
  }
  const repeat=TOOLS.includes(scene)?tap('tool',{tool:scene,watch:true}):tap('ad',{scene})
  repeat();repeat()
  await step();await step()
  const ad=ads[0]
  assert.equal(ad.options.adUnitId,units[scene])
  assert.equal(ad.options.disableFallbackSharePage,true)
  assert.equal(ads.reduce((n,x)=>n+x.shows,0),failure==='no-fill'?0:1)
  if(failure!=='no-fill'&&failure!=='show'){
    assert.equal(music(),0)
    wx.hide();await step(1000)
    const closed={isEnded:failure!=='early'}
    ad.close(closed);ad.close({isEnded:true});await step()
    assert.equal(music(),0)
    wx.show();await step()
  }
  await step(240)
  assert.equal(music(),1)
  assert.equal(ad.disposals,1)
  assert.equal(ads.reduce((n,x)=>n+x.shows,0),failure==='no-fill'?0:1)
  const s=open()
  assert(!s.recoveryRequired,s.notice)
  const rewards=s.economy.ledger.filter(r=>['ad-energy','ad-tool','revive'].includes(r.kind))
  assert.equal(rewards.length,failure?0:1)
  if(!failure){
    const receipt=s.economy.ads[rewards[0].id]
    assert.equal(receipt.provider,'platform')
    assert.equal(receipt.adUnitId,units[scene])
    assert.equal(receipt.environment,envVersion)
    assert.equal(receipt.scene,scene)
  }
  return {s,open,step,tap,labels}
}
for(const platform of candidate?['ios','android']:['ios']){
const suite=label+' / VM '+platform+' '+envVersion+' / '
for(const scene of scenes){
  test(suite+scene+' / one explicit tap, rapid repeat, native close twice, foreground and restart',async t=>{
    const {s,tap,step,open}=await launch(t,scene,{platform})
    if(scene==='energy'){
      assert.equal(s.getEnergy().value,1)
      assert.equal(s.economy.ledger.find(row=>row.kind==='ad-energy').energy,1)
      assert.deepEqual(Object.values(s.economy.adDays),[1])
    }else if(scene==='revive'){
      assert.equal(s.challenge.revives,1)
      assert.equal(s.challenge.runtime.rescueSlots.filter(Boolean).length,2)
    }else{
      if(scene==='grab'){
        assert.equal(s.stats.inventory.grab,1)
        tap('pick',{column:0,row:1});await step()
      }
      const resumed=open()
      assert.equal(resumed.stats.inventory[scene],0)
      assert.equal(resumed.economy.ledger.filter(r=>r.kind==='tool-use'&&r.tool===scene).length,1)
      if(scene==='extra')assert.equal(resumed.challenge.runtime.slots.length,6)
      if(scene==='undo')assert.equal(resumed.challenge.history.length,0)
    }
  })
  test(suite+scene+' / early close, late completed callback never grants a reward',async t=>{
    const {s}=await launch(t,scene,{platform,failure:'early'})
    assert.equal(s.getEnergy().value,scene==='energy'?0:3)
  })
}
for(const initial of [2,4])test(suite+'energy '+initial+' increases by one',async t=>{
  const {s}=await launch(t,'energy',{platform,initial})
  assert.equal(s.getEnergy().value,initial+1)
})
for(const failure of ['show','no-fill'])test(suite+failure+' / audio and retry input recover without grant',async t=>{
  const {s,tap,labels}=await launch(t,'energy',{platform,failure})
  assert.equal(s.getEnergy().value,0)
  if(failure==='no-fill')assert(labels.includes('暂无可用视频，请稍后再试。'))
  tap('back')
})
}
