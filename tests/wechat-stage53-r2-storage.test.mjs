// No wx process, network, real player save, or host identity is used in this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {packStage} from '../wechat-minigame/packed-level.mjs';
import {prepareStage51Content,readFrozenIndex,readStage51Proof} from '../scripts/v1510/content/index.mjs';

const {entries}=await prepareStage51Content();
const levels=readFrozenIndex().levels;
const source=fileURLToPath(new URL('../wechat-minigame/src/',import.meta.url));
const modules=['operations-session','operations-save','platform','content-save','capture-practice','haptics'];
const files=await build({
  stdin:{contents:modules.map(name=>'export * from "./'+name+'.ts"').join(';'),resolveDir:source},
  bundle:true,platform:'node',format:'esm',write:false
});
const {firstLaunchEnvironment:channel,firstLaunchStorage:scoped,OperationsSession,OPERATIONS_KEY,CONTENT_PREFIX,
  CONTENT_READY,CapturePractice,practiceFlag,HAPTIC_KEY}=await import(
  'data:text/javascript;base64,'+Buffer.from(files.outputFiles[0].contents).toString('base64'));

const prefix=name=>'pocket.animals.launch.'+name+':';
const key=CONTENT_PREFIX+OPERATIONS_KEY;
const music='animal-catcher.wechat.preferences.music.v1', sound='animal-catcher.wechat.preferences.sound.v1';
const diag='animal-catcher.wechat.diagnostics.audio.v1';
const old=new Map([
  [OPERATIONS_KEY,'old journal'],[key,'previous test journal'],[CONTENT_READY,'old stamp'],
  ['animal-catcher.wechat.friend-ranking.v1','{"participating":true,"desired":210}'],
  [practiceFlag,'completed'],[music,'off'],[sound,'off'],[HAPTIC_KEY,'off'],[diag,'on'],
  ['pocket.animals.53.r1:last','a'],['unrelated','other business']
]);
function host(memory,envVersion,platform='ios'){
  const seen=[];
  return {seen,getAccountInfoSync:()=>({miniProgram:{appId:'same-test-app',envVersion}}),
    getDeviceInfo:()=>({platform}),
    getStorageSync(k){seen.push(k);return memory.get(k)??'';},
    setStorageSync(k,v){seen.push(k);memory.set(k,v);},
    removeStorageSync(k){seen.push(k);memory.delete(k);}
  };
}
const launch=wx=>scoped(wx,channel(wx));
const session=s=>new OperationsSession(entries,s,{content210:true,catalogAnimals:entries,now:()=>1797321600000});
function check(wx,memory,env){
  assert(wx.seen.length);
  for(const k of wx.seen)assert(k.startsWith(prefix(env)),k);
  for(const [k,v] of old)assert.equal(memory.get(k),v,k);
}

test('R2 storage / only recognized production hosts select the release bank',()=>{
  for(const platform of ['ios','android','ohos','ohos_pc','windows','mac']){
    for(const env of ['develop','trial','release'])assert.equal(channel(host(null,env,platform)),env);
  }
  for(const env of ['develop','trial','release',undefined])
    assert.equal(channel(host(null,env,'devtools')),'develop');
  const legacy=host(null,'release');
  delete legacy.getDeviceInfo;
  legacy.getSystemInfoSync=()=>({platform:'ios'});
  assert.equal(channel(legacy),'release');
  legacy.getSystemInfoSync=()=>({platform:'devtools'});
  assert.equal(channel(legacy),'develop');
  for(const unknown of [{},host(null,'new'),host(null,'release','other'),
    {...host(null,'release'),getDeviceInfo:()=>({})},
    {...host(null,'release'),getAccountInfoSync(){throw Error('unavailable');}},
    {...host(null,'release'),getDeviceInfo(){throw Error('unavailable');}}])
    assert.equal(channel(unknown),'unverified');
});

