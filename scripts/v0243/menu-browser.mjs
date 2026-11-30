import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {servePlayer} from '../v0242/serve-player.mjs';
import {chromium} from 'playwright-core';
const out='docs/v0243/menus';await mkdir(out,{recursive:true});
const server=await servePlayer({port:0}),browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:320,height:568},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 await page.goto(server.origin+'/play/');await page.locator('#replayTutorial').waitFor({state:'attached'});
 const shot=name=>page.screenshot({path:out+'/'+name+'.png'});const b=name=>page.getByRole('button',{name,exact:true});
 const coords=await page.locator('#frontStart,#frontLevels,#frontCollection,#frontSettings').evaluateAll(nodes=>nodes.map(n=>{
   const r=n.getBoundingClientRect();return {id:n.id,bottom:r.bottom,reachable:n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
 }));assert.ok(coords.every(r=>r.reachable&&r.bottom<=568));await shot('home');
 for(const [id,section] of [['frontLevels','levels'],['frontCollection','collection'],['frontSettings','settings']]){
   await page.locator('#'+id).tap();await shot(section);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('#'+section+'Page [data-home]').tap();
 }
 for(const [name,stem] of [['道具背包','inventory'],['每日签到','sign-in']]){
   await b(name).tap();await page.locator('dialog[open]').waitFor();await shot(stem);await b('关闭').tap();
 }
 await b('广告补充体力').tap();await page.locator('.economy-home .economy-message:not(:empty)').waitFor();await shot('energy');
 await writeFile(out+'/result.json',JSON.stringify({passed:true,browser:browser.version(),viewport:[320,568],homeControls:coords,energyNotice:await page.locator('.economy-home .economy-message').innerText()},null,2));
}finally{await browser.close();await server.close();}
