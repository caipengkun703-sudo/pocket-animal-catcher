import {chromium} from 'playwright-core';
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const host=await chromium.launch({channel:'chrome'});
try{
const run=await host.newPage({viewport:{width:1200,height:1040}}),errors=[];
run.on('pageerror',e=>errors.push(e.message));
await run.goto(new URL('../review.html',import.meta.url).href);
assert.deepEqual(errors,[]);
await run.locator('#gallery').screenshot({path:'samples/v120/art/overview.png'});
for(const b of await run.locator('#tabs button').all()){
 await b.click();
 await run.locator('#next').click();
 await run.locator('#position').press('End');
 assert.match(await run.locator('#details').innerText(),/全部捕捉完成/);
 console.log(await run.locator('#counter').innerText())
 for(const href of await run.locator('a').evaluateAll(a=>a.map(b=>b.href)))assert(existsSync(fileURLToPath(href)),href)
}
await run.setViewportSize({width:360,height:640})
assert(await run.evaluate(()=>document.body.scrollWidth<=innerWidth))
assert.deepEqual(errors,[])
}finally{await host.close()}
