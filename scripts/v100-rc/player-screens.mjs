import {openStage} from '../../wechat-minigame/packed-level.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {chromium} from 'playwright-core';
import {openHost,digest} from '../../wechat-minigame/tests/operations-host.mjs';
import {installClubProbe} from '../../wechat-minigame/tests/game-club-host.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';

const out=resolve('docs/v100-rc/screenshots');await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const report={scope:'Genuine Windows Chrome Canvas rendering of the packaged WeChat player. Local WeChat APIs and an isolated QA save. No personal identifiers; no ad impressions.',browser:browser.version(),errors:[],touches:[],screens:[]};
const stages=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json','utf8')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const readProfile=async()=>new Map(JSON.parse(gunzipSync(await readFile('docs/v0301/qa/v0300-mid-zoo-121.json.gz'))));
async function useProfile(h,storage){
  await h.page.evaluate(entries=>{for(const [k,v] of entries)localStorage.setItem(k,v);},[...storage]);await h.page.reload();
}
async function shot(h,name){
  await h.page.waitForTimeout(220);
  const png=await h.page.screenshot({path:join(out,name+'.png')});
  report.screens.push({name,sha256:digest(png)});
}
let h;
try{
  h=await openHost(browser,{output:out,report,beforeGame:installClubProbe});
  await h.label('已捕捉 0/125');
  await h.page.waitForFunction(()=>testProbe.art.some(p=>p.includes('domestic-001')));
  await h.page.locator('img[alt="游戏圈"]').evaluate(img=>img.decode());
  await shot(h,'01-home');
  const storage=await readProfile();const game=new OperationsSession(stages,storage,{catalogAnimals:stages});
  assert(game.exitChallenge().ok);
  assert(game.start(stages[109].levelId).ok);
  await useProfile(h,storage);
  await h.label('继续上次挑战');await h.tap('我的动物');
  await h.label('已收集 120 / 125 种规划动物');
  await h.page.waitForFunction(()=>testProbe.art.filter(p=>p.includes('collection')).length>=3);
  await shot(h,'02-collection');
  await h.tap('返回');await h.tap('继续上次挑战');await h.label('捕捉槽位');
  assert.equal((await h.session()).level.levelId??(await h.session()).levelId,stages[109].levelId);
  await shot(h,'03-zoo-battle');
  report.fixture='Actual V0.30.0 five-category QA save with 120 earned animals. Level 110 started via the production OperationsSession.';
  assert.deepEqual(report.errors,[]);
}finally{await writeFile(join(out,'capture-record.json'),JSON.stringify(report,null,2)+'\n');await h?.close();await browser.close();}
