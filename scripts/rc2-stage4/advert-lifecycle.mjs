import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {productionAdUnits} from '../../wechat-minigame/production-ads.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {installAdvertProbe} from '../v100-rc/advert-host.mjs';
const output=process.argv[2],units=await productionAdUnits(),route=await rescueInputs();
const levels=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
const report={host:'Chrome offline / WeChat API substitute; no real advertising',browser:browser.version(),touches:[],errors:[],cases:[]};
const labels={revive:'▷ 看视频继续捕捉',energy:'▷ 视频补充体力 +2',undo:'撤回',extra:'增加槽位',grab:'随手拿',net:'捕捉网'};
try{
 for(const [scene,label] of Object.entries(labels)){
  const h=await openHost(browser,{output,report,beforeGame:installAdvertProbe});
  try{
   const storage=new Map(),config=structuredClone(DEFAULT_CONFIG);config.energy.initial=2;
   config.initialTools={undo:0,extra:0,grab:0,net:0};
   const g=new OperationsSession(levels,storage,{config,catalogAnimals:levels});
   if(scene!=='energy'){assert(g.start(levels[0].levelId).ok);for(const c of scene==='revive'?route.prefix:scene==='undo'?[2]:[])assert(g.pick(c).ok);}
   storage.set('animal-catcher.wechat.capture-practice.v1','completed');
   await h.page.evaluate(rows=>{localStorage.clear();for(const [k,v] of rows)localStorage.setItem(k,v);},[...storage]);
   await h.page.reload();
   if(scene==='energy')await h.tap('+');else{await h.tap('继续上次挑战');await h.page.waitForTimeout(750);}
   const pos=await h.label(label);await h.tap(label);
   for(let i=0;i<3;i++)await h.page.touchscreen.tap(Math.round(pos.x),Math.round(pos.y));
   assert.deepEqual(await h.page.evaluate(()=>adProbe.shows),[units[scene]]);
   const start=await h.page.evaluate(()=>{testProbe.hide.forEach(fn=>fn());return performance.now();});
   await h.page.waitForTimeout(150);
   const soundOffset=await h.page.evaluate(()=>{adProbe.close(true);return adProbe.sounds.length;});
   await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));
   await h.page.waitForTimeout(650);
   const save=await h.saved(),records=Object.values(save.economy.ads);
   assert.equal(records.length,1);assert.equal(records[0].scene,scene);assert.equal(records[0].claimed,true);
   assert.equal(save.economy.ledger.filter(r=>r.id===records[0].id).length,1);
   if(scene==='energy'){assert.equal(save.economy.energy.value,4);await h.tap('稍后再说');await h.label('开始捕捉');}
   else {
     const s=await h.session();
     if(scene==='revive')assert.equal(s.revives,1);
     if(scene==='extra')assert.equal(s.runtime.slots.length,6);
     if(scene==='grab'){await h.label('随手拿：选择可见捕捉球');await h.pick(0,1);}
     else await h.label('捕捉进度');
     await h.page.touchscreen.tap(368,90);await h.label('退出挑战');
   }
   await h.page.waitForTimeout(300);
   const audio=await h.page.evaluate(i=>adProbe.sounds.slice(i),soundOffset);
   assert(audio.some(e=>e.action==='playing'&&e.path==='home.mp3'),'BGM resume / '+scene);
   assert(audio.some(e=>e.action==='playing'&&e.path!=='home.mp3'),'SFX after foreground / '+scene);
   report.cases.push({scene,rapidTaps:4,nativeShows:1,duplicateClose:true,rewardCount:1,background:true,receipt:records[0].id,media:audio,returnThroughControlMs:await h.page.evaluate(t=>performance.now()-t,start)});
  }finally{await h.close();}
 }
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await browser.close();await writeFile(join(output,'ad-lifecycle.json'),JSON.stringify(report,null,2));}
