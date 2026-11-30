import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:54964';
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
 let release,paused;
 const gate=new Promise(ok=>{release=ok;}),atStartup=new Promise(ok=>{paused=ok;});
 await page.route('**/game/simulated-ad.mjs*',async route=>{paused();await gate;await route.continue();});
 await page.goto(origin+'/game/?campaign=expert100-v2',{waitUntil:'commit'});await atStartup;
 try{assert.equal(await page.locator('#frontStart').isDisabled(),true);assert.equal(await page.locator('#front').evaluate(el=>el.inert),true);}
 finally{release();}
 await page.locator('#frontStart').tap();await page.waitForSelector('body.screen-game #board .pixel');
 await writeFile('docs/v0243/cold-input.json',JSON.stringify({passed:true,browser:browser.version(),width:320,height:568,
   procedure:'Paused async adapter import on a clean profile. Start remained disabled and the menu inert until initialization; the first enabled touch opened the board.'},null,2));
}finally{await browser.close();}
