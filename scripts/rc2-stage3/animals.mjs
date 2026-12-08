import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {installClubProbe} from '../../wechat-minigame/tests/game-club-host.mjs';
import {chromium} from 'playwright-core';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const out=process.argv[2],v=JSON.parse(await readFile('wechat-minigame/art/rc2/visuals.json')),rows=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json'));
await mkdir(out,{recursive:true});const report={platform:'Windows Chrome, offline real production game.js, synthetic single-collection save, no real account',errors:[],movies:[],screens:[],touches:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try{for(const a of [...Object.keys(v.brands),rows.find(x=>x.categoryId==='zoo').animalId]){
 const card=rows.find(x=>x.animalId===a),key=v.brands[a]?.key??'ordinary-zoo';
 const seed={version:1,active:null,stats:{completed:[card.levelId],collected:[a],inventory:{extra:1,undo:1,net:1,grab:1}}};
 const h=await openHost(browser,{output:out,report,seed,beforeGame:installClubProbe});
 try{
  await h.label(card.name);await h.label('已捕捉 1 / 125');await h.page.waitForTimeout(1300);assert.deepEqual(await h.page.evaluate(()=>testProbe.imageErrors),[]);
  await h.shot(key);await h.movie(key,async()=>{await h.page.touchscreen.tap(191,414);await h.page.waitForTimeout(1100);return {animalId:a,name:card.name,island:v.animals[a]};});
 }finally{await h.close();}
}assert.deepEqual(report.errors,[]);}finally{await writeFile(join(out,'record.json'),JSON.stringify(report,null,2));await browser.close();}
