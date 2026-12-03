// Generate an upgrade fixture exclusively through old public build touch events.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {readReleaseEntries} from '../../wechat-minigame/build.mjs';
const path=resolve(process.argv[2]??'../v0263/wechat-minigame/dist');
const output=resolve('docs/v0263.1/ui/before');await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'}),report={version:browser.version(),touches:[],screens:[],errors:[]};
const h=await openHost(browser,{directory:path,report,output});
try{
  await h.tap('每日签到');await h.tap('领取今日签到');await h.label('今天已领取');await h.tap('关闭');
  await h.tap('设置');await h.tap('背景音乐：开');await h.tap('游戏音效：开');await h.tap('返回');
  await h.tap('开始捕捉');await h.label('捕捉槽位');
  await h.tap('+1槽');assert.equal((await h.session()).runtime.slots.length,6);
  const [first]=await readReleaseEntries();
  for(const c of first.proof.path)await h.pick(c,0,{delay:24});
  await h.tap('返回首页');await h.tap('开始捕捉');await h.label('捕捉槽位');
  for(let n=0;n<12 && (await h.saved()).economy.inventory.net>0;n++){await h.tap('捕捉网');await h.page.waitForTimeout(1600);}
  await h.tap('⌂ 首页');await h.tap('退出挑战');await h.label('开始捕捉');
  const s=await h.saved();
  assert.equal(s.economy.inventory.net,0);assert.equal(s.economy.inventory.extra,2);
  assert.equal(s.economy.signIn.count,1);assert.ok(s.player.completed[first.levelId]);assert.ok(s.player.unlocked[first.animalId]);
  const storage=await h.page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('animal-catcher.wechat.'))));
  assert.equal(storage['animal-catcher.wechat.preferences.music.v1'],'off');
  assert.equal(storage['animal-catcher.wechat.preferences.sound.v1'],'off');
  await writeFile(join(output,'legacy-player.json'),JSON.stringify(storage,null,2)+'\n');
  report.expected={inventory:s.economy.inventory,signIn:s.economy.signIn,completed:Object.keys(s.player.completed),unlocked:Object.keys(s.player.unlocked),energy:s.economy.energy.value};
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(output,'legacy-operations.json'),JSON.stringify(report,null,2)+'\n');await h.close();await browser.close();}
