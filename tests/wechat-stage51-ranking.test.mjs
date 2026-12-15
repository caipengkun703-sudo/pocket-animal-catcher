import assert from 'node:assert/strict';
import test from 'node:test';
import {keyList,marker} from '../scripts/v1531/expected.mjs';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';

const {formalScore}=await importTypeScript('wechat-minigame/src/ranking-probe.ts');
const {FriendRanking}=await importTypeScript('wechat-minigame/src/friend-ranking.ts');
const {FriendRankingPage}=await importTypeScript('wechat-minigame/src/friend-ranking-page.ts');
const source=new URL('../wechat-minigame/ranking-open-data/index.js',import.meta.url);
const code=await readFile(source,'utf8');
const legacy='animal_collection_count_v1',expanded='animal_collection_count_v2';
const stateKey='animal-catcher.wechat.friend-ranking.v1';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const kv=(key,n)=>({key,value:String(n)});
const person=(id,...fields)=>({openid:id,nickname:id,KVDataList:fields});

// Exercise the actual message handler and SDK callback order against in-memory data only.
function domain(values=[],friends=[],hooks={}){
  let handler;
  const calls=[],texts=[],cloud=new Map(values.map(v=>[v.key,v.value]));
  const ctx=new Proxy({
    clearRect(){texts.length=0;},fillText(value){texts.push(value);},
    measureText(name){return {width:name.length*7};},
  },{get:(obj,k)=>k in obj?obj[k]:()=>{}});
  const canvas={width:350,height:501,getContext:()=>ctx};
  const wx={
    getSharedCanvas:()=>canvas,onMessage(fn){handler=fn;},
    getUserCloudStorage(o){
      calls.push(['own',...o.keyList]);
      o.success({KVDataList:o.keyList.filter(key=>cloud.has(key)).map(key=>kv(key,cloud.get(key)))});
    },
    setUserCloudStorage(o){
      for(const {key,value} of o.KVDataList){calls.push(['write',key,value]);cloud.set(key,value);}
      o.success({});
    },
    getFriendCloudStorage(o){calls.push(['friends',...o.keyList]);o.success({data:friends});},
    getUserInfo(o){calls.push(['identity']);o.success({data:[{openId:'self'}]});},
    ...hooks
  };
  vm.runInNewContext(code,{wx,require:createRequire(source),setTimeout,clearTimeout,__RANK_RELEASE__:true});
  const send=(n,type='sync',catalogTotal=210)=>handler({type,catalogTotal,channel:'friend-ranking-v1',localCount:n,dpr:1,width:350,height:501});
  return {canvas,send,handler,calls,texts,cloud};
}

function service(board,{score=126,desired=125,participating=true,privacy=false,scope=true,net='wifi'}={}){
  const store=new Map([[stateKey,JSON.stringify({participating,desired})]]);
  const model={score,privacy,scope,net};
  const events=[],messages=[],shares=[];
  const storage={get:k=>store.get(k),set:(k,v)=>store.set(k,v)};
  const host={
    getNetworkType(o){events.push('network');o.success({networkType:model.net});},
    getPrivacySetting(o){events.push('privacy');o.success({needAuthorization:model.privacy});},
    getSetting(o){events.push('scope');o.success({authSetting:{'scope.WxFriendInteraction':model.scope}});},
    requirePrivacyAuthorize(){events.push('prompt');throw Error('Unexpected consent request');},
    authorize(){events.push('prompt');throw Error('Unexpected friend prompt');},
    shareAppMessage(payload){shares.push(payload);},
    getOpenDataContext(){
      events.push('domain');
      return {canvas:board.canvas,postMessage(msg){messages.push(msg);board.handler(msg);}};
    }
  };
  const args=[host,storage,()=>model.score];
  const create=()=>new FriendRanking(...args,()=>{},Date.now,false,210);
  return {create,args,events,messages,model,shares,stored:()=>JSON.parse(store.get(stateKey))};
}

