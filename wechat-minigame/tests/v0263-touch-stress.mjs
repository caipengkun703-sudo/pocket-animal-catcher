import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';

const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0263/final','interruptions');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome'}),report={browser:browser.version(),environment:'Offline Canvas host, real game.js, emulated touch',touches:[],screens:[],errors:[],actions:[]};
const h=await openHost(browser,{output,report});
const fresh=async()=>{await h.page.evaluate(()=>{particleFrames.length=0;});await h.pick(2,0,{delay:0});
  await h.page.waitForFunction(()=>particleFrames.some(f=>f.points.length>0));};
async function quiet(){
  // Reset observations only, preserving the production animation scheduler.
  await h.page.evaluate(()=>{particleFrames.length=0;});await h.page.waitForTimeout(550);
  assert.equal(await h.page.evaluate(()=>particleFrames.length),0);
}
try{
  await h.tap('开始捕捉');await h.label('捕捉槽位');const original=(await h.session()).runtime;
  await h.tap('+1槽');const expanded=(await h.session()).runtime;assert.equal(expanded.slots.length,6);
  await fresh();await h.tap('撤回');assert.deepEqual((await h.session()).runtime,expanded);await quiet();
  report.actions.push('undo during pixel flight restored the six-slot board, queue and capacities; zero residual particles');
  await fresh();await h.tap('重开');await h.label('捕捉槽位');assert.deepEqual((await h.session()).runtime,original);await quiet();
  report.actions.push('restart during flight cleared particles, restored five slots and the original level');
  await fresh();await h.tap('⌂ 首页');await h.tap('退出挑战');await h.label('开始捕捉');await quiet();
  assert.equal((await h.saved()).economy.activeSessionId,null);
  await h.tap('开始捕捉');assert.deepEqual((await h.session()).runtime,original);
  report.actions.push('exit during flight settled once and re-entry restored the original grid');
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');await h.close();await browser.close();}
console.log(report.actions);
