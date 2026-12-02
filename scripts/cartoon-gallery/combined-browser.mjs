import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {staticHost} from '../v0250/static-host.mjs';

const site=await staticHost({directory:'dist'}),browser=await chromium.launch({channel:'chrome'});
const result={browser:browser.version(),pageErrors:[]};
try{
  const page=await browser.newPage();
  page.on('pageerror',error=>result.pageErrors.push(error.message));
  await page.goto(site.url+'game/index.html?campaign=expert100-v2');
  await page.locator('#animalCards .cartoon-card').first().waitFor({state:'attached',timeout:60000});
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});
  if(await skip.isVisible())await skip.click();
  await page.locator('#frontCollection').click();
  const card=page.locator('[data-animal-id="animal-domestic-001"]');
  await card.click();
  const img=page.locator('.album-dialog[open] img');
  assert.equal(await img.evaluate(async el=>{await el.decode();return el.naturalWidth;}),512);
  assert.ok((await img.getAttribute('src')).endsWith('/assets/cartoon-gallery/animal-domestic-001/silhouette.webp'));
  result.cartoonCards=await page.locator('#animalCards .cartoon-card').count();
  assert.equal(result.cartoonCards,100);
  // The combined build also serves the editor's original pixel asset paths.
  const path='assets/animal-library/forest/animal-forest-001/large.png';
  const response=await page.request.get(site.url+path);
  assert.equal(response.status(),200);assert.deepEqual(await response.body(),await readFile(path));
  result.originalEditorPngMatches=true;
  assert.deepEqual(result.pageErrors,[]);result.accepted=true;
}finally{
  await writeFile('docs/cartoon-gallery-full/combined-browser.json',JSON.stringify(result,null,2));
  await browser.close();await site.close();
}
