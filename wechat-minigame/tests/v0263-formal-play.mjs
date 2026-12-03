// Touch seven shipped levels. The only fixture is progress in the preceding stages.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {readReleaseEntries} from '../build.mjs';
import {initialRuntime,runtimeFor} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';
import {openHost} from './operations-host.mjs';

const entries=await readReleaseEntries();
const directory=resolve(process.env.AC_WX_DIST??'wechat-minigame/dist');
const root=resolve(process.env.AC_QA_OUTPUT??'docs/v0263/final','play');
const cases=[
  [1,320,568,20,0,50,2],[6,390,844,47,34,79,3],[10,360,640,24,12,57,2],
  [25,375,667,20,0,50,2],[50,393,852,55,34,87,3],[75,430,932,59,34,91,3],[100,412,915,28,24,66,2.625]
];
function geometry(queue){
  const result={};
  queue.forEach((balls,c)=>balls.forEach((b,row)=>{if(b.bond!=null)result[b.id]={id:b.id,mate:b.bond,column:c,row};}));
  return result;
}
function validateTransitions(previous,current,picked,trace,step){
  for(const a of Object.values(current)){
    const b=current[a.mate];assert(b&&b.mate===a.id);
    if(a.id>b.id)continue;
    const pair=[a,b].map(({id,row,column})=>({id,row,column}));
    assert.equal(Math.abs(a.column-b.column),1);
    if(!previous[a.id]){
      assert.deepEqual([a.row,b.row].sort(),[0,1]);trace.push({step,event:'activated',pair});
    }else{
      assert.equal(previous[a.id].mate,a.mate);
      if(a.row===b.row&&previous[a.id].row!==previous[b.id].row)trace.push({step,event:'horizontal after refill',pair});
    }
  }
  for(const a of Object.values(previous))if(!current[a.id]&&a.id<a.mate){
    assert(picked.includes(a.id)&&picked.includes(a.mate));trace.push({step,event:'selected together',ids:[a.id,a.mate]});
  }
}
const browser=await chromium.launch({channel:'chrome'});
try{
  for(const [order,width,height,top,bottom,capsuleBottom,dpr] of cases){
    if(process.argv.length>2&&!process.argv.slice(2).includes(String(order)))continue;
    const size={width,height},display={top,bottom,capsuleBottom,dpr},prior=entries.slice(0,order-1);
    const stage=entries[order-1],output=join(root,String(order).padStart(3,'0'));await mkdir(output,{recursive:true});
    const report={order,levelId:stage.levelId,fingerprint:stage.proof.fingerprint,animalId:stage.animalId,size,display,
      environment:'Windows / offline Chrome '+browser.version()+' / actual compiled game.js / emulated WeChat viewport',
      touches:[],screens:[],errors:[],steps:[],bondTrace:[],tools:0,rescues:0};
    const seed={version:1,active:null,stats:{completed:prior.map(s=>s.levelId),collected:prior.map(s=>s.animalId),inventory:{undo:3,extra:3,net:3,grab:3}}};
    const h=await openHost(browser,{seed,size,display,output,report,directory});
    try{
      await h.tap('开始捕捉');await h.label('捕捉槽位');
      const initial=await h.session();assert.equal(initial.levelId,stage.levelId);
      const rules=runtimeFor(stage.level);let reference=initialRuntime(stage.level);
      const total=reference.grid.filter(x=>x>=0).length,seen=new Set();let bonds=geometry(reference.queue);
      assert.deepEqual(initial.runtime,reference);validateTransitions({},bonds,[],report.bondTrace,0);
      const labels=await h.labels();assert(!labels.some(l=>l.t.includes('等待')));
      assert(!labels.some(l=>l.t==='背包'));
      for(const name of ['捕捉槽位','+1槽','捕捉网','捕捉球','提示']){
        const label=await h.label(name);assert(label.x>=0&&label.x<=width&&label.y>=capsuleBottom&&label.y<=height-bottom,name);
      }
      await h.page.screenshot({path:join(output,'start.png')});
      for(const [i,column] of stage.proof.path.entries()){
        const pick=rules.selection(reference.queue,reference.slots,column);assert(pick?.length);
        const ids=[];
        for(const pos of pick){
          const [ball]=reference.queue[pos.c].splice(pos.row,1),slot=reference.slots.indexOf(null);
          assert(slot>=0);ids.push(ball.id);reference.slots[slot]={...ball,display:ball.n,ready:false,running:false,serial:++reference.serial};
        }
        const turn=confirmSelection(rules,reference,total);reference=turn.state;
        for(const e of turn.events){assert(!seen.has(e.pixel));seen.add(e.pixel);}
        await h.pick(column,0,{delay:16});
        const actual=await h.session(),last=i===stage.proof.path.length-1;
        if(!last||actual){assert(actual);assert.deepEqual(actual.runtime,reference);}
        const fresh=geometry(reference.queue);
        validateTransitions(bonds,fresh,ids,report.bondTrace,i+1);bonds=fresh;
        report.steps.push({column,ids,pixels:turn.events.length,colors:[...new Set(turn.events.map(e=>e.color))],lanes:[...new Set(turn.events.map(e=>e.ballId))]});
        if(order===6&&((i===0&&Object.keys(bonds).length)||turn.freshBondIds.length))await h.page.screenshot({path:join(output,'bonds-'+(i+1)+'.png')});
      }
      await h.page.waitForFunction(()=>testProbe.labels.some(x=>x.t==='新动物解锁！'),null,{timeout:125000});

      await h.page.waitForFunction(id=>testProbe.art.some(p=>p.includes(id+'-collection.')),stage.animalId);
      await h.page.screenshot({path:join(output,'win.png')});
      const saved=await h.saved(),receipt=Object.values(saved.settlements).find(r=>r.levelId===stage.levelId&&r.status==='won');
      assert(receipt);assert(saved.player.completed[stage.levelId]&&saved.player.unlocked[stage.animalId]);assert.equal(seen.size,total);
      const observations=await h.page.evaluate(()=>({frames:particleFrames.length,multi:particleFrames.filter(f=>f.colors.length>=2).length,maxColors:Math.max(0,...particleFrames.map(f=>f.colors.length))}));
      report.particles=observations;report.pixels=total;report.receipt=receipt;
      assert.deepEqual(report.errors,[]);report.passed=true;console.log(order,'won',report.steps.length,'moves',total,'pixels',observations);
    }finally{await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');await h.close();}
  }
}finally{await browser.close();}
