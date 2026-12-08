import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {installClubProbe} from '../../wechat-minigame/tests/game-club-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {chromium} from 'playwright-core';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const [mode,directory,base]=process.argv.slice(2),old=mode==='before',out=join(base,mode);
await mkdir(out,{recursive:true});
const report={mode,method:'Windows Chrome running the actual compiled WeChat game.js with a local platform adapter; offline isolated saves.',screens:[],movies:[],errors:[],touches:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
report.browser=browser.version();
const states=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json','utf8')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
let h;
const pause=ms=>h.page.waitForTimeout(ms);
async function fresh(){await h?.close();h=await openHost(browser,{directory,output:out,report,beforeGame:installClubProbe});await h.label('开始捕捉');}
async function load(save){
 await h.page.evaluate(pairs=>{localStorage.clear();for(const [k,v] of pairs)localStorage.setItem(k,v);},[...save]);
 await h.page.reload();await h.label('继续上次挑战');await h.tap('继续上次挑战');await pause(800);
}
const game=(storage)=>new OperationsSession(states,storage,{catalogAnimals:states});
async function prepare(path){const s=new Map(),g=game(s);assert(g.start(states[0].levelId).ok);for(const col of path)assert(g.pick(col).ok);return s;}
const shot=async name=>{await pause(260);await h.shot(name);assert.deepEqual(await h.page.evaluate(()=>testProbe.imageErrors),[]);};
try{
 await fresh();await pause(900);await shot('home');report.homeImageReads=await h.page.evaluate(()=>testProbe.localReads);
 await h.tap('设置');await shot('settings');await h.tap(old?'关闭':'完成');
 await h.tap('+');await shot('energy');await h.tap(old?'关闭':'稍后再说');
 await h.tap('关卡选择');await shot('levels');await h.tap('返回');
 await h.tap('我的动物');await shot('album');await h.tap('001 · 小鸡');await shot('detail');await h.tap(old?'关闭':'返回图鉴');await h.tap('返回');
 if(old){await h.tap('开始捕捉');await shot('battle');}
 else{
   await h.movie('iris-and-parallel',async()=>{
     await h.tap('开始捕捉');await h.label('捕捉进度');await pause(600);await shot('battle');
     const route=JSON.parse(await readFile(join(base,'../proofs/final-levels.json'),'utf8')).rows[0].fullPath;
     for(const col of route.slice(0,4))await h.pick(col,0,{delay:55});
     await pause(1400);await h.page.touchscreen.tap(368,90);await h.tap('退出挑战');await h.tap('退出挑战');await pause(720);
     await h.label('开始捕捉');return {level:states[0].levelId,columns:route.slice(0,4)};
   });
 }
 if(!old){
   const queue=[[]];let found;
   for(let i=0;i<queue.length&&!found&&i<180;i++){
     const path=queue[i],save=await prepare(path);
     for(let a=0;a<4&&!found;a++){
       const mid=new Map(save),one=game(mid);one.resume();const first=one.pick(a);if(!first.ok||one.outcome!=='play')continue;
       if(path.length<4)queue.push([...path,a]);
       const colors=new Set(first.events.map(e=>e.color));if(!colors.size||one.runtime.slots.filter(Boolean).length>=4)continue;
       for(let b=0;b<4;b++){
         const two=game(new Map(mid));two.resume();const second=two.pick(b);
         if(second.ok&&second.events.some(e=>!colors.has(e.color))){found={path,a,b,colors:[...colors,...new Set(second.events.map(e=>e.color))]};break;}
       }
     }
   }
   assert(found,'Two legal turns with different flying colors');
   await fresh();await load(await prepare(found.path));await h.page.evaluate(()=>window.particleFrames=[]);
   await h.movie('multi-capture',async()=>{
     await h.pick(found.a,0,{delay:70});await h.pick(found.b,0,{delay:70});await pause(1500);
     const frames=await h.page.evaluate(()=>particleFrames.filter(f=>new Set(f.colors).size>=2).length);
     assert.ok(frames>0,'Native Canvas must actually paint two particle colors in the same frame');
     return {...found,framesWithParallelColors:frames};
   });
 }
 await fresh();
 const route=await rescueInputs();
 const proof=JSON.parse(await readFile(join(base,'../proofs/final-levels.json'),'utf8')).rows[0].fullPath;
 async function finalClick(col,rectOld){
   if(!old){await h.pick(col,0);return;}
   const x=Math.round((col+.5)*91+13);await h.page.touchscreen.tap(x,rectOld);
 }
 if(!old){await load(await prepare(proof.slice(0,-1)));await finalClick(proof.at(-1));await h.label('捕捉成功！');await shot('win');}
 else {await load(await prepare(proof.slice(0,-1)));await finalClick(proof.at(-1),664);await h.label('新动物解锁！');await shot('win');}
 await fresh();await load(await prepare(route.prefix));await h.label(old?'挑战受阻 · 失败救援':'还有机会！');await shot('rescue');
 if(old){await h.tap('放弃挑战');await h.label('挑战失败！');await shot('lose');}
 if(!old){
   await fresh();
   // Prepare an isolated, previously rescued challenge through the same ledger.
   // No production ad API is called by this offline fixture.
   const {createAdService}=await import('../../packages/economy/ad-service.mjs');
   let found=false;
   for(let trial=0;trial<18&&!found;trial++){
     const practiceSave=await prepare(route.prefix),{DEFAULT_CONFIG}=await import('../../packages/economy/config.mjs');
     const g=new OperationsSession(states,practiceSave,{catalogAnimals:states,config:{...DEFAULT_CONFIG,simulatedAds:true}});assert(g.resume().ok);
     const fixture={kind:'simulated',async play({onState}){await onState('playing');return 'completed';}};
     const reward=await createAdService(g.adStore,fixture).show('revive',g.challenge);assert.equal(reward.status,'rewarded');
     for(let step=0;step<65;step++){
       const cols=[0,1,2,3].filter(c=>g.canSelect(c,0));if(!cols.length)break;
       const col=cols[(step*7+trial)%cols.length],prior=new Map(practiceSave);assert(g.pick(col).ok);
       if(g.outcome==='lose'){
         await load(prior);await h.pick(col);await h.label('下次一定行！');await shot('lose');found=true;break;
       }
       if(g.outcome==='win')break;
     }
   }
   assert(found,'No final-failure UI captured');
   await fresh();
   const original=new Map(JSON.parse(gunzipSync(await readFile('docs/v0301/qa/v0300-mid-zoo-121.json.gz'))));
   await h.page.evaluate(p=>{for(const [k,v] of p)localStorage.setItem(k,v);},[...original]);await h.page.reload();
   await h.label('继续上次挑战');await h.tap('关卡选择');await h.tap('动物园');await shot('chapter-zoo');
 }
 assert.deepEqual(report.errors,[]);
}finally{await writeFile(join(out,'record.json'),JSON.stringify(report,null,2));await h?.close();await browser.close();}
