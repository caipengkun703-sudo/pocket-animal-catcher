// Only drives the packaged game.js using touches. A migrated four-win fixture unlocks 005.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost,crop} from './operations-host.mjs';
import {readAcceptedEntries} from '../../scripts/visible-bonds/content.mjs';
const [directory,version,actionList='']=process.argv.slice(2);
if(!directory||!['before','after'].includes(version))throw Error('Pass a WeChat build directory, before/after, and optional comma-separated 1-based column inputs, such as 2,1.');
const output=resolve('docs/v0262.1/ui',version);
await mkdir(output,{recursive:true});
const entries=await readAcceptedEntries(),level=entries[4],first=entries.slice(0,4);
const seed={version:1,stats:{completed:first.map(s=>s.levelId),collected:first.map(s=>s.animalId),inventory:{undo:3,extra:3,grab:2,net:0}},active:null};
const report={levelId:level.levelId,buildVersion:version,platform:'Windows Chrome, emitted offline WeChat game.js using Canvas 2D and touch platform adapter',size:crop,fixture:'Prior four completions and the screenshot inventory (3/3/2/0) are seeded in an isolated local profile. Game starts with the actual released 005 board and performs each selected action normally.',touches:[],screens:[],errors:[],states:[]};
const browser=await chromium.launch({channel:'chrome'});
let h;
function describe(v){
  const q=v.runtime.queue,pairs=q.flatMap((col,x)=>col.map((b,y)=>({id:b.id,column:x+1,row:y+1,bond:b.bond||null,color:b.c,capacity:b.n})));
  return {revision:v.revision,queueCount:pairs.length,pixelsCaptured:level.level.board.cells.filter(x=>x>=0).length-v.runtime.grid.filter(x=>x>=0).length,slots:v.runtime.slots.map(b=>b&&{id:b.id,c:b.c,n:b.n}),bindings:pairs.filter(b=>b.bond),visible:pairs.filter(b=>b.row<=3)};
}
try{
  h=await openHost(browser,{seed,output,report,directory});
  await h.tap('开始捕捉');await h.label('捕捉槽位');
  let active=await h.session();assert.equal(active.levelId,level.levelId);
  report.states.push(describe(active));await h.shot('005-opening');
  for(const token of actionList.split(',').filter(Boolean)){
    if(token==='g'){await h.tap('随手拿');continue;}
    const [col,row=1]=token.split(':').map(Number);
    await h.pick(col-1,row-1,{delay:150});active=await h.session();
    assert.ok(active);const state=describe(active);
    assert.ok(state.queueCount<report.states.at(-1).queueCount,'illegal input '+token);
    report.states.push(state);
    await h.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='选择合适颜色的捕捉球'),null,{timeout:20000});
  }
  if(actionList){
    await h.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='74 / 488 像素')&&testProbe.labels.some(l=>l.t==='4/5'),null,{timeout:25000});
    await h.page.waitForTimeout(500);await h.shot('005-progress');
    report.renderedLabels=(await h.labels()).map(t=>t.t);
    const last=report.states.at(-1);
    assert.deepEqual(last.slots.map(b=>b&&[b.c,b.n]),[[3,9],[3,9],[1,10],[1,10],null]);
    assert.deepEqual(last.visible.filter(b=>b.column===2).map(b=>[b.id,b.bond]),[[26,25],[34,33]]);
    if(version==='after'){
      await h.pick(1,0);await h.label('伙伴在第3列第11排，需双列首位及两空槽');assert.deepEqual(describe(await h.session()),last);
      await h.pick(1,1);await h.label('伙伴在第1列第7排，需双列首位及两空槽');assert.deepEqual(describe(await h.session()),last);
      await h.shot('005-partner-hint');
    }
    await h.page.reload();await h.tap('继续上次挑战');await h.label('捕捉槽位');
    assert.deepEqual(describe(await h.session()),report.states.at(-1));
    await h.shot('005-resume');
    await h.tap('撤回');await h.page.waitForTimeout(500);
    const undone=describe(await h.session());assert.deepEqual(undone.bindings,report.states.at(-2).bindings);
    report.undo=undone;await h.shot('005-undo');
    await h.tap('重开');await h.page.waitForTimeout(350);report.retry=describe(await h.session());
    assert.deepEqual(report.retry.bindings,report.states[0].bindings);
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  await writeFile(join(output,'record.json'),JSON.stringify(report,null,2)+'\n');
  await h?.close();await browser.close();
}
