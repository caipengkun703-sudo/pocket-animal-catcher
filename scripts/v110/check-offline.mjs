import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const [directory, output] = process.argv.slice(2);
const browser = await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const report = {environment:'Windows Chrome, offline, official-channel game.js; old leaderboard participation stored locally',errors:[],touches:[]};

function watchSocial() {
  localStorage.setItem('animal-catcher.wechat.friend-ranking.v1',JSON.stringify({participating:true,desired:7}));
  window.socialCalls = [];
  wx.getNetworkType = o => o.success({networkType:'none'});
  for (const method of ['getSetting','getPrivacySetting','requirePrivacyAuthorize','authorize','getOpenDataContext','getFriendCloudStorage','getUserCloudStorage','setUserCloudStorage','shareAppMessage']) {
    wx[method] = () => { window.socialCalls.push(method); throw Error('Unexpected '+method); };
  }
}

let host;
try {
  host = await openHost(browser,{directory,output,report,beforeGame:watchSocial});
  await host.label('开始捕捉');
  await host.tap('排行榜');
  await host.label('网络连接异常');
  await host.tap('返回');
  await host.tap('开始捕捉');
  await host.label('捕捉进度');
  const current = await host.session();
  assert(current);
  await host.pick(1,0);
  report.selectedLevel = current.levelId;
  report.offline = await host.page.evaluate(()=>!navigator.onLine);
  assert.equal(report.offline,true);
  report.calls = await host.page.evaluate(()=>socialCalls);
  assert.deepEqual(report.calls,[]);
  assert.deepEqual(report.errors,[]);
  report.passed=true;
} finally {
  await host?.close();
  await browser.close();
  await writeFile(join(output,'release-offline.json'),JSON.stringify(report,null,2));
}
