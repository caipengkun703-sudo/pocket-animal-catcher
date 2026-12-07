import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {readZooRelease} from './stage2-content.mjs';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const directory=resolve('wechat-minigame/dist-zoo-stage2-review');
const output=resolve('docs/v0300-stage2/integration');
await mkdir(output,{recursive:true});
const prefix='zoo-stage2-review:';
const source=await readZooRelease();
const [review,formal,config]=await Promise.all([readFile(join(directory,'game.js'),'utf8'),
  readFile('wechat-minigame/dist/game.js','utf8'),readFile(join(directory,'game.json'),'utf8').then(JSON.parse)]);
assert(review.includes(prefix));assert(!formal.includes(prefix));
assert.deepEqual(config.subpackages.map(g=>g.name),['gallery09','gallery10']);
for(const {entry} of source)assert(review.includes(entry.proof.fingerprint)&&formal.includes(entry.proof.fingerprint));
const browser=await chromium.launch({channel:'chrome'});
const report={environment:'Windows Chrome '+browser.version()+' / offline WeChat Canvas host',touches:[],errors:[]};
try{
  const host=await openHost(browser,{directory,output,report,storagePrefix:prefix,practiceStatus:null});
  try{
    await host.tap('关卡选择');
    const {entry,animal}=source[2];
    await host.tap(animal.order+' · '+animal.name);
    const s=await host.session();
    assert.equal(s.levelId,entry.levelId);
    assert.deepEqual(s.level,entry.level);
    assert.deepEqual(Object.keys((await host.saved()).player.completed),[]);
    assert.deepEqual(await host.page.evaluate(p=>Object.keys(localStorage).filter(k=>!k.startsWith(p)),prefix),[]);
    assert.deepEqual(report.errors,[]);
    Object.assign(report,{signedStages:source.length,openedOnFreshSave:animal.order,levelId:entry.levelId,
      previousCompleted:0,officialSaveWritten:false,packages:config.subpackages.map(g=>g.name),passed:true});
  }finally{await host.close();}
}finally{await browser.close();await writeFile(join(output,'review-access.json'),JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify(report,null,2));
