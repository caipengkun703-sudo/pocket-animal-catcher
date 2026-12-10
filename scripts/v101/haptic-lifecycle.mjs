import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {installAdvertProbe} from '../v100-rc/advert-host.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
const root=process.argv[2],report={host:'Offline production game.js; physical motor and video service replaced only in QA host',touches:[],errors:[],cases:{}};
const cfg=structuredClone(DEFAULT_CONFIG);cfg.initialTools={undo:0,extra:0,grab:0,net:0};
const entries=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts'), route=await rescueInputs();
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});let h;
try{
 const hook=new Function('('+installAdvertProbe.toString()+')();window.motorCalls=[];wx.vibrateShort=o=>motorCalls.push({type:o.type,at:performance.now()})');
 h=await openHost(browser,{output:root,report,beforeGame:hook});
 const wait=n=>h.page.waitForTimeout(n),calls=()=>h.page.evaluate(()=>motorCalls.length);
 async function seed(input){const storage=new Map(),s=new OperationsSession(entries,storage,{config:cfg,catalogAnimals:entries});assert(s.start(entries[0].levelId).ok);for(const c of input)assert(s.pick(c).ok);
 storage.set('animal-catcher.wechat.capture-practice.v1','completed');await h.page.evaluate(v=>{localStorage.clear();for(const [k,s] of v)localStorage.setItem(k,s);},[...storage]);await h.page.reload();await h.tap('继续上次挑战');await wait(750);}
 await seed([]);await h.pick(0,2);await h.tap('撤回');await wait(450);assert.equal(await calls(),0);assert.equal(await h.page.evaluate(()=>adProbe.shows.length),0);report.cases.invalidPickAndUndo=0;
 await h.tap('增加槽位');assert.equal(await h.page.evaluate(()=>adProbe.shows.length),1);await wait(400);assert.equal(await calls(),0);
 await h.page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));await h.page.evaluate(()=>adProbe.close(true));await wait(400);assert.equal(await calls(),0);
 await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));await wait(450);assert.equal((await h.session()).runtime.slots.length,6);assert.equal(await calls(),1);report.cases.rewardAfterForeground={duringAd:0,hidden:0,onUse:1};
 await h.tap('增加槽位');await wait(240);assert.equal(await calls(),1);
 await seed(route.prefix);await h.label('还有机会！');assert.equal(await calls(),0);await h.tap('返回首页');await h.label('开始捕捉');await wait(700);assert.equal(await calls(),0);report.cases.failureAndHome=0;
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(root,'haptic-lifecycle.json'),JSON.stringify(report,null,2));await h?.close();await browser.close();}
