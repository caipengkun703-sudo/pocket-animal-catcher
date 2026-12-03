import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {preview} from 'vite';
import {servePlayer} from '../v0242/serve-player.mjs';

const out=resolve(process.env.AC_QA_OUTPUT ?? 'docs/v0262.1/diagonal','dialogs');await mkdir(out,{recursive:true});
const server=await servePlayer({port:0});
const dev=await preview({configFile:false,logLevel:'error',build:{outDir:resolve('dist')},preview:{host:'127.0.0.1',port:0}});
const base='http://127.0.0.1:'+dev.httpServer.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
const report={browser:browser.version(),environment:'Windows, Chrome headless; mobile viewports emulated',cases:[]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1,`${a} != ${b}`);
async function measure(page,name,locator){
  await locator.waitFor();const result=await locator.evaluate(dialog=>{
    const rect=e=>{const {x,y,width:w,height:h}=e.getBoundingClientRect();return {x,y,w,h};};
    const group=dialog.querySelector('.confirm-actions,.modal-actions');
    return {title:dialog.querySelector('h2').innerText,text:dialog.querySelector('p').innerText,
      card:rect(dialog),buttons:[...group.querySelectorAll('button')].map(b=>({label:b.innerText,...rect(b)})),
      aligned:[dialog.querySelector('h2'),dialog.querySelector('p')].every(e=>getComputedStyle(e).textAlign==='center'),
      size:[innerWidth,innerHeight]};
  });
  const {card,buttons:[a,b],size:[w,h]}=result;
  near(card.x+card.w/2,w/2);near(card.y+card.h/2,h/2);assert.ok(result.aligned);
  near(a.w,b.w);near(a.h,b.h);near(a.y,b.y);near((a.x+b.x+b.w)/2,w/2);
  near(b.x-a.x-a.w,10);assert.ok(a.h>=44);
  await page.screenshot({path:join(out,name+'.png')});report.cases.push({name,...result});
}
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const page=await ctx.newPage();page.setDefaultTimeout(9000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(server.origin+'/play/');await page.locator('#frontStart:enabled').waitFor();
 await page.locator('#frontLevels').tap();await page.locator('[data-level-id]').first().tap();
 await page.locator('body.screen-game').waitFor();await page.reload();
 await page.locator('#frontSettings').tap();await page.locator('.more-settings > summary').click();
 const abandon=page.getByRole('button',{name:'放弃未结束挑战',exact:true});await abandon.tap();
 const exit=page.getByRole('dialog',{name:'退出当前挑战？'});
 await measure(page,'web-exit-390',exit);await exit.getByText('继续挑战',{exact:true}).tap();
 await abandon.tap();await exit.getByText('退出挑战',{exact:true}).tap();
 await page.getByRole('button',{name:'放弃未结束挑战',exact:true}).waitFor({state:'hidden'});
 const settings=async()=>{
   await page.locator('#frontSettings').click();
   const more=page.locator('.more-settings');if(!await more.evaluate(e=>e.open))await more.locator(':scope > summary').click();
   if(!await page.locator('details.player-save-panel').evaluate(e=>e.open))await page.locator('.player-save-panel summary').click();
 };
 const backup=async()=>{
   const download=page.waitForEvent('download');
   await page.getByRole('button',{name:'导出完整存档'}).click();
   return JSON.parse(await readFile(await (await download).path(),'utf8'));
 };
 const upload=async(snapshot)=>page.getByLabel('完整存档文件').setInputFiles({
   name:'player-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snapshot))
 });
 await settings();const original=await backup();
 await page.locator('#frontMusic').click();const changed=await backup();
 assert.notEqual(original.data.preferences.music,changed.data.preferences.music);
 await upload(original);const restore=page.getByRole('dialog',{name:'恢复本地存档？'});
 await measure(page,'web-save-restore-390',restore);
 await restore.getByRole('button',{name:'取消',exact:true}).click();await restore.waitFor({state:'hidden'});
 const retained=await backup();assert.equal(retained.data.preferences.music,changed.data.preferences.music);
 await upload(original);const refresh=page.waitForEvent('load');
 await restore.getByRole('button',{name:'确定',exact:true}).click();await refresh;
 await page.locator('#frontStart:enabled').waitFor();await settings();
 const restored=await backup();assert.equal(restored.data.preferences.music,original.data.preferences.music);
 assert.deepEqual(restored.data.player,original.data.player);
 report.restore={original:original.data.preferences.music,changed:changed.data.preferences.music,afterCancel:retained.data.preferences.music,afterAccept:restored.data.preferences.music,playerEqual:true};
 await ctx.close();

 const test=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const previewPage=await test.newPage();previewPage.setDefaultTimeout(9000);previewPage.on('pageerror',e=>errors.push(e.message));
 const fixture=JSON.parse(await readFile('levels/level-01.json','utf8'));
 await previewPage.addInitScript(level=>sessionStorage.setItem('animal-catcher-editor-preview',JSON.stringify(level)),fixture);
 await previewPage.goto(base+'/game/?preview=1');await previewPage.locator('#frontStart:enabled').tap();
 await previewPage.locator('body.screen-game').waitFor();await previewPage.locator('#reset').tap();
 const restart=previewPage.getByRole('dialog',{name:'重新开始挑战？'});await measure(previewPage,'playtest-restart-320',restart);
 await restart.getByText('继续挑战',{exact:true}).tap();await previewPage.locator('#reset').tap();
 await restart.getByText('重新开始',{exact:true}).tap();await restart.waitFor({state:'hidden'});await test.close();

 const editor=await browser.newPage({viewport:{width:1010,height:720}});editor.setDefaultTimeout(9000);editor.on('pageerror',e=>errors.push(e.message));
 await editor.goto(base+'/editor/');await editor.getByRole('button',{name:'新建',exact:true}).click();
 await editor.getByRole('button',{name:'创建草稿',exact:true}).click();
 await editor.getByRole('button',{name:'清空画布',exact:true}).click();
 const clear=editor.getByRole('dialog',{name:'清空画布',exact:true});await measure(editor,'editor-confirm',clear);
 await clear.getByText('取消',{exact:true}).click();await clear.waitFor({state:'hidden'});
 await editor.getByRole('button',{name:'正式关卡管理',exact:true}).click();
 const published=()=>editor.evaluate(()=>new Promise((resolve,reject)=>{
   const q=indexedDB.open('animal-catcher-operations-v1');q.onerror=()=>reject(q.error);
   q.onsuccess=()=>{const db=q.result,tx=db.transaction('published'),record=tx.objectStore('published').get('current');
     tx.oncomplete=()=>{db.close();resolve(record.result??null);};tx.onerror=()=>reject(tx.error);};
 }));
 const prior=await published();
 await editor.getByRole('button',{name:'发布到本地正式游戏',exact:true}).click();
 const publishing=editor.getByRole('dialog',{name:'确认操作'});await measure(editor,'editor-publish-confirm',publishing);
 await publishing.getByRole('button',{name:'取消',exact:true}).click();await publishing.waitFor({state:'hidden'});
 assert.deepEqual(await published(),prior);report.publication={cancelPreservedPublishedDirectory:true};
 await editor.close();
 assert.deepEqual(errors,[]);report.errors=errors;report.passed=true;
}finally{
 await writeFile(join(out,'web.json'),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();await dev.close();
}
console.log('Measured player, standalone playtest and editor confirmation dialogs and exercised their buttons.');