test('Stage5.1 ranking counts stable IDs across the whole catalog exactly once, including sample IDs',async()=>{
  const {levels:catalog}=JSON.parse(await readFile(new URL('../campaign/v120-stage51/index.json',import.meta.url),'utf8'));
  assert.equal(catalog.length,210);assert.equal(catalog[125].animalId,'sample-S01');
  const ids=catalog.map(a=>a.animalId);
  for(const n of [0,19,124,125,126,175,176,209,210]){
    const owned=ids.slice(0,n);
    assert.equal(formalScore([...owned,...owned,'unknown','tutorial-00',null,125],catalog.slice().reverse()),n);
  }
});

test('Stage5.1 full page wiring emits the expanded size only for a 210-entry catalog',async()=>{
  for(const [total,count] of [[125,125],[210,126],[210,210]]){
    const board=domain(),s=service(board,{score:count});
    const p=new FriendRankingPage(...s.args,total,()=>{});
    p.observe(count);await tick();
    assert.deepEqual(s.events,['network','privacy','scope','domain']);
    assert.equal(s.messages[0].localCount,count);
    assert.equal(s.messages[0].catalogTotal,total===210?210:undefined);
    assert.deepEqual(board.calls.at(-1),['write',count===210?expanded:count===126?marker(126):legacy,String(count)]);
    p.act('share');assert.deepEqual(s.shares,[]);
    const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(t,k)=>k in t?t[k]:()=>{}});
    p.draw(ctx,{width:390,height:844,top:47,bottom:32,left:0,right:0},2);
    p.act('open');await tick();
    assert.ok(board.texts.includes('已捕捉 '+count+'/'+total));
    p.act('share');assert.equal(s.shares.length,1);
    assert.equal(s.shares[0].title,'我已经捕捉了'+count+'种动物，你能超过我吗？');
  }
});

test('Stage5.1 domain honors score boundaries and retains the last value visible to V1.1.0',async()=>{
  const b=domain();
  for(const n of [0,19,124,125,126,175,176,209,210]){
    b.send(n);await tick();
    assert.equal(b.cloud.get(marker(n)),String(n));
    assert.equal(b.cloud.get(legacy),n<125?undefined:'125');
    assert.equal(b.cloud.get(expanded),n<210?undefined:'210');
  }
  assert.equal(b.cloud.get(legacy),'125');
  assert.equal(b.cloud.get(expanded),'210');
  const writes=b.calls.filter(x=>x[0]==='write').length;
  b.send(210);await tick();
  b.send(125,'sync',125);await tick();
  assert.equal(b.calls.filter(x=>x[0]==='write').length,writes);
  assert.deepEqual(b.calls.at(-1),['own',legacy]);
  assert.ok(b.calls.every(x=>x[0]!=='friends'&&x[0]!=='identity'));
});

test('Stage5.1 old and new records compete in one board, duplicate IDs merge, ties keep competition ranks',async()=>{
  const b=domain([kv(legacy,125),kv(expanded,210)],[
    person('old',kv(legacy,125)),person('self',kv(legacy,125),kv(expanded,210)),
    person('peer',kv(expanded,210)),person('old',kv(legacy,5)),person('invalid',kv(expanded,211))
  ]);
  b.send(126,'show');await tick();
  assert.deepEqual(b.calls,[['own',...keyList],['friends',...keyList],['identity']]);
  assert.deepEqual(b.texts.filter(t=>/^第 \d 名$/.test(t)),['第 1 名','第 1 名','第 3 名']);
  assert.ok(b.texts.includes('我的排名：第1名')&&b.texts.includes('已捕捉 126/210'));
  assert.ok(!b.texts.includes('invalid'));
  assert.equal(b.cloud.get(expanded),'210');
});

