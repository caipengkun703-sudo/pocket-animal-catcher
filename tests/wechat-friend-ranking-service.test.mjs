import assert from 'node:assert/strict';
import test from 'node:test';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';

const {FriendRanking,rankingChannelAllowed}=await importTypeScript('wechat-minigame/src/friend-ranking.ts');
const tick=()=>new Promise(r=>setImmediate(r));
const KEY='animal-catcher.wechat.friend-ranking.v1';
const SCOPE='scope.WxFriendInteraction';
function fixture(options={}){
  const store=options.store??new Map(),messages=[],calls=[],events={};
  const model={score:options.count??2,authorized:undefined,privacy:true,network:'wifi',...options.model};
  const canvas={width:0,height:0};
  const context={canvas,postMessage(m){messages.push(m);}};
  const host={
    getPrivacySetting(o){calls.push('privacy');o.success({needAuthorization:model.privacy});},
    requirePrivacyAuthorize(o){calls.push('privacy-prompt');model.privacy=false;o.success({});},
    getSetting(o){calls.push('scope');o.success({authSetting:{[SCOPE]:model.authorized}});},
    authorize(o){assert.equal(o.scope,SCOPE);calls.push('scope-prompt');model.authorized=true;o.success({});},
    onNetworkStatusChange(fn){events.network=fn;},offNetworkStatusChange(){delete events.network;},
    getNetworkType(o){calls.push('network');o.success({networkType:model.network});},
    getOpenDataContext(){calls.push('domain');return context;},...options.host
  };
  const storage={get:k=>store.get(k),set:(k,v)=>store.set(k,v)};
  const page=new FriendRanking(host,storage,()=>model.score,()=>{},()=>123,options.diagnostic??false);
  page.resize(298,410,2);
  return {page,host,store,model,messages,calls,events,canvas};
}
async function join(f){
  f.page.open();assert.equal(f.page.state,'idle');
  f.page.participate();await tick();assert.equal(f.page.state,'shared');
}
test('review requires an actual develop/trial environment; production switch defaults to off',()=>{
  for(const env of ['develop','trial','release','',undefined]){
    const host={getAccountInfoSync:()=>({miniProgram:{envVersion:env}})};
    assert.equal(rankingChannelAllowed('review',host),env==='develop'||env==='trial');
    assert.equal(rankingChannelAllowed('off',host),false);
  }
  assert.equal(rankingChannelAllowed('review',{}),false);
  assert.equal(rankingChannelAllowed('review',{getAccountInfoSync(){throw Error();}}),false);
});
test('first launch and opening show a local prompt without a relationship call; double-tap joins only once',async()=>{
  const f=fixture();
  f.page.observe(2);f.page.open();await tick();assert.deepEqual(f.calls,[]);
  f.page.participate();f.page.participate();await tick();
  assert.deepEqual(f.calls,['network','privacy','privacy-prompt','privacy','scope','scope-prompt','domain']);
  assert.deepEqual(f.messages,[{channel:'friend-ranking-v1',type:'show',width:596,height:820,dpr:2,localCount:2,requestId:'3f-1'}]);
  assert.equal(f.canvas.width,596);assert.equal(f.page.sharedCanvas,f.canvas);
  assert.deepEqual(JSON.parse(f.store.get(KEY)),{participating:true,desired:2});
});
test('empty or max collections keep the actual count and avoid submission on repeat observations',async()=>{
  for(const count of [0,125]){
    const f=fixture({count});await join(f);
    const calls=f.calls.length;
    f.page.observe(count);f.page.observe(count);await tick();
    assert.equal(f.calls.length,calls);assert.equal(f.messages[0].localCount,count);
  }
});
test('participating players sync new formal collections outside the board without fetching or disclosing friends',async()=>{
  const f=fixture();await join(f);f.page.close();
  f.model.score=3;f.page.observe(3);f.model.score=4;f.page.observe(4);await tick();
  assert.equal(f.messages.filter(m=>m.type==='sync').length,1);
  const last=f.messages.at(-1);assert.equal(last.type,'sync');assert.equal(last.localCount,4);
  assert.deepEqual(Object.keys(last).sort(),['channel','localCount','requestId','type']);
  assert.equal(JSON.parse(f.store.get(KEY)).desired,4);
  const n=f.messages.length;f.page.observe(4);await tick();assert.equal(f.messages.length,n);
});
test('a fresh install never imports cloud assets or treats a saved high-water hint as collection truth',async()=>{
  const f=fixture({count:1,store:new Map([[KEY,JSON.stringify({participating:true,desired:104})]]),model:{authorized:true,privacy:false}});
  f.page.observe(1);await tick();assert.equal(f.messages[0].type,'sync');assert.equal(f.messages[0].localCount,1);
  assert.equal(f.model.score,1);
});
test('changed dimensions and list scrolling emit only geometry while a shown board is foregrounded',async()=>{
  const f=fixture();await join(f);
  f.page.resize(200,400,3);f.page.scroll(44);
  assert.deepEqual(f.messages.slice(-2),[{channel:'friend-ranking-v1',type:'resize',width:600,height:1200,dpr:3},{channel:'friend-ranking-v1',type:'scroll',dy:44}]);
  f.page.close();const n=f.messages.length;f.page.resize(190,300,2);f.page.scroll(8);
  assert.equal(f.messages.length,n);assert.equal(f.page.needsSharedCanvasFrames,false);assert.equal(f.page.sharedCanvas,undefined);
});
test('reopening and connectivity changes recheck grants and reload ranking once per transition',async()=>{
  const f=fixture();await join(f);f.page.close();f.page.open();await tick();
  assert.equal(f.messages.filter(m=>m.type==='show').length,2);
  f.model.network='none';f.events.network({isConnected:false});assert.equal(f.page.state,'network');assert.equal(f.page.sharedCanvas,undefined);
  f.model.network='wifi';f.events.network({isConnected:true});f.events.network({isConnected:true});await tick();
  assert.equal(f.messages.filter(m=>m.type==='show').length,3);assert.equal(f.calls.filter(x=>x==='scope-prompt').length,1);
});
test('no passive dialogs after privacy or relation permission is revoked during background',async()=>{
  for(const revoked of ['privacy','scope']){
    const f=fixture();await join(f);f.page.visibility(false);
    if(revoked==='privacy')f.model.privacy=true;else f.model.authorized=false;
    f.page.visibility(true);await tick();
    assert.equal(f.page.state,'denied');assert.equal(f.calls.filter(v=>v==='scope-prompt').length,1);
    assert.equal(f.calls.filter(v=>v==='privacy-prompt').length,1);assert.equal(f.messages.filter(v=>v.type==='show').length,1);
  }
});
test('return during native consent stops stale callbacks',async()=>{
  let deferred;
  const f=fixture({host:{requirePrivacyAuthorize(o){deferred=o;}}});
  f.page.open();f.page.participate();await tick();f.page.close();
  deferred.success({});await tick();assert.equal(f.page.opened,false);assert.deepEqual(f.messages,[]);assert.ok(!f.store.has(KEY));
});
test('rejection, unsupported SDK, offline and platform errors produce distinct recoverable states',async()=>{
  const cases=[
    [{host:{authorize:o=>o.fail({errCode:321,errMsg:'auth deny'})}},'denied','errCode=321'],
    [{host:{getPrivacySetting:undefined}},'unavailable','缺少'],
    [{model:{network:'none'}},'network','网络'],
    [{host:{getSetting:o=>o.fail({errno:88,errMsg:'wrong data'})}},'error','getSetting errno=88'],
    [{host:{getPrivacySetting:o=>o.success({})}},'unavailable','隐私授权状态']
  ];
  for(const [options,state,text] of cases){
    const f=fixture(options);f.page.open();f.page.participate();await tick();assert.equal(f.page.state,state);
    assert.ok(f.page.message.includes(text));assert.equal(f.messages.length,0);assert.ok(!f.store.size);
    f.page.close();assert.equal(f.page.opened,false);
  }
});

test('R1: 1026 stops before cloud and an explicit retry reads both grants anew',async()=>{
  const f=fixture({count:19,diagnostic:true,model:{privacy:false}});
  const msg='authorize:fail please go to mp to announce your privacy usage';
  f.host.authorize=o=>{assert.deepEqual(Object.keys(o).sort(),['fail','scope','success']);assert.equal(o.scope,SCOPE);o.fail({errno:1026,errMsg:msg});};
  f.page.open();f.page.participate();await tick();
  assert.deepEqual(f.messages,[]);assert.equal(f.store.size,0);
  assert.match(f.page.diagnosticText(),/authorize errno=1026 authorize:fail please go to mp/);
  f.model.authorized=true;f.page.participate();await tick();
  assert.deepEqual(f.calls,['network','privacy','scope','network','privacy','scope','domain']);
  assert.equal(f.messages[0].localCount,19);
});
test('R1: privacy callback success with outstanding consent cannot request friend scope',async()=>{
  const f=fixture({host:{requirePrivacyAuthorize:o=>o.success({})}});
  f.page.open();f.page.participate();await tick();
  assert.deepEqual(f.calls,['network','privacy','privacy']);assert.equal(f.page.state,'denied');
  assert.equal(f.messages.length,0);
});
