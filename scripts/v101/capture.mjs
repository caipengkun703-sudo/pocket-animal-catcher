import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
const [root,mode,directory]=process.argv.slice(2),out=join(root,mode);await mkdir(out,{recursive:true});
const entries=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const proofs=JSON.parse(await readFile(join(root,'proofs/final-levels.json'))).rows;
const {palePixel}=await importTypeScript('wechat-minigame/src/polish-paint.ts');
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const rank=entries.map((r,i)=>({i,name:r.name,count:r.level.board.cells.filter(c=>c>=0&&palePixel(r.level.palette[c])).length})).sort((a,b)=>b.count-a.count).slice(0,3);
const report={mode,platform:'Windows Chrome offline, actual packaged WeChat game.js; isolated QA saves, instrumented vibration (no physical actuator).',errors:[],screens:[],movies:[],touches:[],rank};
function instrument(){
 const t=window.polishProbe={motor:[],audio:[]};
 wx.getAppBaseInfo=()=>({SDKVersion:'3.8.0'});
 wx.vibrateShort=({type})=>t.motor.push({at:performance.now(),type});
 const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){t.audio.push({at:performance.now(),path:this.src.split('/').pop()});return play.call(this);};
}
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
let h;
try{
 h=await openHost(browser,{directory,output:out,report,beforeGame:instrument});
 const wait=n=>h.page.waitForTimeout(n);
 async function shot(name){await wait(280);await h.shot(name);}
 async function profile(i,last=false){
  const store=new Map(),prior=entries.slice(0,i);store.set('animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{completed:prior.map(v=>v.levelId),collected:prior.map(v=>v.animalId),inventory:{undo:2,extra:2,grab:2,net:2}}}));
  const g=new OperationsSession(entries,store,{catalogAnimals:entries});assert(g.start(entries[i].levelId).ok);
  if(last)for(const c of proofs[i].fullPath.slice(0,-1))assert(g.pick(c).ok);
  await h.page.evaluate(rows=>{localStorage.clear();for(const [k,v] of rows)localStorage.setItem(k,v);},[...store]);await h.page.reload();await h.tap('继续上次挑战');await h.label('捕捉进度');await wait(720);
 }
 await h.label('开始捕捉');await wait(800);await shot('home');if(mode==='after'){await h.label('赤狐');assert.deepEqual(await h.page.evaluate(()=>polishProbe.motor),[]);}
 for(const r of rank){await profile(r.i);await shot('pale-'+(r.i+1));}
 await profile(8);
 await h.page.touchscreen.tap(365,90);await h.label('完成');await shot('battle-settings');
 if(mode==='after'){
  await h.label('微信小游戏 V1.0.1');await h.tap('震动反馈');assert.equal(await h.page.evaluate(()=>localStorage.getItem('animal-catcher.wechat.preferences.haptics.v1')),'off');
  await h.tap('完成');await h.pick(proofs[8].fullPath[0]);await wait(800);assert.equal(await h.page.evaluate(()=>polishProbe.motor.length),0);
  await h.page.reload();assert.equal(await h.page.evaluate(()=>localStorage.getItem('animal-catcher.wechat.preferences.haptics.v1')),'off');
  await h.label('赤狐');await h.tap('设置');await h.tap('震动反馈');await h.tap('完成');
  await h.movie('fox-home-switch',async()=>{await h.label('赤狐');await wait(500);await h.tap('›');await h.label(entries[0].name);await wait(650);await h.tap('设置');await h.tap('完成');await h.label(entries[0].name);await h.tap('‹');await h.label('赤狐');await wait(750);return {initial:'赤狐',switched:entries[0].name,modalPreserved:true};});
 }
 await profile(0);
 const path=proofs[0].fullPath;
 async function flights(){for(const c of path.slice(0,3))await h.pick(c,0,{delay:110});await wait(1400);return {columns:path.slice(0,3),motor:await h.page.evaluate(()=>polishProbe.motor)};}
 if(mode==='after'){await h.movie('parallel-capture-180ms',flights);const a=await h.page.evaluate(()=>polishProbe.motor);assert(a.length>2);report.minHapticGapMs=Math.min(...a.slice(1).map((p,i)=>p.at-a[i].at));assert(report.minHapticGapMs>=179);report.captureCalls=a;}
 await profile(0,true);await h.pick(path.at(-1));await h.label('捕捉成功！');await h.label('已加入动物图鉴');await wait(680);await shot('success');
 report.finish=await h.page.evaluate(()=>polishProbe);const media=report.finish.audio.filter(m=>m.path==='win.mp3');assert(media.length>=1);
 if(mode==='after'){assert.equal(media.length,1);assert.equal(report.finish.motor.at(-1).type,'medium');assert.equal(report.finish.motor.filter(v=>v.type==='medium').length,1);}
 await h.tap('下一关');await h.label('捕捉进度');await wait(650);assert.equal(await h.page.evaluate(()=>polishProbe.audio.filter(x=>x.path==='win.mp3').length),media.length);
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(out,'record.json'),JSON.stringify(report,null,2));await h?.close();await browser.close();}
