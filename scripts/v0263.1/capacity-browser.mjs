import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {servePlayer} from '../v0242/serve-player.mjs';
import {readReleaseEntries} from '../../wechat-minigame/build.mjs';

const [level]=await readReleaseEntries(),path=level.proof.path;
const browser=await chromium.launch({channel:'chrome'}),server=await servePlayer({port:0});
const output=(process.env.AC_QA_OUTPUT??'docs/v0263.1/capacity')+'/browser';await mkdir(output,{recursive:true});
const results={browser:browser.version(),level:level.levelId,environment:'Windows desktop Chrome; production Web and compiled game.js on emulated wx APIs',cases:[]};
async function web(n){
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 try{
  await page.goto(server.origin+'/play/');await page.locator('#frontStart').click();
  if(n===6)await page.locator('#toolExtra').click();
  const cdp=await ctx.newCDPSession(page);await cdp.send('Animation.enable');await cdp.send('Animation.setPlaybackRate',{playbackRate:.35});
  const ids=()=>page.locator('#queue').evaluate(q=>Array.from(q.children,b=>b.dataset.pick??null));
  const tap=async col=>{const box=await page.locator('#queue > *').nth(col).boundingBox();await page.mouse.click(box.x+box.width/2,box.y+box.height/2);};
  for(let i=0;i<n;i++){const col=path[i],id=(await ids())[col];await tap(col);await page.waitForFunction(([c,id])=>document.querySelector('#queue').children[c].dataset.pick!==id,[col,id]);}
  const before=await ids();
  assert.equal(await page.locator('#queue button:enabled').count(),0);
  for(let i=0;i<4;i++)await tap(path[n]);
  await page.screenshot({path:output+'/web-'+n+'.png'});
  await page.waitForFunction(()=>!!document.querySelector('#queue button:enabled'));
  assert.deepEqual(await ids(),before);
  const col=path[n];await tap(col);await page.waitForFunction(([col,id])=>document.querySelector('#queue').children[col].dataset.pick!==id,[col,before[col]]);
  results.cases.push({platform:'web',capacity:n,blockedTaps:4,queued:false,freshTapAccepted:true,animationPlaybackRate:.35});
 }finally{await ctx.close();}
}
async function wechat(n){
 const report={touches:[],errors:[],screens:[]};
 const h=await openHost(browser,{report,output});
 try{
  await h.tap('开始捕捉');await h.label('捕捉槽位');
  if(n===6){await h.tap('+1槽');}
  const count=async()=>(await h.session()).runtime.queue.flat().length;
  const start=await count();
  for(let i=0;i<n;i++)await h.pick(path[i],0,{delay:0});
  assert.equal(await count(),start-n);
  const blocked=await count();
  for(let i=0;i<4;i++)await h.pick(path[n],0,{delay:0});
  assert.equal(await count(),blocked);await h.shot('wechat-'+n);
  await h.page.waitForTimeout(3200);assert.equal(await count(),blocked);
  await h.pick(path[n],0,{delay:0});assert.equal(await count(),blocked-1);
  assert.deepEqual(report.errors,[]);results.cases.push({platform:'wechat',capacity:n,blockedTaps:4,queued:false,freshTapAccepted:true,binary:report.binary});
 }finally{await h.close();}
}
try{for(const n of [5,6]){await web(n);await wechat(n);}await writeFile(output+'/results.json',JSON.stringify(results,null,2)+'\n');}
finally{await browser.close();await server.close();}
