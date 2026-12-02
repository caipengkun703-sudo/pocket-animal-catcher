import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {preview} from 'vite';
import {chromium} from 'playwright-core';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {readReleaseEntries} from '../build.mjs';
import {initialQueue} from '../../packages/visible-bonds/index.mjs';

const dest=resolve(process.env.AC_QA_OUTPUT??'docs/v0262','web-regression');
await mkdir(dest,{recursive:true});
const site=await servePlayer({port:0}), editor=await preview({logLevel:'error',preview:{host:'127.0.0.1',port:0,open:false}});
const browser=await chromium.launch({channel:'chrome'});
const report={at:new Date().toISOString(),environment:{system:process.platform,arch:process.arch,browser:'Chrome '+browser.version()},errors:[]};
try{
  const phone=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block'});
  const game=await phone.newPage();game.on('pageerror',e=>report.errors.push(e.message));game.setDefaultTimeout(15000);
  await game.goto(site.origin+'/play/?diagnostics=1');
  await game.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=game.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
  await game.locator('#frontLevels').tap();
  const cards=game.locator('[data-level-id]');assert.equal(await cards.count(),100);
  const id=await cards.first().getAttribute('data-level-id');await cards.first().tap();
  await game.locator('#board .pixel').first().waitFor();
  const state=async()=>JSON.parse(await game.locator('#runtimeInspection').textContent());
  const initial=await state();assert.equal(initial.levelId,id);assert.equal(initial.scope,'official');assert.equal(initial.slots.length,5);
  const queue=initial.queue.flat().length;
  const source=(await readReleaseEntries()).find(e=>e.levelId===id);
  assert.deepEqual(initial.grid,source.level.board.cells);assert.deepEqual(initial.queue,initialQueue(source.level));
  let after=initial;const columns=[];
  for(const col of source.proof.path){
    const count=after.queue.flat().length;
    await game.locator('#queue > *').nth(col).tap();
    await game.waitForFunction(n=>{const s=JSON.parse(document.getElementById('runtimeInspection').textContent);return s.queue.flat().length<n&&!s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');},count);
    columns.push(col);after=await state();
    if(after.grid.filter(x=>x>=0).length<initial.grid.filter(x=>x>=0).length)break;
  }
  assert.ok(after.grid.filter(x=>x>=0).length<initial.grid.filter(x=>x>=0).length);
  await game.screenshot({path:join(dest,'official-player.png')});
  report.player={build:'player-dist',catalogCount:100,levelId:id,scope:after.scope,viewport:game.viewportSize(),columns,beforeQueue:queue,afterQueue:after.queue.flat().length,
    beforePixels:initial.grid.filter(x=>x>=0).length,afterPixels:after.grid.filter(x=>x>=0).length,normalSlots:after.slots.length};
  await phone.close();

  const desktop=await browser.newContext({viewport:{width:1440,height:980},deviceScaleFactor:1});
  const page=await desktop.newPage();page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:'+editor.httpServer.address().port+'/editor/');
  const reference=JSON.parse(await readFile('levels/level-02.json','utf8'));
  const list=page.locator('.level-item');await list.nth(1).click();assert.equal(await list.count(),30);
  await page.getByRole('heading',{name:new RegExp(reference.name)}).waitFor();
  const canvas=page.locator('canvas[role=img]');await canvas.waitFor();
  const raster=await canvas.evaluate((el,level)=>{
    const ctx=el.getContext('2d'),data=ctx.getImageData(0,0,el.width,el.height).data,side=level.board.width,step=el.width/side,center=Math.floor(step/2);
    let checked=0,differences=0;
    for(let i=0;i<level.board.cells.length;i++){
      const c=level.board.cells[i];if(c<0)continue;
      const x=(i%side)*step+center,y=Math.floor(i/side)*step+center,addr=(y*el.width+x)*4;
      const color=Array.from(data.slice(addr,addr+3),n=>n.toString(16).padStart(2,'0')).join('');
      checked++;if(color!==level.palette[c].slice(1).toLowerCase())differences++;
    }return {checked,differences,width:el.width,height:el.height,smoothing:ctx.imageSmoothingEnabled};
  },reference);
  assert.ok(raster.checked>0);assert.equal(raster.differences,0);assert.equal(raster.smoothing,false);
  await page.screenshot({path:join(dest,'editor-level.png')});
  await page.getByRole('tab',{name:'JSON 编辑'}).click();
  const loaded=JSON.parse(await page.getByLabel('关卡 JSON 源数据').inputValue());assert.deepEqual(loaded,reference);
  report.editor={build:'dist',historyCount:30,selected:reference.id,name:reference.name,viewport:page.viewportSize(),fullJsonMatchesSource:true,raster};
  await desktop.close();assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  await writeFile(join(dest,'report.json'),JSON.stringify(report,null,2)+'\n');await browser.close();await site.close();await editor.close();
}
console.log(JSON.stringify(report,null,2));
