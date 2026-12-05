import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {cpus} from 'node:os';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';
import {installClubProbe} from './game-club-host.mjs';
const output=resolve('docs/v0290/home-scene'),report={errors:[],touches:[],screens:[],movies:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try{
  const h=await openHost(browser,{directory:'wechat-minigame/dist-home-perf',beforeGame:installClubProbe,output,report});
  try{
    await h.label('已捕捉 0/100');
    const title=await h.label('口袋动物捕捉'),counter=await h.label('已捕捉 0/100');
    for(let i=0;i<4;i++){await h.page.waitForTimeout(3000);await h.page.touchscreen.tap(Math.round(title.x),Math.round((title.y+counter.y)/2+10));}
    await h.tap('设置');await h.tap('导出测试记录');report.sample=await h.page.evaluate(()=>testProbe.modals.at(-1));
    assert.match(report.sample,/实际绘制频率/);assert.equal(report.errors.length,0);
    report.environment='Windows desktop Chrome, touch viewport 390×844 DPR 1, wx host fixture';report.cpu=cpus()[0].model;report.browser=browser.version();
    await writeFile(resolve(output,'desktop-performance.json'),JSON.stringify(report,null,2)+'\n');
  }finally{await h.close();}
}finally{await browser.close();}
