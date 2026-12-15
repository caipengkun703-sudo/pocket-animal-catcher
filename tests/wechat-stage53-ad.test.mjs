// AD-001. Exercise the commercial adapter with an isolated, in-process SDK double.
// No test receives a real ad unit or a wx object, or accesses a player's save.
import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {packStage} from '../wechat-minigame/packed-level.mjs';
import {readFileSync} from 'node:fs';
import {DEFAULT_CONFIG,TOOLS} from '../packages/economy/config.mjs';
import {newEconomy} from '../packages/economy/model.mjs';
import {emptyPlayer} from '../packages/operations/model.mjs';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';
import {prepareStage51Content,readLegacyIndex} from '../scripts/v1510/content/index.mjs';
import {mount,viewport} from './helpers/rescue-canvas.mjs';

const [{wechatVideo},{rewardedAds},{OperationsSession},{SaveJournal},{entries}]=await Promise.all([
  ...['wechat-video','rewarded-ads','operations-session','operations-save'].map(name=>
    importTypeScript('wechat-minigame/src/'+name+'.ts')),
  prepareStage51Content()
]);
const next=()=>new Promise(resolve=>setImmediate(resolve));
const when=Date.UTC(2026,11,15,0);
const legacyFingerprints=Object.fromEntries(readLegacyIndex().map(a=>[a.levelId,a.fingerprint]));
const scenes=['energy','revive',...TOOLS];
const units=Object.fromEntries(scenes.map(k=>[k,'adunit-isolated-'+(TOOLS.includes(k)?'tool':k)]));
const stage=entries[125];

test('Stage5.3 ad placement mapping remains three units for six scenes',()=>{
  const prod=JSON.parse(readFileSync(new URL('../wechat-minigame/ad-units.production.json',import.meta.url)));
  assert.deepEqual(Object.keys(prod).sort(),scenes.slice().sort());
  assert.equal(new Set(Object.values(prod)).size,3);
  assert.equal(new Set(TOOLS.map(k=>prod[k])).size,1);
  for(const id of Object.values(prod))assert.match(id,/^adunit-[0-9a-f]{16}$/);
});

function fixture(scene,{extra=0,energy=scene==='energy'?0:2}={}){
  const store=new Map(),config=structuredClone(DEFAULT_CONFIG);
  config.energy.initial=energy;
  config.simulatedAds=false;
  config.initialTools={undo:0,extra,grab:0,net:0};
  const firstAt=new Date(when).toISOString(),player=emptyPlayer();
  for(const a of entries.slice(0,125)){
    player.completed[a.levelId]={animalId:a.animalId,version:a.version-1,firstAt};
    player.unlocked[a.animalId]={levelId:a.levelId,firstAt};
  }
  new SaveJournal(store).write({version:2,player,economy:newEconomy(config,when),settlements:{},
    reviveAds:{},legacyCompleted:[],legacyCollected:[]},true);
  const reopen=(target=store)=>new OperationsSession(entries,target,{content210:true,legacyFingerprints,
    catalogAnimals:entries,config,now:()=>when});
  const game=reopen();
  assert(!game.recoveryRequired,game.notice);
  assert.equal(game.stats.collected.length,125);
  if(scene!=='energy')assert(game.start(stage.levelId).ok);
  if(scene==='undo')assert(game.pick(2).ok);
  if(scene==='revive'){
    if(extra)assert(game.tool('extra').ok);
    for(const col of extra?[2,2,0,0,2,1]:[2,2,2,1,0])assert(game.pick(col).ok);
    assert(game.rescuePending);
  }
  const sdk=[],failures=[],hooks={};
  const host={getAppBaseInfo:()=>({SDKVersion:'3.18.2'}),createRewardedVideoAd(options){
    const ad={options,disposals:0,shows:0,
      async load(){await hooks.load?.();},
      async show(){this.shows++;await hooks.show?.();},
      onClose(fn){this.close=fn;},offClose(fn){if(this.close===fn)delete this.close;},
      onError(fn){this.error=fn;},offError(fn){if(this.error===fn)delete this.error;},
      destroy(){this.disposals++;}
    };
    sdk.push(ad);
    return ad;
  }};
  const native=wechatVideo(host,units,()=>{},(scene,id,detail)=>failures.push({scene,id,...detail}));
  const service=rewardedAds(game.adStore,native.adapter);
  const run=(id='ad53-'+scene)=>service.show(scene,game.challenge,id);
  return {game,store,reopen,native,service,hooks,sdk,failures,run,host};
}

