import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {installCanvasHost} from './canvas-host.mjs';
import {readReleaseEntries} from '../build.mjs';
const dist=resolve('wechat-minigame/dist'), output=resolve('docs/v0261.1/comparison/wechat');
const tmp=await mkdtemp(join(tmpdir(),'ac-visual-'));const shell=join(tmp,'preview.html');
await mkdir(output,{recursive:true});
await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><base href="'+pathToFileURL(dist+'/').href+'"><style>*{margin:0}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style><body><script src="game.js"></script>');
const entries=await readReleaseEntries(),cards=JSON.parse(await readFile('wechat-minigame/generated/campaign.json','utf8'));
const packages=JSON.parse(await readFile(join(dist,'game.json'))).subpackages.map(x=>x.name);
const browser=await chromium.launch({channel:'chrome'}),key='animal-catcher.wechat.player.v1';
const report={source:'Production WeChat game.js, Windows Chrome with local WeChat API adapter, screenshots cropped to drawable area',chrome:browser.version(),digest:createHash('sha256').update(await readFile(join(dist,'game.js'))).digest('hex'),viewport:[390,844],crop:{x:0,y:69,width:390,height:757},errors:[],shots:[],touches:0};
async function context(seed){
 const ctx=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:1,offline:true});
 await ctx.addInitScript(installCanvasHost,{prefix:key,packages,seed});
 await ctx.addInitScript(()=>{window.testReads=[];const old=Storage.prototype.getItem;
   Storage.prototype.getItem=function(k){window.testReads.push(k);return old.call(this,k);};
   localStorage.setItem('animal-catcher-tutorial-v1:wechat','{"completed":["T01"],"skipped":false}');
   wx.createOffscreenCanvas=({width,height})=>new OffscreenCanvas(width,height);});
 const page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(e.message));await page.goto(pathToFileURL(shell).href);
 return {ctx,page};
}
const labels=p=>p.evaluate(()=>testProbe.labels);
async function find(p,t){await p.waitForFunction(t=>testProbe.labels.some(a=>a.t===t),t,{timeout:8000});return (await labels(p)).find(a=>a.t===t);}
async function tap(p,t){const a=await find(p,t);await p.touchscreen.tap(Math.round(a.x),Math.round(a.y));}
async function snap(p,name){await p.screenshot({path:join(output,name+'.png'),clip:report.crop});report.shots.push(name);}
const saved=p=>p.evaluate(k=>JSON.parse(wx.getStorageSync(k)),key);
const compiled=await build({entryPoints:['wechat-minigame/src/web-layout.ts'],bundle:true,format:'esm',write:false});
const {webBattleLayout}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const queueCoords=async()=>webBattleLayout(390,757).queue.map(c=>({x:c[0].x+c[0].w/2,y:69+c[0].y+c[0].h/2}));
async function pick(p,q,c){await p.touchscreen.tap(Math.round(q[c].x),Math.round(q[c].y));report.touches++;}
try{
 const {ctx,page:p}=await context(null);await find(p,'开始捕捉');await p.waitForFunction(path=>testProbe.art.includes(path),cards[0].silhouette);
 assert.ok(!(await labels(p)).some(l=>/教学/.test(l.t)));await snap(p,'home');
 await tap(p,'设置');await find(p,'背景音乐：开');await snap(p,'settings');
 await tap(p,'返回');await tap(p,'关卡选择');await find(p,'可以挑战');await p.waitForFunction(path=>testProbe.art.includes(path),cards[1].silhouette);await snap(p,'levels');
 await tap(p,'返回');await tap(p,'开始捕捉');await find(p,'捕捉槽位');await snap(p,'initial');
 const q=await queueCoords(p),game=(await saved(p)).active;assert.equal(game.levelId,cards[0].levelId);
 await pick(p,q,2);await p.waitForTimeout(350);await snap(p,'capture');await p.waitForTimeout(1300);
 await tap(p,'重开');for(let i=0;i<5;i++){await pick(p,q,0);}
 await find(p,'挑战失败！');await snap(p,'lose');
 await tap(p,'重新挑战');for(const col of entries[0].proof.path){await pick(p,q,col);await p.waitForTimeout(28);}
 assert.deepEqual((await saved(p)).stats.completed,[cards[0].levelId]);
 await p.waitForFunction(()=>testProbe.labels.some(a=>a.t==='新动物解锁！'),null,{timeout:65000});await p.waitForTimeout(700);await snap(p,'win');
 let final=await saved(p);assert.deepEqual(final.stats.completed,[cards[0].levelId]);assert.deepEqual(final.stats.collected,[cards[0].animalId]);
 const old=JSON.stringify(final);await p.reload();await find(p,'开始捕捉');assert.equal(JSON.stringify(await saved(p)),old);
 assert.deepEqual(await p.evaluate(()=>testReads.filter(k=>k.includes('tutorial'))),[]);report.upgradeTutorialKeyIgnored=true;
 assert.equal(await p.evaluate(()=>localStorage.getItem('animal-catcher-tutorial-v1:wechat')),'{"completed":["T01"],"skipped":false}');
 await ctx.close();
 const prior=cards.slice(0,4),seed={version:1,stats:{completed:prior.map(x=>x.levelId),collected:prior.map(x=>x.animalId),inventory:{undo:3,extra:3,grab:3,net:3}},active:null};
 const {ctx:c2,page:p2}=await context(seed);await tap(p2,'开始捕捉');await find(p2,'捕捉槽位');assert.equal((await saved(p2)).active.levelId,cards[4].levelId);await snap(p2,'bond');
 await c2.close();assert.equal(report.shots.length,8);assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
 await writeFile(join(output,'record.json'),JSON.stringify(report,null,2));await browser.close();await unlink(shell);await rmdir(tmp);
}