test('Stage5.1 prior desired count is retained locally but never grants animals or authorizes a cloud score',async()=>{
  const b=domain([kv(legacy,125)]),s=service(b,{score:19});
  const p=s.create();
  p.observe(19);await tick();
  assert.deepEqual(s.stored(),{participating:true,desired:125});
  assert.equal(s.messages[0].localCount,19);
  assert.deepEqual(b.calls,[['own',...keyList]]);
  s.model.score=126;
  p.observe(126);p.observe(126);await tick();
  assert.deepEqual(s.stored(),{participating:true,desired:126});
  assert.equal(b.calls.filter(x=>x[0]==='write').length,1);
  const next=s.create();s.model.score=125;next.observe(125);await tick();
  assert.equal(s.stored().desired,126);
  assert.equal(b.cloud.get(marker(126)),'126');assert(!b.cloud.has(expanded));
});

test('Stage5.1 no opt-in, revoked permissions and offline conditions never invoke the cloud or prompt passively',async()=>{
  for(const options of [{participating:false},{scope:false},{privacy:true},{net:'none'}]){
    const b=domain(),s=service(b,options),p=s.create();
    p.observe(126);p.open();await tick();
    assert.ok(!s.events.includes('domain')&&!s.events.includes('prompt'));assert.deepEqual(b.calls,[]);
    assert.equal(s.stored().participating,options.participating!==false);
    if(options.net==='none'){
      s.model.net='wifi';p.visibility(false);p.visibility(true);await tick();
      assert.equal(b.cloud.get(marker(126)),'126');assert(!b.cloud.has(expanded));
    }
  }
});

test('Stage5.1 rejects out-of-range counts, unknown sizes and corrupt historical fields without writes',async()=>{
  const b=domain();
  for(const n of [-1,211,1.1,'126',NaN,null]){b.send(n);b.send(n,'show');}
  b.send(126,'show',125);b.send(127,'sync',1000);b.send(210,'sync','210');await tick();
  assert.deepEqual(b.calls,[]);
  for(const kvs of [[kv(legacy,126)],[kv(expanded,211)],[kv(expanded,1),kv(expanded,2)],[kv(legacy,'-1')]]){
    const broken=domain([],[],{getUserCloudStorage:o=>o.success({KVDataList:kvs})});
    broken.send(210);await tick();assert.deepEqual(broken.calls,[]);
  }
});

test('Stage5.1 late reads after suspend cannot overwrite a legitimate newer high score',async()=>{
  let old;
  const b=domain([],[],{getUserCloudStorage:o=>{old=o;}});
  b.send(126);await tick();
  b.handler({channel:'friend-ranking-v1',type:'suspend'});
  old.success({KVDataList:[]});await tick();
  assert.deepEqual(b.calls,[]);
  b.send(176);await tick();old.success({KVDataList:[kv(expanded,210)]});await tick();
  assert.deepEqual(b.calls,[]);
});

test('Stage5.1 a stale low read cannot trigger a write below an observed record in the same session',async()=>{
  let read=0;
  const b=domain([],[],{getUserCloudStorage:o=>{
    o.success({KVDataList:read++?[kv(legacy,1)]:[kv(expanded,209)]});
  }});
  b.send(126);await tick();
  b.send(176);await tick();
  assert.deepEqual(b.calls,[]);
  b.send(210);await tick();
  assert.deepEqual(b.calls,[['write',marker(210),'210'],['write',expanded,'210']]);
});

test('Stage5.1 the extended score never enters a legacy message or becomes a fictitious capped score',async()=>{
  const b=domain();
  b.send(210);await tick();
  assert.equal(b.cloud.has(legacy),false);
  b.handler({type:'sync',channel:'friend-ranking-v1',localCount:19});await tick();
  assert.deepEqual(b.calls,[['own',...keyList],['write',marker(210),'210'],['write',expanded,'210'],['own',legacy],['write',legacy,'19']]);
  assert.equal(b.cloud.get(expanded),'210');
});
