// Verify the separate screenshot-only diagnostics using the built mini-game, without a clipboard API.
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';
import {resolve} from 'node:path';
import {writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=resolve('docs/v0290'),report={errors:[],touches:[],screens:[],kind:'Chrome test of diagnostic-only native modal'};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
let h;
try{
  const product=await readFile('wechat-minigame/dist/game.js','utf8');
  assert(!product.includes('游戏圈声音诊断'));
  h=await openHost(browser,{output,report,directory:'wechat-minigame/dist-club-audio'});
  await h.label('设置');await h.tap('设置');await h.label('导出测试记录');
  assert.equal(await h.page.evaluate(()=>typeof wx.setClipboardData),'undefined');
  await h.tap('导出测试记录');
  report.text=await h.page.evaluate(()=>testProbe.modals.at(-1));
  assert(report.text?.includes('音乐请求 / 播放')&&report.text.includes('进度(ms)'));
  assert.deepEqual(report.errors,[]);
  await writeFile(resolve(output,'diagnostic-modal.json'),JSON.stringify(report,null,2));
  console.log('Diagnostic modal works without clipboard; no diagnostic modal in production.');
}finally{if(h)await h.close();await browser.close();}
