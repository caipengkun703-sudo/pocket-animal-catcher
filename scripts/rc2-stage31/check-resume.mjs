import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [output]=process.argv.slice(2);
const roster=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json'));
const seed={version:1,active:null,stats:{completed:roster.slice(0,5).map(x=>x.levelId),
  collected:roster.slice(0,5).map(x=>x.animalId),inventory:{extra:1,undo:1,net:1,grab:1}}};
const report={platform:'Windows Chrome, compiled production game.js, isolated v1 save and wx hide/show callbacks',errors:[],touches:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const h=await openHost(browser,{output,report,seed});
try{
 const start=await h.label('开始捕捉');
 await h.page.touchscreen.tap(start.x,start.y);await h.page.touchscreen.tap(start.x,start.y);
 async function suspend(){await h.page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));await h.page.waitForTimeout(90);await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));await h.page.waitForTimeout(240);}
 await suspend();await h.label('捕捉进度');
 let saved=await h.saved(),game=await h.session();
 assert.equal(game.levelId,roster[5].levelId);assert.equal(Object.keys(saved.economy.sessions).length,1);
 assert.equal(game.chargeable,true);const initial=saved.economy.energy.value;
 const proofs=JSON.parse(await readFile('docs/rc2-stage3/evidence/proofs/final-levels.json'));
 await h.pick(proofs.rows[5].fullPath[0]);assert.equal((await h.session()).started,true);
 await h.page.touchscreen.tap(365,90);await h.tap('退出挑战');await h.label('退出当前挑战？');
 const confirm=await h.label('退出挑战');await h.page.touchscreen.tap(confirm.x,confirm.y);await h.page.touchscreen.tap(confirm.x,confirm.y);
 await suspend();await h.label('开始捕捉');
 await h.page.reload();await h.label('开始捕捉');
 saved=await h.saved();assert.equal(saved.economy.energy.value,initial-1);
 const receipts=Object.values(saved.settlements);assert.equal(receipts.length,1);assert.equal(receipts[0].id,game.id);
 assert.equal(Object.keys(saved.player.completed).length,5);assert.equal(Object.keys(saved.player.unlocked).length,5);
 assert.deepEqual(report.errors,[]);
 Object.assign(report,{level:game.levelId,challenge:game.id,initial,afterReload:saved.economy.energy.value,numberOfSettlements:receipts.length,previousCollections:5});
 await writeFile(output+'/resume.json',JSON.stringify(report,null,2));
 console.log('one challenge, one settlement; after restart energy',initial,'->',saved.economy.energy.value);
}finally{await h.close();await browser.close();}