for(const scene of scenes){
  test('Stage5.3 level 126 / '+scene+' / hide, complete, duplicate callback, one claim and restart',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const {run,game,native,service,sdk,reopen,store}=fixture(scene);
    const free=game.runtime?.slots.filter(x=>!x).length;
    const turn=game.challenge&&{id:game.challenge.id,revision:game.challenge.revision};
    if(TOOLS.includes(scene))assert(game.canOfferToolAd(scene,free));
    const pending=run();
    await assert.rejects(run(),/已有广告/);
    await next();
    assert.equal(sdk.length,1);
    const ad=sdk[0],close=ad.close;
    assert.equal(ad.options.adUnitId,units[scene]);
    assert.equal(ad.options.disableFallbackSharePage,true);
    assert.equal(ad.shows,1);
    assert(native.nativeOverlay);
    // Simulate an independent restart from a byte copy taken mid-play.
    const interrupted=reopen(new Map(store));
    assert(!interrupted.recoveryRequired,interrupted.notice);
    assert.equal(interrupted.economy.ads['ad53-'+scene].state,'closed');
    assert(!interrupted.economy.ledger.some(row=>row.id==='ad53-'+scene));
    native.setForeground(false);
    t.mock.timers.tick(1_800_000);
    await next();
    assert(service.busy);
    native.setForeground(true);
    close({isEnded:true});close({isEnded:true});
    const {status,id}=await pending;
    assert.equal(status,'rewarded');
    assert.equal(ad.disposals,1);
    assert(!service.busy&&!native.nativeOverlay);
    assert((await game.adStore.dispatch({type:'ad-claim',id})).result.alreadyClaimed);
    const granted=reopen(new Map(store));
    assert(!granted.recoveryRequired,granted.notice);
    assert.equal(granted.economy.ads[id].scene,scene);
    assert.equal(granted.economy.ledger.filter(row=>row.id===id).length,1);
    if(scene==='energy')assert.equal(granted.getEnergy().value,2);
    else if(scene==='revive'){
      assert.equal(granted.challenge.revives,1);
      assert(granted.resume().ok);
      assert.equal(granted.runtime.rescueSlots.filter(Boolean).length,2);
    }else{
      assert.equal(granted.stats.inventory[scene],1);
      assert(game.toolForTurn(scene,turn,free).ok);
      if(scene==='grab'){
        assert(game.grabMode);
        assert.equal(game.stats.inventory.grab,1);
        assert(game.pick(0,1).ok);
      }
      if(scene==='extra')assert.equal(game.runtime.slots.length,6);
      if(scene==='undo')assert.deepEqual(game.runtime.grid,stage.level.board.cells);
      if(scene==='net')assert(game.runtime.grid.filter(x=>x>=0).length<stage.level.board.cells.filter(x=>x>=0).length);
      const used=reopen();
      assert.equal(used.stats.inventory[scene],0);
      assert.equal(used.economy.ledger.filter(r=>r.kind==='tool-use'&&r.tool===scene).length,1);
    }
  });
}

test('Stage5.3 capped energy reward is one at 4/5',async()=>{
  const {run,game,sdk}=fixture('energy',{energy:4});
  const p=run();await next();sdk[0].close({isEnded:true});
  const {status,id}=await p;
  assert.equal(status,'rewarded');
  assert.equal(game.getEnergy().value,5);
  assert.equal(game.economy.ledger.find(r=>r.id===id).energy,1);
});