test('R2 storage / one device keeps independent progress, tutorial, receipts and preferences across restarts',()=>{
  const data=new Map(old);
  const channels=[['develop','develop'],['trial','trial'],['release','release'],['unknown','unverified']];
  for(const [i,[env,bank]] of channels.entries()){
    const wx=host(data,env),s=launch(wx),game=session(s);
    assert(!game.recoveryRequired,game.notice);
    assert.equal(game.stats.completed.length,0);
    assert.equal(game.stats.collected.length,0);
    assert.equal(game.economy.energy.value,game.config.energy.initial);
    assert.deepEqual(game.stats.inventory,game.config.initialTools);
    const tutorial=new CapturePractice(s,()=>{},()=>'',Date.now);
    assert(tutorial.shouldOffer(false));
    if(i%2===0)assert(tutorial.skip());
    s.set(music,String(i));
    s.set('receipt-isolation',bank);
    s.set('retired','temporary');
    s.remove('retired');
    for(let j=0;j<=i;j++){
      assert(game.start(entries[j].levelId).ok);
      for(const column of readStage51Proof(levels[j]).path)assert(game.pick(column).ok);
      assert.equal(game.outcome,'win');
    }
    check(wx,data,bank);
  }
  for(const [i,[env,bank]] of channels.entries()){
    const wx=host(data,env),s=launch(wx),game=session(s);
    assert(!game.recoveryRequired,game.notice);
    assert.deepEqual(game.stats.collected,entries.slice(0,i+1).map(a=>a.animalId));
    assert.equal(game.stats.completed.length,i+1);
    assert.equal(s.get(music),String(i));
    assert.equal(s.get('receipt-isolation'),bank);
    assert.equal(s.get(practiceFlag),i%2===0?'skipped':undefined);
    assert.equal(s.get('retired'),undefined);
    check(wx,data,bank);
  }
});

test('R2 storage / a corrupt or missing release journal never imports a trial or unprefixed bank',()=>{
  const data=new Map(old);
  const trial=session(launch(host(data,'trial')));
  assert(trial.start(entries[0].levelId).ok);
  const wx=host(data,'release'),s=launch(wx);
  assert(!session(s).recoveryRequired);
  s.set(key,'damaged');
  assert(!session(s).recoveryRequired); // healthy release backup
  s.remove(key);s.remove(key+'.previous');
  const before=new Map(data);
  assert(session(s).recoveryRequired);
  assert.deepEqual(data,before);
  assert(session(launch(host(data,'trial'))).resumable);
  check(wx,data,'release');
});

test('R2 storage / actual game bootstrap routes diagnostics, analytics, settings and saves through one prefix',async()=>{
  const bundle=await build({
    stdin:{resolveDir:source,contents:[
      "import {GameView} from './view.ts';",
      'GameView.prototype.draw=function(model){wx.observe(model);return false;};',
      "require('./main.ts');"
    ].join('\n')},
    define:{__WECHAT_DEV_ADS__:'false',__WECHAT_ENERGY__:'true',__STAGE51_LOCAL__:'false',
      __STAGE52_ART__:'true',__LEGACY_LEVEL_DIGESTS__:'{}',__FRIEND_RANK_MODE__:'"off"',
      __FRIEND_RANK_PROBE__:'false',__ZOO_REVIEW__:'false',__ZOO_STAGE2_REVIEW__:'false'},
    plugins:[{name:'first-launch-test',setup(b){
      b.onResolve({filter:/runtime-campaign\.json$/},()=>({path:'frozen',namespace:'first-launch'}));
      b.onLoad({filter:/.*/,namespace:'first-launch'},()=>({contents:JSON.stringify(entries.map(packStage)),loader:'json'}));
    }}],platform:'node',format:'iife',bundle:true,write:false
  });
  const data=new Map(old);
  for(const [env,platform,bank] of [['release','devtools','develop'],['trial','ios','trial'],['release','android','release'],['bad','ios','unverified']]){
    const wx=host(data,env,platform);
    let view;
    Object.assign(wx,{
      getWindowInfo:()=>({windowWidth:390,windowHeight:844,pixelRatio:2}),
      createCanvas:()=>({getContext:()=>({scale(){}})}),createImage:()=>({}),
      onTouchStart(){},onTouchEnd(){},onTouchCancel(){},onHide(){},onShow(){},
      observe(model){view=model;},showModal(m){assert.fail(m.title+' '+m.content);}
    });
    runInNewContext(bundle.outputFiles[0].text,{wx,structuredClone,console,setInterval:()=>1,setTimeout:()=>1,
      clearInterval(){},clearTimeout(){},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
    // videoAnalytics persists game_launch through its serial promise queue.
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(view.screen,'home');
    assert.equal(view.cards.length,210);
    assert.equal(view.cards.filter(c=>c.collected).length,0);
    assert(view.sound&&view.music&&view.haptics);
    for(const k of [diag,sound,music,HAPTIC_KEY,CONTENT_READY,key,'animal-catcher.wx.trial-time.v1','animal-catcher.wx.reward-video.events.v1'])
      assert(wx.seen.includes(prefix(bank)+k),k);
    check(wx,data,bank);
  }
});
