import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {productionAdUnits} from '../../wechat-minigame/production-ads.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {installAdvertProbe} from '../v100-rc/advert-host.mjs';

// Observe outer rings on the main canvas in display pixels; forward every original call.
function trackCanvas(){
  const create=wx.createCanvas;
  window.rowTrace={frames:[],step:0};
  wx.createCanvas=function(...args){
    const canvas=create.apply(this,args),ctx=canvas.getContext('2d');
    const arc=ctx.arc.bind(ctx),fill=ctx.fill.bind(ctx),text=ctx.fillText.bind(ctx);
    let previousLabels,frame,lastArc;
    function currentFrame(){
      if(previousLabels!==testProbe.labels){
        previousLabels=testProbe.labels;
        frame={ms:performance.now(),step:rowTrace.step,rings:[],digits:[]};
        rowTrace.frames.push(frame);
      }
      return frame;
    }
    function displayPoint(x,y,r=0){
      const m=ctx.getTransform(),z=canvas.getBoundingClientRect();
      return {x:z.left+(m.a*x+m.c*y+m.e)*z.width/canvas.width,
        y:z.top+(m.b*x+m.d*y+m.f)*z.height/canvas.height,r:r*Math.hypot(m.a,m.b)*z.width/canvas.width};
    }
    ctx.arc=function(x,y,r,...more){lastArc=displayPoint(x,y,r);return arc(x,y,r,...more);};
    ctx.fill=function(...args){
      if(lastArc&&(['#e9b339','#e5b331','#fffdf1'].includes(ctx.fillStyle))){
        currentFrame().rings.push({...lastArc,rescue:ctx.fillStyle==='#e9b339',tool:ctx.fillStyle==='#e5b331',alpha:ctx.globalAlpha});
      }
      return fill(...args);
    };
    ctx.fillText=function(label,x,y,...rest){
      if(/^\d+$/.test(String(label)))currentFrame().digits.push({...displayPoint(x,y),text:String(label)});
      return text(label,x,y,...rest);
    };
    return canvas;
  };
}

const [buildKind,base,directory,output]=process.argv.slice(2);
assert(['rc2','r1','r2'].includes(buildKind)&&['5','6'].includes(base),'Expected rc2|r1|r2, 5|6, dist and output paths');
const n=Number(base), name=n===5?'7-6-5':'8-7-6', out=resolve(output,buildKind,name);
await mkdir(out,{recursive:true});
const widths=n===5?[7,6,5]:[8,7,6];
const setup=n===5?[0,0,0,0,0]:[0,0,0,0,1,0];
const choices=n===5?[2,3,0,1]:[2,2,2,2,3];
const remaining=n===5?[[4,5],[null,1],[null,1],[null,null]]:[[4,5],[4,5],[4,3],[4,null],[null,null]];
const firstCompletedAt=n===5?2:4;
const all=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const units=await productionAdUnits();
const report={host:'Windows Chrome offline wx API host, 390×844 CSS pixels. Actual compiled game.js, native Canvas, touchscreen events; rewarded-video completion supplied by the isolated SDK fixture.',
  buildKind,level:1,normalSlots:n,usedExtraTool:n===6,beforeRescueColumns:setup.map(i=>i+1),afterRescueColumns:choices.map(i=>i+1),
  errors:[],touches:[],screens:[],movies:[],states:[],geometry:[],frames:[]};
