// Exercise an update using two unmodified releases and the same on-disk browser profile.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {installCanvasHost} from './canvas-host.mjs';

const project=fileURLToPath(new URL('../../',import.meta.url));
const priorRoot=resolve(process.argv[2]??join(project,'..','v0260'));
const root0=join(priorRoot,'wechat-minigame','dist'),root1=join(project,'wechat-minigame','dist');
const hash=raw=>createHash('sha256').update(raw).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const firstTwo=await Promise.all(['001','002'].map(num=>json(join(priorRoot,'campaign','v0251','stage1','levels',num+'.json'))));
const oldCards=await json(join(priorRoot,'wechat-minigame','generated','catalog.json'));
const oldHash=hash(await readFile(join(root0,'game.js'))),newHash=hash(await readFile(join(root1,'game.js')));
assert.notEqual(oldHash,newHash);
const gameConfig=await json(join(root1,'game.json'));
const packages=(gameConfig.subPackages??gameConfig.subpackages??[]).map(p=>p.name??p.root);
const key='animal-catcher.wechat.player.v1', sound='animal-catcher.wechat.preferences.sound.v1';
const scratch=await mkdtemp(join(tmpdir(),'animal-wechat-upgrade-'));
const shell=join(scratch,'index.html'),address=pathToFileURL(shell).href,profile=join(scratch,'chrome');
const report={method:'Two actual released game.js bundles, same address, same persistent Chrome profile, real touchscreen events and Canvas, wx API shim. Empty initial local storage; no save injection or migration by the harness.',oldGameJsSha256:oldHash,newGameJsSha256:newHash,network:[],errors:[],checks:[]};
let context,page;
async function mount(dir){
  await writeFile(shell,'<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="'+pathToFileURL(dir+'/').href+'"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><body><script src="game.js"></script>');
}
async function launch(){
  context=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,hasTouch:true,isMobile:true,offline:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  report.browser=context.browser().version();
  await context.addInitScript(installCanvasHost,{prefix:key,packages});
  page=await context.newPage();
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))report.network.push(r.url());});
  await page.goto(address);
}
const gate=t=>page.waitForFunction(t=>testProbe.labels.some(l=>l.t===t),t,{timeout:8000});
async function tap(text){
  await gate(text);
  const p=await page.evaluate(t=>testProbe.labels.find(l=>l.t===t),text);
  await page.touchscreen.tap(Math.round(p.x+(p.align==='left'?3:p.align==='right'?-3:0)),Math.round(p.y));
}
const stored=()=>page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])));
const saved=()=>page.evaluate(k=>JSON.parse(wx.getStorageSync(k)),key);
async function front(){
  await gate('捕捉区');
  const centers=await page.evaluate(()=>{
    const l=testProbe.labels,i=l.findIndex(x=>/^共 \d+ 颗$/.test(x.t)),j=l.findIndex(x=>x.t==='撤销');
    const n=l.slice(i+1,j).filter(x=>/^\d+$/.test(x.t)),y=Math.min(...n.map(v=>v.y));
    return n.filter(v=>Math.abs(v.y-y)<.1).sort((a,b)=>a.x-b.x);
  });
  assert.equal(centers.length,4);
  return centers;
}
async function pick(centers,column){
  const count=(await saved()).active.state.queue.flat().length,p=centers[column];
  await page.touchscreen.tap(Math.round(p.x),Math.round(p.y));
  await page.waitForFunction(({key,count})=>{const active=JSON.parse(wx.getStorageSync(key)).active;return !active||active.state.queue.flat().length<count;},{key,count},{timeout:8000});
}
function snapshot(storage){
  const s=JSON.parse(storage[key]),a=s.active;
  return {sha256:hash(storage[key]),previousSha256:hash(storage[key+'.previous']),sound:storage[sound],levelId:a.levelId,version:a.version,
    levelFingerprint:a.fingerprint,remainingPixels:a.state.grid.filter(c=>c>=0).length,historySteps:a.history.length,completed:s.stats.completed,collected:s.stats.collected,inventory:s.stats.inventory};
}
try{
  await mount(root0);await launch();await gate('开始捕捉');assert.deepEqual(await stored(),{});
  await tap('声音 开');await gate('声音 关');await tap('开始捕捉');
  let centers=await front();
  for(const column of firstTwo[0].proof.path)await pick(centers,column);
  await gate('新动物解锁');
  assert.deepEqual((await saved()).stats.collected,[oldCards[0].animalId]);await tap('下一关');
  centers=await front();await tap('加一槽');
  assert.equal((await saved()).stats.inventory.extra,2);
  const path=firstTwo[1].proof.path;
  for(const column of path.slice(0,3))await pick(centers,column);
  await tap('撤销');assert.equal((await saved()).stats.inventory.undo,2);
  for(const column of path.slice(2,4))await pick(centers,column);
  const before=await stored(),s0=await saved();
  assert.equal(s0.active.levelId,oldCards[1].levelId);assert.equal(s0.active.fingerprint,oldCards[1].fingerprint);
  assert.ok(s0.active.history.length>=4);assert.equal(before[sound],'off');
  report.beforeUpgrade=snapshot(before);
  report.checks.push('V0.26.0: first stage won via '+firstTwo[0].proof.path.length+' touches, inventory extra and undo each spent once, second stage four moves in progress');
  await mount(root1);await page.reload();await gate('新手教学');await gate('声音 关');
  assert.equal(page.url(),address);assert.deepEqual(await stored(),before);
  await tap('继续上次挑战');centers=await front();assert.deepEqual(await saved(),s0);assert.deepEqual(await stored(),before);
  report.afterUpgrade=snapshot(await stored());
  report.checks.push('V0.26.1 upgrade and resume: all local keys, primary and previous backup byte-identical; active board, slots, queues, history, ID, fingerprint, inventory, collections and sound matched');
  await pick(centers,path[4]);
  const advanced=await stored();
  assert.notEqual(advanced[key],before[key]);assert.deepEqual(JSON.parse(advanced[key]).stats,s0.stats);
  report.afterFirstNewMove=snapshot(advanced);
  await context.close();context=null;
  await launch();await gate('新手教学');await gate('声音 关');
  assert.equal(page.url(),address);assert.deepEqual(await stored(),advanced);
  await tap('继续上次挑战');assert.deepEqual(await stored(),advanced);
  centers=await front();for(const column of path.slice(5))await pick(centers,column);
  await gate('新动物解锁');const completed=await saved();
  assert.equal(completed.active,null);
  assert.deepEqual(completed.stats.completed,oldCards.slice(0,2).map(c=>c.levelId));
  assert.deepEqual(completed.stats.collected,oldCards.slice(0,2).map(c=>c.animalId));
  assert.deepEqual(completed.stats.inventory,s0.stats.inventory);
  report.checks.push('Closed and relaunched Chrome with the same on-disk profile; every saved byte retained. Continued the second level to a genuine success settlement');
  report.afterRelaunchAndWin={completed:completed.stats.completed,collected:completed.stats.collected,inventory:completed.stats.inventory};
  assert.deepEqual(await page.evaluate(()=>testProbe.modals),[]);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.network,[]);report.passed=true;
}catch(error){report.failure=String(error);throw error;}
finally{
  await context?.close();const reportPath=join(project,'docs','v0261','upgrade.json');
  await mkdir(dirname(reportPath),{recursive:true});await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
  const target=await realpath(scratch),parent=await realpath(tmpdir());
  assert.equal(dirname(target),parent);assert.match(target.slice(parent.length+1),/^animal-wechat-upgrade-[\w-]+$/);
  await rm(target,{recursive:true,force:true,maxRetries:3,retryDelay:200});
}
