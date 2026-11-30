import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {write} from './common.mjs';
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1180,height:920},deviceScaleFactor:1});
 await page.goto(new URL('../../docs/v0251/curve.html',import.meta.url).href);
 assert.equal(await page.locator('svg').count(),3);assert.equal(await page.locator('tr').count(),11);
 assert.equal(await page.locator('details').count(),10);
 await page.screenshot({path:'docs/v0251/curve-preview.png'});
 await page.locator('summary').first().click();assert.ok(await page.locator('details[open]').innerText().then(s=>s.includes('三步前瞻')));
 await page.setViewportSize({width:375,height:667});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 write('docs/v0251/chart-qa.json',{passed:true,engine:browser.version(),charts:3,details:10,standaloneFile:true});
}finally{await browser.close();}