function rowMetrics(rings){
  const centers=rings.map(r=>r.x),gaps=centers.slice(1).map((x,i)=>x-centers[i]),radii=rings.map(r=>r.r);
  return {count:rings.length,centers,radii,midpoint:(centers.at(-1)+centers[0])/2,
    pitchRange:Math.max(...gaps)-Math.min(...gaps), minClearance:Math.min(...gaps.map((g,i)=>g-radii[i]-radii[i+1]))};
}
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});let host;
try{
  const storage=new Map(),session=new OperationsSession(all,storage,{config:structuredClone(DEFAULT_CONFIG),catalogAnimals:all});
  assert(session.start(all[0].levelId).ok);
  if(n===6)assert(session.tool('extra').ok);
  for(const col of setup)assert(session.pick(col).ok);
  assert(session.rescuePending&&session.runtime.slots.length===n);
  storage.set('animal-catcher.wechat.capture-practice.v1','completed');
  host=await openHost(browser,{directory,output:out,report,beforeGame:new Function('('+installAdvertProbe.toString()+')();('+trackCanvas.toString()+')();')});
  const h=host;
  await h.page.evaluate(entries=>{localStorage.clear();for(const [k,v] of entries)localStorage.setItem(k,v);},[...storage]);
  await h.page.reload();await h.tap('继续上次挑战');await h.page.waitForTimeout(750);
  await h.tap('▷ 看视频继续捕捉');assert.deepEqual(await h.page.evaluate(()=>adProbe.shows),[units.revive]);
  await h.page.evaluate(()=>adProbe.close(true));await h.label('捕捉进度');await h.page.waitForTimeout(750);
  async function state(step){
    const s=await h.session(),live=s.runtime;
    assert.equal(live.slots.length,n);
    const snap={step,normal:live.slots.map(b=>b?{id:b.id,remaining:b.n}:null),
      rescue:live.rescueSlots.map(b=>b?{id:b.id,remaining:b.n}:null),queue:live.queue.map(col=>col.map(b=>b.id))};
    report.states.push(snap);
    return snap;
  }
  const first=await state(0);
  assert.deepEqual(first.rescue,[{id:49,remaining:8},{id:16,remaining:7}]);
  const fullFrame=await h.page.evaluate(n=>rowTrace.frames.findLast(f=>f.rings.filter(r=>r.rescue).length===2&&f.rings.filter(r=>!r.rescue).length===n),n);
  assert(fullFrame,'No rescue row observed on the actual main canvas');
  const y=fullFrame.rings.find(r=>r.rescue).y;
  async function still(step,expected){
    const file='slots-'+expected;
    await h.shot(file);
    const frame=await h.page.evaluate(y=>rowTrace.frames.findLast(f=>f.rings.some(r=>!r.rescue&&Math.abs(r.y-y)<1)),y);
    const rings=frame.rings.filter(r=>Math.abs(r.y-y)<1);
    const metrics=rowMetrics(rings);
    assert.equal(metrics.count,expected);assert(rings.every(r=>Math.abs(r.alpha-1)<.01));
    if(buildKind!=='rc2'){
      assert(metrics.pitchRange<.05,'non-uniform pitch in '+expected+' stable ring centers');
      assert(Math.abs(metrics.midpoint-195)<.05,'row not centered on 390px screen');
      assert(metrics.minClearance>0);
      assert(Math.max(...metrics.radii)-Math.min(...metrics.radii)<.05);
    }
    if(buildKind==='r2'){
      assert.equal(rings.filter(r=>!r.rescue&&!r.tool).length,5);
      assert.equal(rings.filter(r=>r.tool).length,n-5);
      assert.equal(rings.filter(r=>r.rescue).length,expected-n);
      if(n===6){
        const toolRing=rings.find(r=>r.tool);
        assert.equal(toolRing.x,metrics.centers[5]);
        const occupant=report.states.at(-1).normal[5];
        if(occupant)assert(frame.digits.some(p=>Math.abs(p.x-toolRing.x)<1&&Math.abs(p.y-y)<20&&p.text===String(occupant.remaining)));
      }
      const labels=await h.labels();
      assert(labels.some(l=>/\d+%/.test(l.t)),'missing capture percentage');
      assert(!labels.some(l=>l.x>250 && Math.abs(l.y-y)<65 && /^\d+\s*\/\s*[56]$/.test(l.t)),'obsolete slot counter');
      metrics.toolGold=rings.filter(r=>r.tool).length;
      metrics.rescueGold=rings.filter(r=>r.rescue).length;
    }
    const balls=report.states.at(-1).rescue;
    const gold=rings.filter(r=>r.rescue);
    if(gold.length===1){
      const surviving=balls.find(Boolean);
      assert(surviving);
      assert(frame.digits.some(p=>Math.abs(p.x-gold[0].x)<1&&Math.abs(p.y-y)<20&&p.text===String(surviving.remaining)),'surviving capacity label detached from gold ring');
    }
    report.geometry.push({step,file,rescueIds:balls.map(b=>b?.id??null),...metrics});
  }
  async function play(){
    await still(0,widths[0]);
    for(const [i,col] of choices.entries()){
      const prior=report.states.at(-1);
      await h.page.evaluate(k=>{rowTrace.step=k;},i+1);
      await h.pick(col,0,{delay:100});
      const s=await state(i+1);
      assert.deepEqual(s.rescue.map(b=>b?.remaining??null),remaining[i]);
      assert.equal(s.queue[col].length,prior.queue[col].length-1);
      await h.page.waitForTimeout(1800);
      if(i+1===firstCompletedAt)await still(i+1,widths[1]);
      if(i+1===choices.length)await still(i+1,widths[2]);
    }
    return {rescueIds:[49,16],firstCompleted:n===5?49:16,lastCompleted:n===5?16:49,normalSlots:n};
  }
  if(buildKind!=='rc2')await h.movie(name,play);else await play();
  const frames=await h.page.evaluate(y=>rowTrace.frames.map(f=>({step:f.step,ms:f.ms,rings:f.rings.filter(r=>Math.abs(r.y-y)<1)})).filter(f=>f.rings.some(r=>!r.rescue)),y);
  report.frames=frames;
  report.layoutMoves=[];
  for(let index=0;index<2;index++){
    const from=report.geometry[index],to=report.geometry[index+1];
    const others=frames.filter(f=>f.step===to.step&&f.rings.length===to.count);
    const xs=others.map(f=>f.rings[0].x);
    const moving=others.filter(f=>Math.abs(f.rings[0].x-from.centers[0])>.1&&Math.abs(f.rings[0].x-to.centers[0])>.1);
    if(buildKind!=='rc2'){
      assert(moving.length>=2,'missing intermediate slot coordinates');
      assert(xs.every((x,i)=>!i||x>=xs[i-1]-.05),'ordinary slot reverses direction');
      for(const f of others)assert(rowMetrics(f.rings).minClearance>-.05,'overlapping visible rings');
    }
    report.layoutMoves.push({from:from.count,to:to.count,intermediateFrames:moving.length,
      firstMovingFrameMs:moving[0]?.ms??null,lastMovingFrameMs:moving.at(-1)?.ms??null});
  }
  const save=await h.saved();
  assert.equal(Object.values(save.economy.ads).filter(reward=>reward.scene==='revive'&&reward.claimed).length,1);
  assert.deepEqual(report.errors,[]);
  report.passed=true;
}finally{
  await writeFile(join(out,'record.json'),JSON.stringify(report,null,2));
  await host?.close();await browser.close();
}
console.log(JSON.stringify({passed:report.passed,binary:report.binary,steps:report.layoutMoves,geometry:report.geometry,movies:report.movies}));
