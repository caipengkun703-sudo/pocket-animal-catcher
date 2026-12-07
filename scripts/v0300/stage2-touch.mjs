// End-to-end touches against the compiled production Mini Game on the offline Chromium Canvas host.
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {readOfficialEntries} from './stage2-content.mjs';
import {importTypeScript} from './difficulty-audit-save.mjs';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const roster=await readOfficialEntries();
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const initial=JSON.parse(gunzipSync(await readFile('docs/v0300-stage2/audit/legacy-after-100.json.gz')));
const meta=JSON.parse(await readFile('campaign/v0300/stage2/roster.json'));
const stages=roster.map(e=>({...e,name:e.name??e.level.name,categoryId:e.animalId.split('-')[1],category:e.animalId.startsWith('animal-zoo-')?'动物园动物':'',caption:e.name??e.level.name,displayNumber:meta.animals.find(a=>a.animalId===e.animalId)?.displayNumber??e.sortOrder}));
const browser=await chromium.launch({channel:'chrome'});
const sizeOf=q=>q.reduce((sum,c)=>sum+c.length,0);
async function test(order){
  const state=new Map(initial),animal=meta.animals.find(x=>x.order===order);
  let serial=0;
  const s=new OperationsSession(stages,state,{catalogAnimals:stages,now:()=>Date.UTC(2026,11,7,4),makeId:()=>'touch-preparation-'+(++serial)});
  for(const e of roster.slice(100,order-1)){
    assert(s.start(e.levelId).ok);for(const col of e.proof.path)assert(s.pick(col).ok);
    assert.equal(s.outcome,'win');
  }
  const e=roster[order-1],out=resolve('docs/v0300-stage2/touch',String(order));
  await mkdir(out,{recursive:true});
  const report={environment:'Windows Chrome '+browser.version()+' / offline Canvas host for WeChat / synthetic legacy save',order,
    levelId:e.levelId,animalId:e.animalId,fingerprint:e.proof.fingerprint,steps:[],screens:[],touches:[],errors:[],passed:false};
  const host=await openHost(browser,{output:out,report,practiceStatus:null,size:order===125?{width:360,height:640}:{width:390,height:844}});
  try{
    await host.page.evaluate(entries=>{for(const [k,v] of entries)localStorage.setItem(k,v)},[...state]);
    await host.page.reload();
    const progress=await host.page.waitForFunction(n=>testProbe.labels.find(l=>l.t.replaceAll(' ','')==='已捕捉'+n+'/125')?.t,order-1);
    report.homeProgress=await progress.jsonValue();await host.tap('关卡选择');
    await host.tap(order+' · '+animal.name);
    await host.label('捕捉槽位');
    await host.shot('battle');
    let active=await host.session();assert.equal(active.levelId,e.levelId);assert.deepEqual(active.level.board,e.level.board);
    for(const [i,col] of e.proof.path.entries()){
      const before=sizeOf(active.runtime.queue);
      for(let k=0;k<100;k++){
        await host.pick(col,0,{delay:k?105:60});const next=await host.session();
        if(!next||sizeOf(next.runtime.queue)<before){
          const n=before-(next?sizeOf(next.runtime.queue):0);
          assert(n===1||n===2);assert.notEqual(next?.status,'rescue-pending');
          report.steps.push({step:i+1,col,n});active=next;break;
        }
      }
      assert.equal(report.steps.length,i+1);
    }
    await host.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='新动物解锁！'),null,{timeout:125000});
    await host.shot('collection');
    let save=await host.saved();assert(save.player.completed[e.levelId]);assert(save.player.unlocked[e.animalId]);
    const labels=(await host.labels()).map(l=>l.t);
    report.settlement=labels.slice(labels.lastIndexOf('新动物解锁！'));
    if(order===125){
      assert(report.settlement.join('').includes('已完成全部 125 关'));assert(report.settlement.includes('再次挑战'));
      assert.equal(Object.keys(save.player.unlocked).length,125);
    }else{
      await host.tap('继续挑战');assert.equal((await host.session()).levelId,roster[order].levelId);
    }
    report.particles=await host.page.evaluate(()=>({frames:particleFrames.length,multicolor:particleFrames.filter(f=>f.colors.length>1).length,
      loadedPackages:testProbe.loaded,imageErrors:testProbe.imageErrors}));
    assert(report.particles.multicolor>0);assert.deepEqual(report.particles.imageErrors,[]);assert.deepEqual(report.errors,[]);report.passed=true;
    console.log(order,animal.name,report.steps.length,report.particles.multicolor,'multi-color frames');
  }finally{
    await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await host.close();
  }
}
try{for(const order of (process.argv.slice(2).length?process.argv.slice(2).map(Number):[101,108,125]))await test(order);}
finally{await browser.close();}
