import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {replayPath} from '../../packages/analysis/index.mjs';
import {completeLevel,emptyPlayer,backupArchivedPackage,verifyProof,createProof} from '../../packages/operations/model.mjs';
import {EXPERT_DATABASE} from '../../game/expert-content.mjs';

const base=process.env.GAME_ORIGIN??'http://127.0.0.1:5226';
const fixture=process.argv.includes('--fixture');
const root=new URL('../../',import.meta.url);
const out=fixture?await mkdtemp(join(tmpdir(),'animal-v2-compat-fixture-')):(process.env.GAME_REPORT_DIR??fileURLToPath(new URL('docs/difficulty-v2/browser/',root)));
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const context=await browser.newContext({viewport:{width:1200,height:900},reducedMotion:'reduce'});
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
const inspect=()=>page.locator('#runtimeInspection').textContent().then(JSON.parse);
const save=(name)=>page.screenshot({path:join(out,name+'.png')});
const url=(edition)=>base+'/game/?campaign='+edition+'&diagnostics=1';
async function load(edition){await page.goto(url(edition));await page.locator('#frontStart:not(:disabled)').waitFor();}
async function stored(store,key='current'){
  return page.evaluate(({name,store,key})=>new Promise((resolve,reject)=>{
    const req=indexedDB.open(name);req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction(store),q=tx.objectStore(store).get(key);
      q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);tx.oncomplete=()=>db.close();};
  }),{name:EXPERT_DATABASE,store,key});
}
async function seedIsolatedPlayer(player){
  await page.evaluate(({name,player})=>new Promise((resolve,reject)=>{
    const req=indexedDB.open(name);req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction('player','readwrite'),s=tx.objectStore('player'),q=s.get('current');
      q.onsuccess=()=>{if(q.result?.completed&&Object.keys(q.result.completed).length){tx.abort();return;}s.put(player,'current');};
      tx.onabort=()=>{db.close();reject(Error('seed requires a fresh, isolated browser context'));};tx.oncomplete=()=>{db.close();resolve();};
    };
  }),{name:EXPERT_DATABASE,player});
}
const queues=q=>q.map(column=>column.map(b=>[b.id,b.c,b.n,b.bond??null]));
async function matchFrame(frame){
  await page.waitForFunction(({count,bonds})=>{
    const node=document.querySelector('#runtimeInspection');if(!node)return false;
    const s=JSON.parse(node.textContent);return s.queue.flat().length===count&&s.bondsActivated===bonds&&!s.active&&!s.arrivals&&
      !s.slots.some(b=>b&&(b.n===0||b.ready===false||b.running))&&!document.querySelector('.flight,.pixel-flight,.departing');
  },{count:frame.state.q.flat().length,bonds:frame.state.bondsActivated??0});
  const s=await inspect();assert.equal(s.scope,'official');assert.deepEqual(s.grid,frame.state.a);
  assert.deepEqual(queues(s.queue),queues(frame.state.q));
  assert.deepEqual(s.slots.filter(Boolean).sort((a,b)=>a.serial-b.serial).map(b=>[b.id,b.n]),frame.state.ss.map(b=>[b.id,b.n]));
  assert.equal(s.rescueSlots.filter(Boolean).length,0);assert.equal(s.slots.length,5);
}
async function play(entry,frames,from,to){
  for(let i=from;i<to;i++){
    const c=entry.proof.path[i];await page.locator('#queue > :nth-child('+(c+1)+')').click({force:true});
    await matchFrame(frames[i+1]);
  }
}
async function finish(entry,sessionId){
  await page.locator('#endOverlay:not([hidden])').waitFor();
  const s=(await stored('economy')).sessions[sessionId];
  assert.equal(s.status,'won');assert.equal(s.revives,0);assert.equal(s.usedTools,false);assert.equal(s.version,entry.version);
  return {levelId:s.levelId,sessionVersion:s.version,steps:entry.proof.path.length,usedTools:s.usedTools,revives:s.revives,status:s.status,
    dynamicActivations:s.runtime.bondsActivated,finalCount:await page.locator('#count').textContent(),endMessage:await page.locator('#endMessage').textContent()};
}
try{
  const v1package=JSON.parse(await readFile(new URL('public/expert100/release.json',root)));
  let v2package;
  if(fixture){
    const tmp=structuredClone(v1package.payload),last=tmp.entries.at(-1);
    // This fixture exercises fingerprint/version migration before final artwork is installed.
    last.version++;last.level.name+=' · 兼容夹具';last.proof=await createProof(last.level,last.proof.path);
    v2package=await backupArchivedPackage(tmp);
    await context.route('**/expert100-v2/release.json',route=>route.fulfill({json:v2package}));
  }else{
    v2package=JSON.parse(await readFile(new URL('public/expert100-v2/release.json',root)));
    const served=await page.request.get(base+'/expert100-v2/release.json');
    assert.ok(served.ok());assert.deepEqual((await served.json()).integrity,v2package.integrity);
    const fresh=await browser.newContext();
    try{
      const landing=await fresh.newPage();await landing.goto(base+'/');
      await landing.waitForURL(/campaign=expert100-v2/);
      await landing.locator('#frontStart:not(:disabled)').waitFor();
    }finally{await fresh.close();}
  }
  const old=v1package.payload.entries.at(-1),next=v2package.payload.entries.at(-1);
  assert.equal(old.levelId,next.levelId);assert.equal(old.animalId,next.animalId);assert.equal(old.level.order,100);
  const changed=old.proof.fingerprint!==next.proof.fingerprint;
  assert.ok(changed?next.version>old.version:next.version>=old.version);
  const oldFrames=replayPath(old.level,old.proof.path).frames,newFrames=replayPath(next.level,next.proof.path).frames;
  await load('expert100');
  let previous=emptyPlayer();
  for(const entry of v1package.payload.entries.slice(0,-1)){
    await verifyProof(entry);
    previous=completeLevel(v1package.payload,previous,entry,{scope:'official',result:'win',usedTools:false,now:'2026-11-30T00:00:00.000Z'}).player;
  }
  await seedIsolatedPlayer(previous);await load('expert100');
  await page.locator('#frontStart').click();await matchFrame(oldFrames[0]);
  await play(old,oldFrames,0,1);
  // Wait for the post-animation checkpoint before closing the V1 page.
  await page.waitForFunction(()=>{const s=JSON.parse(document.querySelector('#runtimeInspection').textContent);
    return s.session?.started&&s.session.runtime.grid.every((c,i)=>c===s.grid[i])&&s.session.runtime.queue.every((q,i)=>q.length===s.queue[i].length);});
  const v1state=await stored('economy'),active=v1state.sessions[v1state.activeSessionId];assert.equal(active.version,old.version);
  await load('expert100-v2');
  assert.deepEqual((await stored('published')).entries.at(-1).level,old.level);
  assert.deepEqual((await stored('published','expert100-v2')).entries.at(-1).level,next.level);
  const seen=await stored('economy');assert.deepEqual(seen.sessions[active.id],active);
  assert.deepEqual(seen.inventory,v1state.inventory);assert.deepEqual(await stored('player'),previous);
  await page.getByRole('button',{name:'继续未结束的挑战'}).click();
  await matchFrame(oldFrames[1]);await save('resume-original-finale');
  await play(old,oldFrames,1,old.proof.path.length);
  const oldResult=await finish(old,active.id);
  const player=await stored('player');assert.equal(Object.keys(player.unlocked).length,100);assert.equal(player.completed[old.levelId].version,old.version);
  for(const id of Object.keys(previous.completed))assert.deepEqual(previous.completed[id],player.completed[id]);
  await load('expert100-v2');await page.locator('#frontLevels').click();
  await page.locator('#levelCards [data-level-id="'+next.levelId+'"]').click();await matchFrame(newFrames[0]);
  const v2active=await inspect();assert.equal(v2active.session.version,next.version);assert.deepEqual(v2active.session.level.queue,next.level.queue);
  await save('v2-finale-start');await play(next,newFrames,0,next.proof.path.length);
  const newResult=await finish(next,v2active.session.id);assert.deepEqual(await stored('player'),player);await save('v2-finale-win');
  await load('expert100');assert.deepEqual(await stored('player'),player);
  await page.locator('#frontCollection').click();assert.equal(await page.locator('#animalCards [data-state="unlocked"]').count(),100);
  await save('shared-collection');
  await page.goto(base+'/game/');await page.getByRole('button',{name:'新关卡准备中'}).waitFor();
  assert.deepEqual(errors,[]);
  const evidence={kind:fixture?'fixture-only':'production-bundle',browser:browser.version(),v1Digest:v1package.integrity.digest,v2Digest:v2package.integrity.digest,
    preconditions:'Disposable browser profile. Only the first 99 player completion records were seeded from the 99 verified V1 proofs. Both finale sessions were played via the game buttons, with a shared-engine state comparison after every click.',
    initialUnlocked:99,finalUnlocked:100,changedFinale:changed,v1ActiveSessionRestored:true,earlier99RecordsUnchanged:true,duplicateWinPreservedRecords:true,
    oldAndNewCatalogCoexist:true,inventorySurvivedInstall:true,ordinaryCatalogStillEmpty:true,oldResult,newResult,errors};
  await writeFile(join(out,'results.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log('Browser verified',evidence.kind,oldResult.steps,newResult.steps,out);
}finally{await browser.close();}
