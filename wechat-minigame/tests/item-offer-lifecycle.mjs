// Exercise the context-specific item offer in the isolated development build.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';

const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0263.1','item-offer');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={browser:browser.version(),environment:'Offline Chrome touch Canvas; development simulated ads only',touches:[],screens:[],errors:[]};
const seed={version:1,active:null,stats:{completed:[],collected:[],inventory:{undo:0,extra:3,grab:3,net:3}}};
const h=await openHost(browser,{dev:true,seed,output,report});
try{
  await h.tap('开始捕捉');await h.pick(2);
  const initial=await h.session(),economy=async()=>(await h.saved()).economy;
  assert.equal((await economy()).inventory.undo,0);
  await h.tap('撤回');await h.label('获取撤销');await h.tap('测试广告获取 +1');await h.label('测试广告播放中');
  await h.page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));
  await h.page.waitForFunction(key=>Object.values(JSON.parse(localStorage.getItem(key)).economy.ads).at(-1).state==='closed',h.key);
  await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));await h.label('获取撤销');
  assert.equal((await economy()).inventory.undo,0);
  await h.tap('测试广告获取 +1');await h.label('测试广告播放中');await h.tap('模拟失败');await h.label('获取撤销');
  assert.equal((await economy()).inventory.undo,0);
  await h.tap('测试广告获取 +1');await h.label('测试广告播放中');await h.page.waitForTimeout(4250);
  const grant=await h.label('完整观看');
  for(let i=0;i<2;i++)await h.page.touchscreen.tap(Math.round(grant.x),Math.round(grant.y));
  await h.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='捕捉槽位')&&!testProbe.labels.some(l=>l.t==='获取撤销'));
  const after=await economy(),session=await h.session();
  assert.equal(after.inventory.undo,1);assert.equal(after.ledger.filter(tx=>tx.kind==='ad-tool').length,1);
  assert.equal(session.id,initial.id);assert.deepEqual(session.runtime,initial.runtime);
  report.receipts=Object.values(after.ads).map(({state,claimed})=>({state,claimed}));
  report.inventoryAfterClaim=after.inventory;report.challengePreserved=true;
  await h.page.reload();await h.tap('继续上次挑战');await h.tap('撤回');
  assert.equal((await economy()).inventory.undo,0);
  assert.notDeepEqual((await h.session()).runtime,initial.runtime);
  report.savedRewardUsedAfterRestart=true;assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');await h.close();await browser.close();
}
console.log('Interrupted/failed videos paid zero. Repeated completion tap granted one item; manual use after reload consumed it.');
