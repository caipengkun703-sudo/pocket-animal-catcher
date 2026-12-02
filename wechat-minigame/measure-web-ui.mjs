import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {servePlayer} from '../scripts/v0242/serve-player.mjs';

const output=resolve('docs/v0261.1/ui-reference');
await mkdir(output,{recursive:true});
const server=await servePlayer({port:0,directory:process.env.AC_REFERENCE_DIST||resolve('player-dist')});
const browser=await chromium.launch({channel:'chrome'});
const page=await browser.newPage({viewport:{width:390,height:742},deviceScaleFactor:1,isMobile:true,hasTouch:true});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
async function measure(screen){
  await page.screenshot({path:join(output,screen+'.png')});
  const values=await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).filter(el=>{
    if(!el.getBoundingClientRect().width)return false;
    if(el.matches('.pixel,script,style,link,img,audio,.ball-top,.ball-bottom,.ball-light,.ball-num'))return false;
    return !el.closest('.level-card:nth-child(n+4),#queue .crate:nth-child(n+7)');
  }).slice(0,130).map(el=>{
    const b=el.getBoundingClientRect(),s=getComputedStyle(el);
    return [el.id||el.className||el.tagName,[b.x,b.y,b.width,b.height].map(Math.round).join(','),s.fontSize,s.fontWeight,el.innerText?.slice(0,62)];
  }));
  await writeFile(join(output,screen+'.json'),JSON.stringify(values,null,1)+'\n');
}
try{
  await page.goto(server.origin+'/play/');
  await page.locator('#frontStart:enabled').waitFor();
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});
  if(await skip.isVisible())await skip.click();
  await page.locator('#homeAnimal img').evaluate(img=>img.decode());
  await measure('home');
  await page.locator('#frontSettings').click();await measure('settings');
  await page.locator('#settingsPage [data-home]').click();
  await page.locator('#frontRules').click();await measure('rules');
  await page.locator('#rulesPage [data-home]').click();
  await page.locator('#frontLevels').click();
  await measure('levels');await page.locator('.level-card').first().click();
  await page.locator('#board .pixel').first().waitFor();await measure('play');
  assert.deepEqual(errors,[]);
  console.log('Measured five published screens with Chrome '+browser.version()+' at 390 × 742.');
}finally{await browser.close();await server.close();}