for(const scene of scenes){
  test('Stage5.3 '+scene+' / orphaned foreground callback releases lock, old callback ignored',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const {run,game,native,service,sdk,failures}=fixture(scene);
    const ledger=structuredClone(game.economy.ledger);
    const p=run();await next();
    const stale=sdk[0].close;
    t.mock.timers.tick(299_999);
    native.setForeground(false);
    t.mock.timers.tick(1_800_000);
    native.setForeground(true);
    t.mock.timers.tick(299_999);
    await next();
    assert(service.busy&&native.nativeOverlay);
    t.mock.timers.tick(1);
    const result=await p;
    assert.equal(result.status,'play-failed');
    assert.deepEqual(failures,[{scene,id:result.id,kind:'timeout',phase:'playback'}]);
    assert(!service.busy&&!native.nativeOverlay);
    assert.equal(sdk[0].disposals,1);
    assert.equal(sdk[0].close,undefined);
    assert.equal(sdk[0].error,undefined);
    assert.deepEqual(game.economy.ledger,ledger);
    const retry=run('ad53-retry-'+scene);await next();
    stale({isEnded:true});await next();
    assert(service.busy);
    assert.deepEqual(game.economy.ledger,ledger);
    sdk[1].close({isEnded:false});
    assert.equal((await retry).status,'closed');
    assert.deepEqual(game.economy.ledger,ledger);
  });
}

const stall=()=>new Promise(()=>{});
for(const [mode,expected] of Object.entries({
  'early':'closed','no-end-status':'closed','network':'load-failed','no-fill':'load-failed',
  'load-hung':'load-failed','show-failed':'play-failed','show-hung':'play-failed',
  'error-during-play':'play-failed','cancel-loading':'closed','abort-playing':'closed'
})){
  test('Stage5.3 '+mode+' / no reward and manual retry available',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const {game,run,sdk,hooks,native,service,failures}=fixture('energy');
    if(mode==='network')hooks.load=()=>Promise.reject(Error('offline'));
    if(mode==='no-fill')hooks.load=()=>Promise.reject({errCode:1004});
    if(mode==='load-hung'||mode==='cancel-loading')hooks.load=stall;
    if(mode==='show-failed')hooks.show=()=>Promise.reject(Error('show failed'));
    if(mode==='show-hung')hooks.show=stall;
    const p=run();await next();
    const ad=sdk[0],stale=ad.close;
    if(mode==='early')ad.close({isEnded:false});
    if(mode==='no-end-status')ad.close(undefined);
    if(mode==='error-during-play')ad.error({errCode:1003});
    if(mode==='cancel-loading'||mode==='abort-playing')service.cancel();
    if(mode==='load-hung')t.mock.timers.tick(15_000);
    if(mode==='show-hung'){
      native.setForeground(false);t.mock.timers.tick(1_800_000);await next();
      assert(service.busy);
      native.setForeground(true);t.mock.timers.tick(20_000);
    }
    const {status}=await p;
    assert.equal(status,expected);
    assert.equal(ad.disposals,1);
    assert(!native.nativeOverlay&&!service.busy);
    stale?.({isEnded:true});
    assert.equal(game.getEnergy().value,0);
    assert.deepEqual(game.economy.adDays,{});
    assert.equal(sdk.length,1);
    if(mode==='network')assert.equal(failures[0].kind,'network');
    if(mode==='no-fill')assert.equal(native.failure,'暂无可用视频，请稍后再试。');
    delete hooks.load;delete hooks.show;
    const retry=run('ad53-retry-'+mode);await next();
    sdk[1].close({isEnded:true});
    assert.equal((await retry).status,'rewarded');
    assert.equal(game.getEnergy().value,2);
    assert.equal(game.economy.ledger.filter(r=>r.kind==='ad-energy').length,1);
  });
}

