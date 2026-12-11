import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost,digest} from '../../wechat-minigame/tests/operations-host.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';

const [dir,proofs,destination]=process.argv.slice(2);
const dist=resolve(dir),out=resolve(destination);
const report={environment:'Windows Chrome, actual compiled review game.js and open-data files. WeChat SDK and cloud KV are isolated local fixtures, no real account or network.',errors:[],touches:[],steps:{}};
const levels=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const data=JSON.parse(await readFile(proofs)),level=levels[0],proof=data.rows[0];
assert(level.levelId===proof.levelId&&proof.proofPassed);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const initial=new Map();
const first=new OperationsSession(levels,initial,{catalogAnimals:levels});
assert.ok(first.start(level.levelId).ok);
for(const col of proof.fullPath.slice(0,-1))assert.ok(first.pick(col).ok);
assert.equal(first.stats.collected.length,0);
const domain=await readFile(join(dist,'ranking-open-data/index.js'),'utf8'),geometry=await readFile(join(dist,'ranking-open-data/geometry.js'),'utf8');
report.openDomainSha256=digest(Buffer.from(domain));
report.geometrySha256=digest(Buffer.from(geometry));
report.levelId=level.levelId;report.animalId=level.animalId;report.proofSteps=proof.fullPath.length;report.fingerprint=proof.fingerprint;
function sdk(initial,domain,geometry){
  const MAIN='animal-catcher.wechat.player.v2';
  for(const [k,v] of initial)localStorage.setItem(k,v);
  const qa=window.rankCollectionQA={events:[],score:undefined,failSave:false};
  function count(){
    let save=JSON.parse(localStorage.getItem(MAIN)||'null');
    if(save?.type==='wx-chunks')save=JSON.parse(Array.from({length:save.count},(_,i)=>localStorage.getItem(MAIN+'.'+save.bank+'.'+i)).join(''));
    return Object.keys(save?.player?.unlocked??{}).length;
  }
  function record(what,fields={}){qa.events.push({what,durableCount:count(),...fields});}
  const write=wx.setStorageSync;
  wx.setStorageSync=(k,v)=>{
    if(qa.failSave&&(k===MAIN||k.startsWith(MAIN+'.'))){record('injected-storage-error');throw Error('isolated fixture: device storage unavailable');}
    write(k,v);
    if(k===MAIN)record('write-save');
  };
  wx.getAccountInfoSync=()=>({miniProgram:{envVersion:'develop'}});
  wx.getNetworkType=o=>o.success({networkType:'wifi'});
  wx.getPrivacySetting=o=>o.success({needAuthorization:false});
  wx.getSetting=o=>o.success({authSetting:{'scope.WxFriendInteraction':true}});
  let receiver;
  const shared=document.createElement('canvas');
  const native={getSharedCanvas:()=>shared,onMessage:f=>{receiver=f;},
    getUserCloudStorage:o=>{record('read-self');o.success({KVDataList:qa.score===undefined?[]:[{key:'animal_collection_count_v1',value:String(qa.score)}]});},
    setUserCloudStorage:o=>{qa.score=Number(o.KVDataList[0].value);record('write-score',{score:qa.score});o.success({});},
    getUserInfo:o=>o.success({data:[{openId:'fixture-self'}]}),
    getFriendCloudStorage:o=>{record('read-friends');o.success({data:[]});}
  };
  const mod={exports:{}};new Function('module','exports',geometry)(mod,mod.exports);
  new Function('wx','require',domain)(native,()=>mod.exports);
  wx.getOpenDataContext=()=>({canvas:shared,postMessage(m){
    record('post',{type:m.type,localCount:m.localCount});
    receiver(m);
  }});
}
const before={toString:()=>`function(){(${sdk.toString()})(${JSON.stringify([...initial])},${JSON.stringify(domain)},${JSON.stringify(geometry)})}`};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--disable-background-timer-throttling']});
let h;
try{
  h=await openHost(browser,{directory:dist,output:dirname(out),report,beforeGame:before});
  const events=()=>h.page.evaluate(()=>rankCollectionQA.events);
  const count=async()=>Object.keys((await h.saved()).player.unlocked).length;
  await h.tap('排行榜');await h.tap('参与上榜');
  await h.page.waitForFunction(()=>rankCollectionQA.score===0);
  await h.tap('返回');await h.tap('继续上次挑战');await h.label('捕捉进度');await h.page.waitForTimeout(650);
  const start=(await events()).length;
  const last=proof.fullPath.at(-1);
  await h.page.evaluate(()=>{rankCollectionQA.failSave=true;});
  await h.pick(last);await h.page.waitForFunction(()=>rankCollectionQA.events.some(e=>e.what==='injected-storage-error'));
  await h.page.waitForTimeout(450);
  const failed=(await events()).slice(start);
  assert.equal(await count(),0);assert.ok(failed.filter(e=>e.what==='injected-storage-error').length>=2);
  assert.ok(!failed.some(e=>e.what==='write-score'||e.type==='sync'));
  report.steps.failedSave={localCount:await count(),cloudCount:await h.page.evaluate(()=>rankCollectionQA.score),injectedSaveErrors:failed.filter(e=>e.what==='injected-storage-error').length,syncs:0};
  const retryMark=(await events()).length;
  await h.page.evaluate(()=>{rankCollectionQA.failSave=false;});
  await h.pick(last);await h.label('捕捉成功！');
  await h.page.waitForFunction(()=>rankCollectionQA.score===1);
  const won=(await events()).slice(retryMark);
  const writeAt=won.findIndex(e=>e.what==='write-save'&&e.durableCount===1);
  const syncAt=won.findIndex(e=>e.type==='sync'&&e.localCount===1);
  const cloudAt=won.findIndex(e=>e.what==='write-score'&&e.score===1);
  assert.ok(writeAt>=0&&syncAt>writeAt&&cloudAt>syncAt);
  assert.equal(won.filter(e=>e.type==='sync').length,1);
  assert.ok(!won.some(e=>e.what==='read-friends'||e.type==='show'));
  report.steps.firstWin={localCount:await count(),cloudCount:await h.page.evaluate(()=>rankCollectionQA.score),events:won};
  await h.tap('返回首页');await h.page.waitForTimeout(640);await h.tap('关卡选择');
  await h.tap('家养');await h.tap('1');await h.label('捕捉进度');await h.page.waitForTimeout(610);
  const replayMark=(await events()).length;
  for(const col of proof.fullPath){
    const before=await h.session();assert.ok(before);
    const id=before.runtime.queue[col][0].id;
    let ok=false;
    for(let i=0;i<18;i++){
      await h.pick(col,0,{delay:115});const saved=await h.session();
      if(!saved||saved.runtime.queue[col][0]?.id!==id){ok=true;break;}
    }
    assert.ok(ok,'Failed replaying column '+col+', '+id);
  }
  await h.label('捕捉成功！');await h.page.waitForTimeout(300);
  const replay=(await events()).slice(replayMark),save=await h.saved();
  assert.equal(await count(),1);assert.equal(Object.values(save.settlements).filter(a=>a.status==='won'&&a.levelId===level.levelId).length,2);
  assert.ok(!replay.some(e=>e.type==='sync'||e.type==='show'||e.what==='write-score'||e.what==='read-friends'));
  report.steps.replay={realTouchProofSteps:proof.fullPath.length,wonSettlements:2,localCount:1,cloudCount:await h.page.evaluate(()=>rankCollectionQA.score),syncs:0,cloudWrites:0};
  report.totalCloudWrites=(await events()).filter(e=>e.what==='write-score').map(e=>e.score);
  assert.deepEqual(report.totalCloudWrites,[0,1]);assert.equal(report.errors.length,0);
  report.passed=true;await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(report,null,2));console.log(out,report.binary.sha256);
}finally{await h?.close();await browser.close();}
