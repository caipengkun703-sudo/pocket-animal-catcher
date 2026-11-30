import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {staticHost} from './static-host.mjs';

const browser=await chromium.launch({channel:'chrome'});
const results=[];
try {
  for(const scenario of ['no-service-worker','incomplete-first-install']){
    const site=await staticHost({intercept:(name,bytes)=>scenario==='incomplete-first-install'&&name==='media/home.mp3'?Buffer.from('QA incomplete audio'):bytes});
    const context=await browser.newContext();
    try{
      if(scenario==='no-service-worker')await context.addInitScript(()=>delete Navigator.prototype.serviceWorker);
      const page=await context.newPage();
      await page.goto(site.url);
      const panel=page.locator('#bundledContentStatus');
      await page.waitForFunction(()=>/不可用|未安装成功|未启用/.test(document.querySelector('#bundledContentStatus')?.textContent??''),{},{timeout:25000});
      const limitation=await panel.textContent();assert.notEqual(await panel.getAttribute('data-offline-ready'),'true');
      const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.click();
      await page.locator('#frontStart').click();await page.locator('#queue button:enabled').first().click();
      await page.waitForSelector('body.screen-game');results.push({scenario,limitation,selected:true});
    }finally{await context.close();await site.close();}
  }
}finally{await writeFile('docs/v0250/limited-cache.json',JSON.stringify(results,null,2));await browser.close();}
