import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0280/release');
const browser=await chromium.launch({channel:'chrome'});
const report={environment:'Windows Chrome; offline WeChat canvas host; scripted input; no human participants',touches:[],errors:[],screens:[]};
const h=await openHost(browser,{output,report});
async function exportFromHome(){
  await h.page.evaluate(()=>{wx.setClipboardData=({data,success})=>{window.trialJSON=JSON.parse(data);success();};});
  await h.page.touchscreen.tap(356,97);
  await h.tap('导出测试记录');
  await h.page.waitForFunction(()=>window.trialJSON);
  return h.page.evaluate(()=>window.trialJSON);
}
try{
  await h.tap('开始捕捉');await h.pick(1,0,{delay:900});
  await h.tap('⌂ 首页');await h.tap('退出挑战');await h.label('开始捕捉');
  await h.page.evaluate(()=>{testProbe.hide.forEach(f=>f());testProbe.show.forEach(f=>f());});
  const saved=await h.saved(), first=await exportFromHome();
  assert.equal(first.gameplay.totals.entries,1);assert.equal(first.gameplay.totals.exits,1);
  assert.equal(first.gameplay.attempts[0].energyCharged,0);assert.equal(first.scope,'official');
  assert(first.timing.saved&&first.timing.foregroundMs>0);assert.deepEqual(saved,await h.saved());
  await h.shot('trial-export-settings');
  await h.page.reload();await h.label('开始捕捉');
  const reopened=await h.saved();
  assert.deepEqual(reopened.settlements,saved.settlements);assert.deepEqual(reopened.player,saved.player);
  assert.equal(reopened.economy.energy.value,saved.economy.energy.value);assert.deepEqual(reopened.economy.inventory,saved.economy.inventory);
  const second=await exportFromHome();
  assert.equal(second.timing.launches,first.timing.launches+1);
  assert.deepEqual(second.gameplay,first.gameplay);assert.deepEqual(reopened,await h.saved());
  for(const type of ['game_launch','game_background','game_foreground'])assert(second.events.events.some(row=>row.type===type));
  assert.deepEqual(report.errors,[]);
  report.results={launches:second.timing.launches,entries:second.gameplay.totals.entries,exits:second.gameplay.totals.exits,unchangedPlayerSave:true};
  report.passed=true;
  await writeFile(resolve(output,'trial-export.json'),JSON.stringify(report,null,2));
}finally{await h.close();await browser.close();}