test('Stage5.3 hidden show resolves late and preserves a confirmed close without needing foreground',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {run,game,native,sdk,hooks}=fixture('energy');
  let finishShow;
  hooks.show=()=>new Promise(resolve=>{finishShow=resolve;});
  const p=run();
  await next();native.setForeground(false);
  t.mock.timers.tick(1_800_000);
  sdk[0].close({isEnded:true});
  assert.equal(game.getEnergy().value,0);
  finishShow();
  assert.equal((await p).status,'rewarded');
  native.setForeground(true);
  t.mock.timers.tick(300_000);
  assert.equal(game.getEnergy().value,2);
});

for(const extra of [0,1]){
  test('Stage5.3 level 126 / actual rescue plan, gold rims and even row '+(extra?'8-7-6':'7-6-5'),async()=>{
    const {game,run,sdk}=fixture('revive',{extra});
    const p=run();await next();sdk[0].close({isEnded:true});
    assert.equal((await p).status,'rewarded');
    const {draw,view}=mount();
    const display={cards:[{...stage,unlocked:true,completed:false,collected:false}],
      selectedId:stage.levelId,inventory:game.stats.inventory};
    const frame=ms=>draw(game.runtime,ms,'play',display);
    function check(f,count){
      assert.equal(game.runtime.rescueSlots.filter(Boolean).length,count);
      assert.equal(f.rings.length,count);
      assert.equal(f.normal.length,5+extra);
      assert.equal(f.normal.filter(r=>r.color==='#e5b331').length,extra);
      assert.equal(f.marks.filter(m=>m.type==='rim'&&m.color==='#e9b339').length,count);
      const row=[...f.normal,...f.rings],gap=row[1].x-row[0].x;
      assert(Math.abs(row[0].x+row.at(-1).x-viewport.width)<1e-5);
      assert(gap>=2*row[0].r);
      row.forEach(({x},i)=>assert(Math.abs(x-row[0].x-i*gap)<1e-5));
    }
    check(frame(0),2);
    let ms=500;
    for(const [col,left] of [[1,1],[3,0]]){
      const before=game.runtime,result=game.pick(col);
      assert(result.ok);
      assert(result.events.some(e=>e.zone==='rescue'&&e.remaining===0));
      view.animatePick(before,game.runtime,result.events,ms);
      const end=ms+5000;
      for(;ms<end;ms+=100)frame(ms);
      check(frame(end),left);
    }
    assert.equal(game.challenge.revives,1);
  });
}

