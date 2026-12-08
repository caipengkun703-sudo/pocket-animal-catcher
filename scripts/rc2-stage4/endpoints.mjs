import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
const out=process.argv[2],rows=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const proofs=JSON.parse(await readFile(join(out,'proofs/final-levels.json'))).rows;
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const report={errors:[],touches:[],screens:[],cases:[]};
try{
 for(const n of [100,125]){
  const h=await openHost(browser,{output:out,report});
  try{
   const storage=new Map(),prior=rows.slice(0,n-1);
   storage.set('animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),inventory:{undo:1,extra:1,grab:1,net:1}}}));
   const g=new OperationsSession(rows,storage,{catalogAnimals:rows}),proof=proofs[n-1].fullPath;
   assert(g.start(rows[n-1].levelId).ok);for(const c of proof.slice(0,-1))assert(g.pick(c).ok);
   await h.page.evaluate(pairs=>{localStorage.clear();for(const [k,v] of pairs)localStorage.setItem(k,v);},[...storage]);await h.page.reload();
   await h.tap('继续上次挑战');await h.label('捕捉进度');await h.page.waitForTimeout(700);
   await h.pick(proof.at(-1));await h.label(n===125?'全部关卡完成！':'捕捉成功！');
   const labels=(await h.labels()).map(r=>r.t),save=await h.saved();
   assert.equal(Object.keys(save.player.completed).length,n);
   const next=labels.find(t=>t.includes('下一关'));
   if(n===100){assert(next);await h.tap(next);await h.label('捕捉进度');assert.equal((await h.session()).levelId,rows[100].levelId);}
   else {assert(labels.some(t=>t.includes('已完成全部 125 关')));assert(!next);await h.shot('final-125');}
   report.cases.push({n,labels,nextLevel:n===100?rows[100].levelId:null});
  }finally{await h.close();}
 }
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(out,'endpoints.json'),JSON.stringify(report,null,2));await browser.close();}
