// Exercise the shipped web bundle in an isolated browser profile.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';

const server=await servePlayer({port:0});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const errors=[];
const shellSha256=createHash('sha256').update(await readFile(resolve('player-dist/index.html'))).digest('hex');
const results={shellSha256,browser:browser.version(),environment:'Windows Chrome, production player bundle, simulated mobile viewport',cases:[]};
const out=resolve(process.env.AC_QA_OUTPUT??'docs/v0263.1', 'web-interactions');
await mkdir(out,{recursive:true});
try{
  for(const width of [320,390]){
    const context=await browser.newContext({viewport:{width,height:width===320?568:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(String(e)));
    await page.addInitScript(()=>{
      window.soundEvents=0;
      const start=OscillatorNode.prototype.start;
      OscillatorNode.prototype.start=function(...args){window.soundEvents++;return start.apply(this,args);};
      Object.defineProperty(navigator,'share',{value:async args=>{window.observedShare=args;},configurable:true});
    });
    try{
      await page.goto(server.origin+'/play/');
      await page.waitForFunction(()=>document.querySelector('#frontStart')?.disabled===false&&!document.querySelector('#front').inert);
      const title=await page.title();assert(title.includes('口袋动物捕捉'));
      const text=await page.locator('body').innerText();
      assert.doesNotMatch(text,/动物捕捉器|森林乐园|签到|背包|开始教学|跳过教学/);
      const rect=id=>page.locator('#'+id).boundingBox();
      const energy=await rect('homeEnergy'),book=await rect('frontRules'),gear=await rect('frontSettings');
      assert.equal(book.width,gear.width);assert.equal(book.height,gear.height);
      assert.equal(book.y,gear.y);assert(energy.x+energy.width<book.x&&gear.x>book.x+book.width);
      const showcase=await page.locator('#homePage .hero').boundingBox();
      assert.equal(await page.locator('#homePage .hero button').count(),0);
      const start=await rect('frontStart'),levels=await rect('frontLevels'),album=await rect('frontCollection');
      assert(start.y>showcase.y+showcase.height&&levels.y>start.y+start.height);
      assert.equal(start.x,levels.x);
      assert(Math.abs(start.x+start.width-album.x-album.width)<1);
      assert.equal(levels.y,album.y);assert.equal(levels.height,album.height);
      assert(Math.abs(levels.width-album.width)<1&&levels.x+levels.width<album.x);
      assert(album.y+album.height<=(await page.evaluate(()=>innerHeight)));
      await page.getByRole('button',{name:/我的动物/}).click();
      await page.locator('#collectionPage.active').waitFor();
      await page.locator('#collectionPage [data-home]').click();
      await page.locator('#frontRules').click();await page.locator('#rulesPage.active').waitFor();
      assert.match(await page.locator('#rulesPage').innerText(),/三行四列/);await page.locator('#rulesPage [data-home]').click();
      await page.locator('#frontSettings').click();const card=await rect('settingsPage');
      const size=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
      assert(Math.abs(card.x+card.width/2-size.width/2)<=1&&Math.abs(card.y+card.height/2-size.height/2)<=1);
      await page.locator('#frontMusic').click();await page.locator('#sound').click();
      await page.waitForFunction(()=>document.querySelector('#homeBgm').paused);
      await page.locator('.more-settings>summary').click();
      await page.getByRole('button',{name:'分享游戏',exact:true}).click();
      const share=await page.evaluate(()=>window.observedShare);assert.equal(share.title,'口袋动物捕捉');
      await page.locator('#closeSettings').click();
      await page.reload();
      await page.locator('#frontSettings').click();await page.locator('#settingsPage[open]').waitFor();
      assert.equal(await page.locator('#frontMusic').getAttribute('aria-pressed'),'false');
      assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false');
      await page.locator('#closeSettings').click();await page.locator('#frontStart').click();
      await page.locator('body.screen-game #queue .crate').first().waitFor();
      assert.equal(await page.locator('main .tool-btn').count(),4);
      assert.doesNotMatch(await page.locator('main').innerText(),/签到|背包|音效：|音乐：/);
      await page.locator('#gameSettings').click();
      const before=await page.evaluate(()=>soundEvents);
      await page.locator('#sound').click();
      await page.waitForFunction(x=>soundEvents>x,before);
      await page.locator('#frontMusic').click();await page.waitForFunction(()=>document.querySelector('#homeBgm').currentTime>0&&!document.querySelector('#homeBgm').paused);
      await page.locator('#closeSettings').click();assert(await page.locator('body.screen-game').count());
      const beforeStock=await page.locator('#extraStock').innerText();
      await page.locator('#toolExtra').click();
      await page.waitForFunction(()=>document.querySelector('#slots')?.children.length===6);
      assert.notEqual(await page.locator('#extraStock').innerText(),beforeStock);
      await page.reload();await page.waitForFunction(()=>document.querySelector('#frontStart')?.textContent==='继续挑战');
      await page.locator('#frontStart').click();await page.waitForFunction(()=>document.querySelector('#slots')?.children.length===6);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      results.cases.push({width,size,title,energy,book,gear,home:{showcase,start,levels,album},settings:card,shareTitle:share.title,restoredSlots:6,stock:await page.locator('#extraStock').innerText(),audioRestored:true});
    }finally{await context.close();}
  }
  assert.deepEqual(errors,[]);results.passed=true;
}finally{
  results.errors=errors;await writeFile(resolve(out,'profile.json'),JSON.stringify(results,null,2)+'\n');
  await browser.close();await server.close();
}
console.log('Validated the production web player at two mobile widths, including sound, same-session resume and a successful item use.');
