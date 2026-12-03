import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {bounds,assertLayout} from './layout-check.mjs';
import {staticHost} from './static-host.mjs';
const base='docs/v0250/browser',channel=process.argv[2]??'chrome',out=base+'/'+channel;
await mkdir(out,{recursive:true});
const server=await staticHost({prefix:channel==='chrome'?'/':'/games/animals/',tls:true});
const browser=await chromium.launch({channel,args:['--ignore-certificate-errors'],ignoreDefaultArgs:['--disable-back-forward-cache']});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2,
  ignoreHTTPSErrors:true,reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
const page=await context.newPage();page.setDefaultTimeout(18000);const errs=[],requests=new Set();
page.on('pageerror',e=>errs.push(e.message));context.on('request',r=>{if(r.url().startsWith('http'))requests.add(new URL(r.url()).origin);});
const report={browser:browser.version(),channel,root:new URL(server.url).pathname,tls:'self-signed loopback QA',realPhone:false,steps:[],errors:errs};
const b=name=>page.getByRole('button',{name,exact:true});
const ready=async()=>{await page.locator('#bundledContentStatus[data-offline-ready=true]').waitFor({state:'attached'});await page.locator('#replayTutorial').waitFor({state:'attached'});};
async function file(btn,name){
  const wait=page.waitForEvent('download');await b(btn).click();const download=await wait;await download.saveAs(out+'/'+name);return readFile(out+'/'+name,'utf8');
}
async function home(){await page.locator('.front-page.active [data-home]').click();}
const screenshot=name=>page.screenshot({path:out+'/'+name+'.png'});
async function readGame(name){
 return page.evaluate(async name=>{
   const db=await new Promise((ok,no)=>{const q=indexedDB.open(name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
   try{return await Promise.all(['player','economy'].map(s=>new Promise((ok,no)=>{const q=db.transaction(s).objectStore(s).get('current');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);})));}finally{db.close();}
 },name);
}
try{
 await page.goto(server.url);await ready();await page.locator('#replayTutorial').waitFor({state:'attached'});
 const skip=b('跳过教学');if(await skip.isVisible())await skip.click();await page.locator('#frontLevels').tap();
 assert.equal(await page.locator('#levelCards button').count(),100);assert.equal(await page.locator('#levelCards button:enabled').count(),1);await home();
 await page.locator('#frontSettings').tap();await b('复制游戏链接').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),server.url);
 report.nativeShareAvailable=await page.evaluate(()=>typeof navigator.share==='function');
 // Exercise an unsupported system share surface without handing a URL to an external recipient.
 await page.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:undefined}));
 await b('分享游戏').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),server.url);
 await page.evaluate(()=>delete navigator.share);report.shareClipboardFallback=true;
 await b('玩家反馈').click();const d=page.locator('.research-dialog[open]');
 for(const [k,v] of Object.entries({fun:'4',smoothness:'5',art:'4',difficulty:'适中',returnIntent:'不确定'}))await d.locator('[name="'+k+'"]').selectOption(v);
 await d.locator('[name=problems]').fill('自动化验收样本');await d.locator('[name=suggestions]').fill('仅用于验证导出');
 await b('保存反馈').click();await b('关闭').click();await page.reload();await ready();await page.locator('#frontSettings').tap();await b('玩家反馈').tap();
 assert.equal(await d.locator('[name=problems]').inputValue(),'自动化验收样本');const feedback=JSON.parse(await file('导出反馈','qa-feedback.json'));assert.equal(feedback.scope,'official');
 await screenshot('feedback');await b('关闭').click();
 await page.locator('details.experience-settings summary').click();const before=await readGame('animal-catcher-operations-v1-expert100');
 await page.getByRole('link',{name:'进入内部玩家测试'}).click();await ready();await page.locator('#frontSettings').click();
 await b('玩家反馈').click();assert.equal(await d.locator('[name=problems]').inputValue(),'');await b('关闭').click();
 for(const name of ['unlimitedEnergy','simulatedAds','anyLevel'])await page.locator('[name="'+name+'"]').check();
 await page.locator('[name=tutorial]').uncheck();await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),b('应用内测选项').tap()]);await ready();await page.locator('#frontLevels').tap();
 assert.equal(await page.locator('#levelCards button:enabled').count(),100);const selected=page.locator('#levelCards button').last();await selected.tap();
 await page.waitForSelector('body.screen-game');await page.locator('#queue > button:enabled').first().tap();
 await page.waitForFunction(()=>!document.getElementById('hint').disabled && !document.querySelector('.flight,.pixel-flight'));
 report.portrait=[];
 for(const [width,height] of [[320,568],[360,640],[375,667],[390,844],[393,852],[430,932]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const layout=await bounds(page);assertLayout(layout);report.portrait.push(layout);
   if(channel==='chrome')await screenshot('portrait-'+width+'x'+height);
 }
 await page.setViewportSize({width:844,height:390});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.setViewportSize({width:390,height:844});await screenshot('challenge');
 await page.locator('#gameHome').click();await page.waitForSelector('body:not(.screen-game)');
 await b('道具背包').tap();await page.getByRole('button',{name:'测试广告获取 +1'}).first().tap();await page.locator('dialog[open]').filter({hasText:'测试广告 ·'}).waitFor();await screenshot('mock-ad');await b('提前关闭').tap();
 await page.locator('dialog[open]').filter({hasText:'道具背包'}).waitFor();await b('关闭').tap();
 await page.goto('about:blank');await page.goto(server.url+'?campaign=internal');await ready();await page.locator('#frontSettings').tap();
 await page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'qa-private-marker'})));
 const exported=JSON.parse(await file('导出行为 JSON','qa-events.json'));await file('导出行为 CSV','qa-events.csv');
 for(const type of ['game_launch','game_exit','level_enter','ball_select','challenge_settled','ad_start','ad_cancel'])assert.ok(exported.events.some(e=>e.type===type),type);
 const fault=exported.events.find(e=>e.type==='client_error');assert.deepEqual(fault.params,{kind:'script'});assert.ok(!JSON.stringify(exported).includes('qa-private-marker'));
 assert.ok(exported.events.every(e=>e.gameVersion==='0.25.0'));const summary=JSON.parse(await file('导出测试摘要 JSON','qa-summary.json'));assert.equal(summary.levels[0].exits,1);
 await screenshot('test-settings');
 await b('重置测试玩家存档').click();
 const reset=page.getByRole('dialog',{name:'重置测试玩家存档？',exact:true});
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),reset.getByRole('button',{name:'确定',exact:true}).click()]);await ready();
 const after=await readGame('animal-catcher-operations-v1-expert100');assert.deepEqual(after,before);
 await page.goto(server.url);await ready();await context.setOffline(true);await page.reload();await ready();await page.locator('#frontStart').tap();await page.waitForSelector('body.screen-game');await page.locator('#queue > button:enabled').first().tap();
 await page.waitForFunction(()=>!document.getElementById('hint').disabled&&!document.querySelector('.flight,.pixel-flight'));await context.setOffline(false);
 report.steps=['100 levels and ordinary unlocking','copied URL','saved feedback across reload and exported','independent test configuration, any-level touch challenge and orientation','explicit simulator cancellation','exported events and session summary','test reset retained formal records','offline reload and touch, reconnect'];
 assert.deepEqual(errs,[]);assert.deepEqual([...requests],[new URL(server.url).origin]);report.passed=true;
} catch(e){report.failure=e.message;await screenshot('failure');throw e;}
finally{await writeFile(out+'/result.json',JSON.stringify(report,null,2));await browser.close();await server.close();}
