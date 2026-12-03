import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readDiagonalEntries} from '../scripts/diagonal-bonds/release-entries.mjs';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';

const {outputFiles}=await build({stdin:{contents:
  "export {readReport} from './scripts/v0263.1/energy-device-probe.mjs';export {OperationsSession} from './wechat-minigame/src/operations-session.ts';",
  resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {readReport,OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const levels=await readDiagonalEntries();
const orders=Object.fromEntries(levels.map(e=>[e.levelId,e.level.order]));
const now=1800000000000;
for(const completed of [5,6])test('设备诊断区分收费与重玩，已通关数量 '+completed,()=>{
  const prior=levels.slice(0,completed);
  const saved=new Map([['animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,
    stats:{completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),inventory:DEFAULT_CONFIG.initialTools}})]]);
  const session=new OperationsSession(levels,saved,{now:()=>now});
  assert.equal(session.start(levels[5].levelId).ok,true);
  for(const col of [2,2,2,3,1,0,0])assert.equal(session.pick(col).ok,true);
  assert.match(readReport(saved,orders,now),/当前第 6 关 · 待救援/);
  assert.equal(session.abandonRescue().ok,true);
  const before=Array.from(saved.entries());
  const report=readReport(saved,orders,now);
  assert.match(report,completed===5?/第 6 关 最终失败 应扣体力 5 → 4/:/第 6 关 最终失败 已通关重玩 5 → 5/);
  assert.match(readReport(saved,orders,now+600000),/计入恢复后 5\/5/);
  assert.deepEqual(Array.from(saved.entries()),before);
  saved.delete('animal-catcher.wechat.player.v2');
  assert.match(readReport(saved,orders,now),/从备份读取/);
  const reopened=new OperationsSession(levels,saved,{now:()=>now});
  assert.equal(reopened.getEnergy().value,completed===5?4:5);
  assert.equal(reopened.challenge,null);
  assert.equal(reopened.economy.ledger.filter(r=>r.kind==='settlement').length,1);
});
test('空和不可读的设备存档返回明确说明',()=>{
  assert.match(readReport(new Map(),orders,now),/还没有/);
  assert.match(readReport(new Map([['animal-catcher.wechat.player.v2','?']]),orders,now),/存档读取失败/);
});
