import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';

const entry='wechat-minigame/src/ranking-probe.ts';
const {RankingProbe:ClosedProbe,formalScore}=await importTypeScript(entry);
// Exercise the future authorized path exclusively inside this Node fixture.
const lab=await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',write:false,define:{__FRIEND_DATA_APPROVED__:'true'}});
const {RankingProbe}=await import('data:text/javascript;base64,'+Buffer.from(lab.outputFiles[0].contents).toString('base64'));
const openSource=await readFile(new URL('../wechat-minigame/ranking-open-data/index.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const key='animal_collection_count_v1';
function surface(){
  const text=[];
  const ctx={save(){},restore(){},scale(){},clearRect(){text.length=0;},fillRect(){},strokeRect(){},drawImage(){},beginPath(){},moveTo(){},arc(){},arcTo(){},closePath(){},fill(){},rect(){},clip(){},fillText(t){text.push(t);},measureText(t){return {width:[...t].length*7};}};
  return {ctx,text,canvas:{width:320,height:480,getContext(){return ctx;}}};
}
function app(overrides={},Probe=RankingProbe){
  const sent=[],logs=[],s=surface(),view={width:390,height:844,top:48,left:0,right:0,bottom:34};
  const ok=(name,result)=>o=>{logs.push(name);o.success(result);};
  const wx={
    getPrivacySetting:ok('privacy',{needAuthorization:true}),
    requirePrivacyAuthorize:ok('agree',{}),
    getSetting:ok('settings',{authSetting:{}}),
    authorize:o=>{logs.push(o.scope);o.success({});},
    getOpenDataContext:()=>{logs.push('domain');return {canvas:s.canvas,postMessage:m=>sent.push(m)};},
    ...overrides
  };
  const ui=new Probe(wx,()=>7,()=>{});
  const draw=()=>ui.draw(s.ctx,view,2);
  draw();return {ui,wx,logs,sent,draw,text:s.text,view};
}
function domain(state={},overrides={}){
  const s=surface(),calls=[];
  let onMessage;
  const cloud=state;
  const wx={getSharedCanvas(){return s.canvas;},onMessage(fn){onMessage=fn;},
    getUserCloudStorage(o){calls.push('self');o.success({KVDataList:cloud.items??[]});},
    setUserCloudStorage(o){calls.push('set');cloud.items=[...o.KVDataList];o.success({});},
    getFriendCloudStorage(o){calls.push('friends');o.success({data:cloud.friends??[]});},
    ...overrides
  };
  const require=createRequire(new URL('../wechat-minigame/ranking-open-data/index.js',import.meta.url));
  vm.runInNewContext(openSource,{wx,require,setTimeout,clearTimeout},{filename:'ranking-open-data/index.js'});
  return {...s,calls,send:m=>onMessage(m),cloud,wx};
}
const kv=value=>[{key,value:String(value)}];
const row=(id,name,n)=>({openid:id,nickname:name,KVDataList:kv(n)});
test('current AppID gate remains closed even with every authorization and cloud API available',async()=>{
  const settings=JSON.parse(await readFile(new URL('../wechat-minigame/ranking-release.json',import.meta.url)));
  assert.deepEqual(settings,{networkProfile:'networked',friendRankingReviewEnabled:true,friendRankingPlatformApproved:false});
  const a=app({},ClosedProbe);
  a.ui.act('open');a.draw();a.ui.act('read');a.ui.act('read');await tick();
  a.ui.visibility(false);a.ui.visibility(true);await tick();a.draw();
  assert.ok(a.text.join('').includes('单机模式'));assert.deepEqual(a.logs,[]);assert.deepEqual(a.sent,[]);
  assert.equal(a.ui.needsSharedCanvasFrames,false);
  a.ui.act('back');assert.equal(a.ui.opened,false);
});
test('score counts distinct official assets only at zero, one and 125',()=>{
  const catalog=Array.from({length:125},(_,i)=>({animalId:'animal-'+i}));
  assert.equal(formalScore(['tutorial','display-fox'],catalog),0);
  assert.equal(formalScore(['animal-0','tutorial','animal-0'],catalog),1);
  assert.equal(formalScore([...catalog.map(a=>a.animalId),'fake'],catalog),125);
});
test('opening probe and normal home do not access cloud, authorize or read friends',()=>{
  const a=app();a.ui.act('open');a.draw();a.ui.visibility(false);a.ui.visibility(true);
  assert.deepEqual(a.logs,[]);assert.deepEqual(a.sent,[]);
});
test('explicit participation verifies both grants then sends only score and geometry',async()=>{
  const a=app();a.ui.act('open');a.draw();a.ui.act('read');a.ui.act('read');await tick();
  assert.deepEqual(a.logs,['privacy','agree','settings','scope.WxFriendInteraction','domain']);
  assert.deepEqual(a.sent.map(m=>m.type),['size','read']);
  assert.deepEqual(a.sent[1],{type:'read',score:7});
  assert.ok(a.sent[0].width>0&&a.sent[0].dpr===2);
});
test('disabled authorization, cancellation, missing API and native network errors cannot open a domain',async()=>{
  for(const [overrides,expect] of [
    [{getSetting:o=>o.success({authSetting:{'scope.WxFriendInteraction':false}})},'已关闭'],
    [{requirePrivacyAuthorize:o=>o.fail({errCode:271,errMsg:'cancel'})},'errCode=271'],
    [{getPrivacySetting:undefined},'不支持'],
    [{getPrivacySetting:o=>o.fail({errno:8,errMsg:'network'})},'errno=8'],
    [{getPrivacySetting:o=>o.success({})},'未返回'],
  ]){
    const a=app(overrides);a.ui.act('open');a.ui.act('read');await tick();a.draw();
    assert.equal(a.sent.length,0);assert.ok(a.text.join('').includes(expect));
    a.ui.act('back');assert.equal(a.ui.opened,false);
  }
});
test('leaving during consent blocks every late callback',async()=>{
  let callback;
  const a=app({getPrivacySetting:o=>{callback=o;}});a.ui.act('open');a.ui.act('read');
  a.ui.act('back');callback.success({needAuthorization:false});await tick();
  assert.deepEqual(a.sent,[]);assert.deepEqual(a.logs,[]);
});
test('foreground rechecks permissions without prompting or reading after revocation',async()=>{
  const a=app();a.ui.act('open');a.ui.act('read');await tick();
  a.ui.visibility(false);a.ui.visibility(true);await tick();a.draw();
  assert.equal(a.logs.filter(x=>x==='agree').length,1);
  assert.equal(a.sent.filter(x=>x.type==='read').length,1);
  assert.ok(a.text.join('').includes('待授权'));
});
test('open data context reads before write, deduplicates commits and never lowers a known high score',async()=>{
  const a=domain();a.send({type:'read',score:0});await tick();a.send({type:'read',score:0});await tick();
  a.send({type:'read',score:125});await tick();a.send({type:'read',score:1});await tick();
  assert.deepEqual(a.calls,['self','set','friends','self','friends','self','set','friends','self','friends']);
  assert.equal(a.cloud.items[0].key,key);assert.equal(a.cloud.items[0].value,'125');
});
test('malformed cloud history and failure reading cloud both preserve existing data',async()=>{
  for(const n of ['02','126','-1','2.0','',null]){
    const a=domain({items:[{key,value:n}]});a.send({type:'read',score:6});await tick();
    assert.deepEqual(a.calls,['self']);assert.ok(a.text.join('').includes('已有成绩格式无效'));
  }
  const a=domain({},{getUserCloudStorage:o=>o.fail({errno:8,errCode:31,errMsg:'network'})});
  a.send({type:'read',score:6});await tick();assert.deepEqual(a.calls,[]);
  assert.match(a.text.join(''),/getUserCloudStorage errno=8 errCode=31 network/);
});
test('empty, failed and populated friend reads have distinct visual states',async()=>{
  const a=domain();a.send({type:'read',score:0});await tick();
  assert.ok(a.text.join('').includes('暂无好友成绩'));
  const b=domain({},{getFriendCloudStorage:o=>o.fail({errCode:9,errMsg:'denied'})});
  b.send({type:'read',score:0});await tick();
  assert.ok(b.text.join('').includes('getFriendCloudStorage errCode=9'));assert.ok(!b.text.join('').includes('暂无好友成绩'));
  const c=domain({},{setUserCloudStorage:o=>o.fail({errno:47,errMsg:'timeout'})});
  c.send({type:'read',score:0});await tick();assert.ok(c.text.join('').includes('setUserCloudStorage errno=47'));
  assert.ok(!c.calls.includes('friends'));
});
test('open data draws real returned rows with competition ranking and truncated names',async()=>{
  const a=domain({friends:[row('a','一'.repeat(90),125),row('b','二',125),row('c','三',120),row('d','未知',999)]});
  a.send({type:'read',score:1});await tick();
  const text=a.text.slice(a.text.lastIndexOf('微信开放数据域'));
  assert.deepEqual(text.filter(t=>/^\d+$/.test(t)),['1','1','3']);assert.ok(text.some(t=>t.endsWith('…')));
  assert.ok(!text.includes('未知'));
});
test('serialized in-flight write and close/reopen preserve the newest score and prevent stale rows',async()=>{
  let hold;
  const a=domain({},{setUserCloudStorage(o){if(!hold){hold=o;return;}a.cloud.items=o.KVDataList;o.success({});}});
  a.send({type:'read',score:2});await tick();a.send({type:'hide'});a.send({type:'read',score:3});await tick();
  assert.deepEqual(a.calls,['self']);a.cloud.items=hold.KVDataList;hold.success({});await tick();
  assert.equal(a.cloud.items[0].value,'3');assert.deepEqual(a.calls,['self','self','friends']);
  const after=a.calls.length;a.send({type:'read',score:126});a.send({type:'read',score:-1});await tick();
  assert.equal(a.calls.length,after);
});
