import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const args=process.argv.slice(2);
const folder=resolve('docs/v0300-stage1/difficulty-v2/touch');
const directory=resolve('wechat-minigame/dist-zoo-difficulty-v2');
const sizes=[[390,844],[375,667],[393,852],[360,640],[430,932]];
const {samples}=JSON.parse(await readFile('campaign/v0300/stage1/roster.json','utf8'));
const browser=await chromium.launch({channel:'chrome'});
const count=queue=>queue.reduce((sum,lane)=>sum+lane.length,0);

async function play(sample,index){
  const entry=JSON.parse(await readFile('campaign/v0300/difficulty-v2/selected/'+sample.animalId+'.json','utf8'));
  const [width,height]=sizes[index],output=join(folder,sample.animalId);
  await mkdir(output,{recursive:true});
  const report={environment:'Windows Chrome '+browser.version()+' / WeChat Canvas touch host / offline',
    width,height,name:sample.name,version:entry.version,fingerprint:entry.proof.fingerprint,touches:[],errors:[],screens:[],steps:[]};
  const host=await openHost(browser,{size:{width,height},output,report,directory,storagePrefix:'zoo-stage1-art2:'});
  try{
    await host.tap('关卡选择');await host.tap(entry.sortOrder+' · '+sample.name);
    await host.label('捕捉槽位');await host.shot('start');
    let active=await host.session();assert.equal(active.version,entry.version);assert.equal(active.levelId,entry.levelId);
    assert.deepEqual(active.level,entry.level);
    const startingBalls=count(active.runtime.queue);
    for(const [i,column] of entry.proof.path.entries()){
      const before=count(active.runtime.queue);
      let advanced=false;
      for(let retry=0;retry<60;retry++){
        await host.pick(column,0,{delay:retry?120:65});
        const next=await host.session();
        if(!next || count(next.runtime.queue)<before){
          const removed=before-(next?count(next.runtime.queue):0);
          assert(removed===1 || removed===2,'Unexpected queue change: '+removed);
          assert(next?.status!=='rescue-pending','Proof reached a loss in Canvas');
          report.steps.push({step:i+1,column,balls:removed,retry});
          active=next;advanced=true;break;
        }
      }
      assert(advanced,'No legal touch accepted at step '+(i+1));
      if(!active)assert.equal(i,entry.proof.path.length-1);
    }
    await host.page.waitForFunction(()=>testProbe.labels.some(label=>label.t==='新动物解锁！'),null,{timeout:125000});
    await host.shot('win');
    const saved=await host.saved(),receipt=saved.settlements[Object.keys(saved.settlements).find(id=>saved.settlements[id].levelId===entry.levelId)];
    assert.equal(receipt.status,'won');assert.equal(receipt.usedTools,false);assert.equal(receipt.revives,0);
    assert.equal(saved.player.completed[entry.levelId].version,entry.version);assert(saved.player.unlocked[entry.animalId]);
    assert.equal(report.steps.reduce((n,s)=>n+s.balls,0),startingBalls);
    report.particles=await host.page.evaluate(()=>({frames:particleFrames.length,multipleColors:particleFrames.filter(f=>f.colors.length>1).length}));
    assert(report.particles.frames>0);assert.deepEqual(report.errors,[]);report.passed=true;
    console.log(sample.name,report.steps.length+' touches, won',report.particles);
  }finally{
    await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
    await host.close();
  }
}
try{
  for(const [i,s] of samples.entries())if(!args.length||args.includes(s.animalId.slice(-3)))await play(s,i);
}finally{await browser.close();}