// Run the actual touch and lifecycle handlers in a VM. Observe normal view regions
// after draw, without exposing controls in the shipped application.
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import {GameView} from './wechat-minigame/src/view.ts';
    const draw=GameView.prototype.draw;
    GameView.prototype.draw=function(model,...args){
      const changed=draw.call(this,model,...args);
      wx.observe(model,this.regions);
      return changed;
    };
    require('./wechat-minigame/src/main.ts');
  `},
  define:{__WECHAT_DEV_ADS__:'false',__WECHAT_ENERGY__:'true',__STAGE51_LOCAL__:'false',
    __STAGE52_ART__:'true',__WECHAT_AD_UNITS__:JSON.stringify(units),
    __LEGACY_LEVEL_DIGESTS__:JSON.stringify(legacyFingerprints),__FRIEND_RANK_MODE__:'"off"',
    __FRIEND_RANK_PROBE__:'false',__ZOO_REVIEW__:'false',__ZOO_STAGE2_REVIEW__:'false'},
  plugins:[{name:'ad53-memory-only',setup(b){
    b.onResolve({filter:/runtime-campaign\.json$/},()=>({path:'frozen',namespace:'ad53'}));
    b.onLoad({filter:/.*/,namespace:'ad53'},()=>({contents:JSON.stringify(entries.map(packStage)),loader:'json'}));
  }}],
  platform:'node',format:'iife',bundle:true,write:false
});

function launch(t,scene){
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:when});
  const {store,host,sdk,reopen,hooks}=fixture(scene);
  const frames=new Map(),players=[];
  let model,regions,serial=0;
  const ctx=new Proxy({globalAlpha:1,measureText:text=>({width:String(text).length*10})},{
    get:(o,key)=>key in o?o[key]:key==='createLinearGradient'||key==='createRadialGradient'?undefined:()=>{}
  });
  ctx.canvas={getContext:()=>ctx};
  // Reuse the same simulated fixture inside the new isolated trial bank.
  const prefix='pocket.animals.launch.trial:';
  const scoped=k=>{assert(k.startsWith(prefix),k);return k.slice(prefix.length);};
  const wx={...host,
    getAccountInfoSync:()=>({miniProgram:{envVersion:'trial'}}),
    getDeviceInfo:()=>({platform:'ios'}),
    getWindowInfo:()=>({windowWidth:390,windowHeight:844,pixelRatio:2,safeArea:{left:0,top:88,right:390,bottom:810}}),
    getStorageSync:k=>store.get(scoped(k)),setStorageSync:(k,v)=>store.set(scoped(k),v),removeStorageSync:k=>store.delete(scoped(k)),
    createCanvas:()=>ctx.canvas,createImage:()=>({width:512,height:512,set src(path){queueMicrotask(()=>this.onload?.());}}),
    loadSubpackage:({success})=>queueMicrotask(success),
    onTouchStart(fn){this.down=fn;},onTouchEnd(fn){this.up=fn;},onTouchCancel(){},
    onHide(fn){this.hide=fn;},onShow(fn){this.show=fn;},
    showModal(m){assert.fail(m.title+' '+m.content);},
    observe(m,r){model=m;regions=[...r];},
    createInnerAudioContext(){
      const player={src:'',paused:true,currentTime:0,destroyed:false,plays:0,
        onPlay(fn){this.start=fn;},onPause(fn){this.suspend=fn;},onStop(fn){this.finish=fn;},
        play(){assert(!this.destroyed);this.paused=false;this.plays++;this.start?.();},
        pause(){this.paused=true;this.suspend?.();},stop(){this.paused=true;this.finish?.();},
        destroy(){this.destroyed=this.paused=true;}
      };
      players.push(player);return player;
    }
  };
  runInNewContext(outputFiles[0].text,{wx,Date,setTimeout,clearTimeout,setInterval,clearInterval,structuredClone,console,
    requestAnimationFrame(fn){frames.set(++serial,fn);return serial;},
    cancelAnimationFrame:id=>frames.delete(id)});
  async function step(ms=32){
    t.mock.timers.tick(ms);
    await next();
    const work=[...frames.values()];
    frames.clear();
    for(const fn of work)fn();
    await next();
  }
  const tap=(type,fields={})=>{
    const r=regions.find(({action:a})=>a.type===type&&Object.entries(fields).every(([k,v])=>a[k]===v));
    assert(r,model.screen+' '+type+' '+JSON.stringify(regions.map(r=>r.action)));
    const point={identifier:1,clientX:r.x+r.w/2,clientY:r.y+r.h/2};
    const press=()=>{wx.down({touches:[point]});wx.up({touches:[],changedTouches:[point]});};
    press();return press;
  };
  const tracks=()=>players.filter(p=>p.loop&&!p.destroyed&&!p.paused).length;
  return {wx,sdk,hooks,tap,step,tracks,players,get model(){return model;},
    restored:()=>reopen(new Map(store))};
}

async function beginUI(t,scene){
  const u=launch(t,scene);
  await u.step();
  if(scene==='energy'){
    u.tap('energy');await u.step(500);
  }else{
    u.tap('resume');await u.step(650);await u.step(650);await u.step(500);
    assert.equal(u.model.screen,scene==='revive'?'rescue':'play');
  }
  assert.equal(u.tracks(),1);
  return u;
}
function watch(u,scene){
  return TOOLS.includes(scene)?u.tap('tool',{tool:scene,watch:true}):u.tap('ad',{scene});
}
for(const scene of scenes){
  test('Stage5.3 VM / '+scene+' / touch handlers, onHide, completion in background, onShow, audio',async t=>{
    const u=await beginUI(t,scene);
    const again=watch(u,scene);
    again();again();await u.step();
    assert.equal(u.model.screen,'advert',u.model.toast);
    assert.equal(u.sdk.reduce((n,s)=>n+s.shows,0),1);
    assert.equal(u.tracks(),0);
    const ad=u.sdk.find(s=>s.shows===1);
    u.wx.hide();
    await u.step(1_800_000);
    assert.equal(ad.disposals,0);
    const close=ad.close;
    close({isEnded:true});close({isEnded:true});await u.step();
    assert.equal(u.tracks(),0);
    assert.equal(ad.disposals,1);
    u.wx.show();await u.step();await u.step(200);
    const s=u.restored();
    assert.equal(s.economy.ledger.filter(row=>['revive','ad-tool','ad-energy'].includes(row.kind)).length,1);
    assert.equal(u.model.screen,scene==='energy'?'energy':'play');
    assert.equal(u.tracks(),1);
    if(scene==='energy'){
      // Thirty minutes elapsed on the synthetic wall clock during onHide.
      assert.equal(s.getEnergy().value,5);
      assert.equal(s.economy.ledger.find(row=>row.kind==='ad-energy').energy,2);
    }
    if(scene==='revive')assert.equal(u.model.runtime.rescueSlots.filter(Boolean).length,2);
    if(scene==='extra')assert.equal(u.model.runtime.slots.length,6);
    if(scene==='grab'){
      assert(u.model.grabMode);
      assert.equal(s.stats.inventory.grab,1);
      u.tap('pick',{column:0,row:1});await u.step();
      assert(!u.model.grabMode);
    }
    if(TOOLS.includes(scene)){
      assert.equal(u.restored().stats.inventory[scene],0);
      assert(u.players.some(p=>/sfx\/open/.test(p.src)&&p.plays===1));
    }
  });
}

test('Stage5.3 VM / playback without any terminal callback unblocks touch and audio, no auto-retry',async t=>{
  const u=await beginUI(t,'extra');
  watch(u,'extra');await u.step();
  const stale=u.sdk[0].close;
  u.wx.hide();await u.step(1_800_000);u.wx.show();await u.step(299_000);
  assert.equal(u.model.screen,'advert');
  assert.equal(u.tracks(),0);
  await u.step(1_001);
  assert.equal(u.model.screen,'play');
  assert.equal(u.model.runtime.slots.length,5);
  assert.equal(u.tracks(),1);
  assert.equal(u.sdk.length,1);
  assert.equal(u.sdk[0].disposals,1);
  watch(u,'extra');await u.step();
  stale({isEnded:true});
  await u.step();
  assert.equal(u.model.screen,'advert');
  u.sdk[1].close({isEnded:true});await u.step();
  assert.equal(u.model.runtime.slots.length,6);
  assert.equal(u.tracks(),1);
  const rows=u.restored().economy.ledger;
  assert.equal(rows.filter(x=>x.kind==='ad-tool').length,1);
  assert.equal(rows.filter(x=>x.kind==='tool-use').length,1);
});

test('Stage5.3 VM / hide while loading, no video on return, touch and audio restored',async t=>{
  const u=await beginUI(t,'extra');
  u.hooks.load=stall;
  watch(u,'extra');await u.step();
  u.wx.hide();await u.step();
  assert.equal(u.sdk[0].shows,0);
  assert.equal(u.sdk[0].disposals,1);
  u.wx.show();await u.step();
  assert.equal(u.model.screen,'play');
  assert.equal(u.tracks(),1);
  assert.equal(u.model.runtime.slots.length,5);
  assert(!u.restored().economy.ledger.some(r=>r.kind==='ad-tool'));
  const clicks=()=>u.players.reduce((n,p)=>n+(/sfx\/(click|bond)/.test(p.src)?p.plays:0),0);
  const before=clicks();
  u.tap('pick',{column:2,row:0});await u.step();
  assert.equal(clicks(),before+1);
  assert.equal(u.sdk.length,1);
});
