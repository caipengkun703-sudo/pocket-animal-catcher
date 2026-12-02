// Capture the actual production website. All runs use disposable browser profiles.
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {initialRuntime,runtimeFor,runtimeOutcome} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';
import {EXPERT_DATABASE} from '../../packages/operations/player-store.mjs';
import {emptyPlayer} from '../../packages/operations/model.mjs';

const dest=resolve('docs/v0261.1/comparison/web');
await mkdir(dest,{recursive:true});
const entries=JSON.parse(await readFile('public/expert100-v2/release.json','utf8')).payload.entries.sort((a,b)=>a.sortOrder-b.sortOrder);
const server=await servePlayer({port:0}),browser=await chromium.launch({channel:'chrome'});
const report={viewport:{width:390,height:757},environment:'Windows Chrome '+browser.version()+' / official player production bundle',shots:[],issues:[]};
const ctx=await browser.newContext({viewport:report.viewport,deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
const page=await ctx.newPage();
page.on('pageerror',err=>report.issues.push(err.message));page.on('dialog',d=>d.accept());page.setDefaultTimeout(6500);
const state=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
async function shot(name){
  await page.screenshot({path:resolve(dest,name+'.png')});
  const selectors=['#frontStart','#frontLevels','#frontSettings','#levelCards','#board','#slots','#queue','.tool-panel','#endOverlay .end-card','#settingsPage .front-panel'];
  const boxes=await page.evaluate(ss=>Object.fromEntries(ss.map(s=>[s,document.querySelector(s)?.getBoundingClientRect().toJSON()]).filter(([,r])=>r?.width>0)),selectors);
  report.shots.push({name,boxes});console.log('web',name);
}
async function settle(){
  await page.waitForFunction(()=>{const e=document.querySelector('#runtimeInspection');if(!e)return false;
    const s=JSON.parse(e.textContent);return !s.active&&!s.arrivals&&!document.querySelector('.flight,.pixel-flight,.departing');});
}
async function tapQueue(c){await page.locator('#queue > *').nth(c).tap();}
async function start(){
  await page.goto(server.origin+'/play/?diagnostics=1');
  await page.locator('#replayTutorial').waitFor({state:'attached'});
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.tap();
  await page.locator('#frontStart:enabled').waitFor();
}
try{
  await start();await page.waitForTimeout(160);await shot('home');
  await page.locator('#frontSettings').tap();await shot('settings');await page.locator('#settingsPage [data-home]').tap();
  await page.locator('#frontLevels').tap();await shot('levels');
  await page.locator('[data-level-id="'+entries[0].levelId+'"]').tap();await page.locator('#board .pixel').first().waitFor();await shot('initial');
  let caught=false;
  for(const col of entries[0].proof.path){
    const old=(await state()).queue.flat().length;
    await tapQueue(col);
    if(!caught){
      const found=await page.locator('.pixel-flight').first().waitFor({state:'attached',timeout:450}).then(()=>true,()=>false);
      if(found){await shot('capture');caught=true;}
    }
    await page.waitForFunction(n=>JSON.parse(document.querySelector('#runtimeInspection').textContent).queue.flat().length<n,old);
    await settle();
  }
  assert.ok(caught);await page.locator('#endOverlay:not([hidden])').waitFor();await page.waitForTimeout(520);await shot('win');
  await page.locator('#endHome').tap();await page.locator('#frontLevels').tap();
  await page.locator('[data-level-id="'+entries[0].levelId+'"]').tap();await page.locator('#board .pixel').first().waitFor();
  // Find a short real losing line in the production web board, then enter it via the UI.
  const level=entries[0].level,rules=runtimeFor(level),total=level.board.cells.filter(n=>n>=0).length;
  const search=[{r:initialRuntime(level),path:[]}];let loss;
  for(let n=0;n<search.length&&!loss;n++){
    const {r,path}=search[n];if(path.length>=8)continue;
    for(let c=0;c<4;c++){
      const choices=rules.selection(r.queue,r.slots,c);if(!choices?.length)continue;
      const next=structuredClone(r);for(const choice of choices){
        const ball=next.queue[choice.c].splice(choice.row,1)[0];
        next.slots[next.slots.indexOf(null)]={...ball,display:ball.n,ready:false,running:false,serial:++next.serial};
      }
      const stable=confirmSelection(rules,next,total).state,route=[...path,c];
      if(runtimeOutcome(rules,stable)==='lose'){loss=route;break;}
      search.push({r:stable,path:route});
    }
  }
  assert.ok(loss);report.losingInputs=loss;console.log('loss path',loss);
  for(const col of loss){const before=(await state()).queue.flat().length;await tapQueue(col);
    await page.waitForFunction(n=>JSON.parse(document.querySelector('#runtimeInspection').textContent).queue.flat().length<n,before);await settle();}
  const abandon=page.getByRole('button',{name:'放弃挑战',exact:true});
  await page.waitForFunction(()=>!!document.querySelector('#endOverlay:not([hidden])')||[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.includes('放弃挑战')));
  if(await abandon.isVisible())await abandon.tap();
  await page.locator('#endOverlay:not([hidden])').waitFor();
  await page.waitForTimeout(600);await shot('lose');
  await page.locator('#endHome').tap();
  const fixture=emptyPlayer();for(const e of entries.slice(0,4)){
    const firstAt=new Date(0).toISOString();fixture.completed[e.levelId]={animalId:e.animalId,version:e.version,usedTools:false,firstAt};
    fixture.unlocked[e.animalId]={levelId:e.levelId,firstAt};
  }
  await page.evaluate(async({fixture,name})=>{
    const db=await new Promise((yes,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});
    try{await new Promise((yes,no)=>{const tx=db.transaction('player','readwrite');tx.objectStore('player').put(fixture,'current');tx.oncomplete=yes;tx.onabort=()=>no(tx.error);});}finally{db.close();}
  },{fixture,name:EXPERT_DATABASE});
  await start();await page.locator('#frontLevels').tap();await page.locator('[data-level-id="'+entries[4].levelId+'"]').tap();
  await page.locator('#queue .bond-lines path, #queue .bond-lines polyline, #queue .bond-lines line').first().waitFor({state:'attached'});
  await page.waitForTimeout(350);await shot('bond');assert.equal(report.shots.length,8);assert.deepEqual(report.issues,[]);report.passed=true;
}finally{await writeFile(resolve(dest,'record.json'),JSON.stringify(report,null,2));await browser.close();await server.close();}
