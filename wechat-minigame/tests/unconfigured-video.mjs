import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0270/release');
const browser=await chromium.launch({channel:'chrome'});
const report={touches:[],errors:[],screens:[],environment:'Windows Chrome, offline WeChat API host; production package with no configured video unit'};
const seed={version:1,active:null,stats:{completed:[],collected:[],inventory:{undo:0,extra:3,grab:3,net:3}}};
const h=await openHost(browser,{seed,output,report});
try{
  await h.tap('开始捕捉');await h.pick(2);await h.tap('撤回');await h.tap('▷ 视频获取 +1');
  await h.label('暂无可用视频，请稍后再试。');
  const before=await h.session();
  assert.equal((await h.saved()).economy.inventory.undo,0);assert.deepEqual((await h.saved()).economy.ads,{});
  await h.tap('关闭');await h.label('捕捉槽位');await h.pick(1,0,{delay:500});
  assert((await h.session()).revision>before.revision);assert.deepEqual(report.errors,[]);
  report.passed=true;await writeFile(resolve(output,'unconfigured-video.json'),JSON.stringify(report,null,2));
}finally{await h.close();await browser.close();}