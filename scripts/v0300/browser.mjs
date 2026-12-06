import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
const output=resolve('docs/v0300-stage1');
const report={environment:'Windows Chrome · 微信 Canvas API 测试宿主 · 390×844 触摸视口',touches:[],errors:[],screens:[],cases:[]};
const {samples}=JSON.parse(await readFile('campaign/v0300/stage1/roster.json','utf8'));
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});report.browser=browser.version();
try{
  for(const s of samples){
    const host=await openHost(browser,{output,report,directory:'wechat-minigame/dist-zoo',storagePrefix:'zoo-stage1-art2:'});
    try{
      const menu=(await host.labels()).find(l=>l.t.includes('关卡选择'));
      await host.tap(menu?.t??'关卡选择');
      const title=s.animalId.endsWith('001')?'101':String(100+Number(s.animalId.slice(-3)));
      await host.tap(title+' · '+s.name);
      await host.label('画布试玩 · '+title+' · '+s.name);
      await host.shot(s.animalId);
      const entry=JSON.parse(await readFile('campaign/v0300/stage1/levels/'+s.animalId+'.json','utf8'));
      const start=await host.session();assert.equal(start.levelId,entry.levelId);
      for(let i=0;i<3;i++)await host.pick(entry.proof.path[i],0,{delay:200});
      await host.page.waitForTimeout(850);
      const next=await host.session();const before=start.runtime.grid.filter(c=>c>=0).length,after=next.runtime.grid.filter(c=>c>=0).length;
      assert(after<before,'Pixel count must fall after tapping');
      assert.equal(next.runtime.grid.length,s.width*s.height);
      report.cases.push({levelId:entry.levelId,width:s.width,height:s.height,before,after});
    }finally{await host.close();}
  }
  assert.deepEqual(report.errors,[]);
}finally{await browser.close();await writeFile(output+'/browser.json',JSON.stringify(report,null,2));}
console.table(report.cases);
