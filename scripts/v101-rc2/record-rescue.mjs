import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {productionAdUnits} from '../../wechat-minigame/production-ads.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {installAdvertProbe} from '../v100-rc/advert-host.mjs';

// Listen to the actual rendering context from the host. All calls are forwarded to Canvas 2D.
function observeRings(){
  const original=wx.createCanvas;
  window.rescueProbe={frames:[],step:-1};
  wx.createCanvas=function(...args){
    const canvas=original.apply(this,args),ctx=canvas.getContext('2d');
    const arc=ctx.arc.bind(ctx),fill=ctx.fill.bind(ctx),glyph=ctx.fillText.bind(ctx);
    let prevLabels,frame,arcLast;
    function current(){
      if(prevLabels!==testProbe.labels){
        prevLabels=testProbe.labels;
        frame={at:performance.now(),step:rescueProbe.step,rings:[],digits:[]};
        rescueProbe.frames.push(frame);
      }
      return frame;
    }
    function point(x,y){
      const m=ctx.getTransform(),z=canvas.getBoundingClientRect();
      return {x:(m.a*x+m.c*y+m.e)*z.width/canvas.width,y:(m.b*x+m.d*y+m.f)*z.height/canvas.height,scale:Math.hypot(m.a,m.b)*z.width/canvas.width};
    }
    ctx.arc=function(x,y,r,...more){arcLast={...point(x,y),r};return arc(x,y,r,...more);};
    ctx.fill=function(...args){
      if(arcLast && ['#e9b339','#fffdf1'].includes(ctx.fillStyle)){
        const {x,y,r,scale}=arcLast;current().rings.push({gold:ctx.fillStyle==='#e9b339',x,y,r:r*scale,alpha:ctx.globalAlpha});
      }
      return fill(...args);
    };
    ctx.fillText=function(t,x,y,...rest){
      if(/^\d+$/.test(String(t)))current().digits.push({...point(x,y),text:String(t),alpha:ctx.globalAlpha});
      return glyph(t,x,y,...rest);
    };
    return canvas;
  };
}
const [version,directory,output]=process.argv.slice(2);
assert(['before','after'].includes(version));
const out=resolve(output,version);
await mkdir(out,{recursive:true});
const report={host:'Windows Chrome, 390×844 logical pixels, offline WeChat API host running original packaged game.js. Ad completion is an SDK fixture; the movie and screenshots are actual rendered interactions.',level:1,version,touches:[],errors:[],screens:[],movies:[],states:[],ringTrace:[],summary:[]};
const all=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const units=await productionAdUnits();
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});let h;
try{
  const storage=new Map(),session=new OperationsSession(all,storage,{config:structuredClone(DEFAULT_CONFIG),catalogAnimals:all});
  assert(session.start(all[0].levelId).ok);
  const prefix=[0,0,0,0,0];
  for(const c of prefix)assert(session.pick(c).ok);
  assert(session.rescuePending);
  storage.set('animal-catcher.wechat.capture-practice.v1','completed');
  const hook=new Function('('+installAdvertProbe.toString()+')();('+observeRings.toString()+')();');
  h=await openHost(browser,{directory,output:out,beforeGame:hook,report});
  await h.page.evaluate(s=>{localStorage.clear();for(const [k,v] of s)localStorage.setItem(k,v);},[...storage]);
  await h.page.reload();
  await h.tap('继续上次挑战');
  await h.page.waitForTimeout(750);
  await h.tap('▷ 看视频继续捕捉');
  assert.deepEqual(await h.page.evaluate(()=>adProbe.shows),[units.revive]);
  await h.page.evaluate(()=>adProbe.close(true));
  await h.label('捕捉进度');
  await h.page.waitForTimeout(450);
  async function state(step){
    const s=await h.session(),rescue=s.runtime.rescueSlots.map(b=>b?{id:b.id,capacity:b.n}:null);
    const snapshot={step,rescue,normal:s.runtime.slots.map(b=>b?b.id:null),queue:s.runtime.queue.map(col=>col.map(b=>b.id))};
    report.states.push(snapshot);return snapshot;
  }
  const init=await state(0);
  assert.deepEqual(init.rescue,[{id:49,capacity:8},{id:16,capacity:7}]);
  const baseFrame=await h.page.evaluate(()=>rescueProbe.frames.findLast(f=>f.rings.filter(r=>r.gold).length===2 && f.rings.filter(r=>!r.gold).length===5));
  assert(baseFrame);
  const ringBase=baseFrame.rings.filter(r=>r.gold);
  const y=ringBase[0].y;
  let savedBeforeLast;
  await h.shot('two-rescue-balls');
  async function play(){
    const columns=[2,3,0,1],remaining=[[4,5],[null,1],[null,1],[null,null]];
    for(let i=0;i<columns.length;i++){
      const step=i+1,prior=report.states.at(-1);
      await h.page.evaluate(k=>{rescueProbe.step=k;},step);
      await h.pick(columns[i],0,{delay:75});
      const s=await state(step);
      assert.deepEqual(s.rescue.map(b=>b?.capacity??null),remaining[i]);
      assert.equal(s.queue[columns[i]].length,prior.queue[columns[i]].length-1);
      if(step===3)savedBeforeLast=await h.page.evaluate(()=>Object.entries(localStorage));
      const touch=report.touches.at(-1);
      report.states.at(-1).acceptedInput={...touch,consumedId:prior.queue[columns[i]][0]};
      await h.page.waitForTimeout([1500,2800,1300,2300][i]);
      if(step===2)await h.shot('one-rescue-ball');
      if(step===4)await h.shot('all-rescue-balls-finished');
    }
    return {level:1,afterRescueColumnsOneBased:columns.map(c=>c+1),firstCompletedBallId:49,secondCompletedBallId:16};
  }
  if(version==='after')await h.movie('rescue-slots-disappearing',play);else await play();
  const frames=await h.page.evaluate(()=>rescueProbe.frames);
  report.ringTrace=frames.filter(f=>f.step>=1&&f.rings.some(r=>!r.gold&&Math.abs(r.y-y)<2)).map(f=>({
    at:Math.round(f.at*10)/10,step:f.step,
    gold:f.rings.filter(r=>r.gold&&Math.abs(r.y-y)<2),
    normals:f.rings.filter(r=>!r.gold&&Math.abs(r.y-y)<2).map(r=>r.x),
    rescueDigits:f.digits.filter(b=>Math.abs(b.y-y)<18&&ringBase.some(r=>Math.abs(r.x-b.x)<3))
  }));
  for(const [index,step] of [[0,2],[1,4]]){
    const segment=report.ringTrace.filter(f=>f.step===step);
    assert(segment.length>5);
    const ring=f=>f.gold.find(r=>Math.abs(r.x-ringBase[index].x)<3);
    const getDigit=f=>f.rescueDigits.find(p=>Math.abs(p.x-ringBase[index].x)<3);
    const last=segment.at(-1),d=segment.findLast(getDigit);
    const fades=segment.filter(f=>{const r=ring(f);return r&&r.alpha<.999&&r.alpha>0;});
    const summary={index,step,lastBallDrawMs:d?.at??null,firstFadeFrameMs:fades[0]?.at??null,lastFadeFrameMs:fades.at(-1)?.at??null,
       firstAbsentMs:segment.find(f=>!ring(f))?.at??null,goldAtEnd:last.gold.length,normalAtEnd:last.normals.length,framesWithPartialOpacity:fades.length};
    if(version==='before'){
      assert.equal(last.gold.length,2);
      assert.equal(getDigit(last),undefined);
    }else{
      assert(fades.length>=2,'expected independent fade samples in step '+step);
      assert(fades.every(f=>!getDigit(f)),'ball overlapped shrinking ring');
      assert(fades.every((f,j)=>j===0||ring(f).r<=ring(fades[j-1]).r+.08));
      assert.equal(last.gold.length,index===0?1:0);
      assert.equal(last.normals.length,5);
      if(index===0){
        const other=last.gold[0];assert(Math.abs(other.x-ringBase[1].x)<2);
        assert.equal(getDigit(last),undefined);assert(last.rescueDigits.some(b=>b.text==='1'&&Math.abs(b.x-other.x)<3));
      }
    }
    report.summary.push(summary);
  }
  const save=await h.saved();
  const reward=Object.values(save.economy.ads);
  assert.equal(reward.length,1);assert.equal(reward[0].claimed,true);assert.equal(reward[0].scene,'revive');
  if(version==='after'){
    // Replay the last turn and press a legal normal target while the final ring is contracting.
    await h.page.evaluate(rows=>{localStorage.clear();for(const [k,v] of rows)localStorage.setItem(k,v);},savedBeforeLast);
    await h.page.reload();await h.tap('继续上次挑战');await h.page.waitForTimeout(750);
    await h.pick(1);
    const beforeClick=await h.session();
    assert.deepEqual(beforeClick.runtime.rescueSlots,[null,null]);
    const nextTarget=report.states[3].acceptedInput;
    const onset=await h.page.waitForFunction(()=>rescueProbe.frames.at(-1)?.rings.some(r=>r.gold&&r.alpha>0&&r.alpha<.999));
    await onset.dispose();
    const during=await h.page.evaluate(()=>({at:performance.now(),rings:rescueProbe.frames.at(-1).rings.filter(r=>r.gold)}));
    assert(during.rings.some(r=>r.alpha<1&&r.alpha>0));
    await h.page.touchscreen.tap(nextTarget.x,nextTarget.y);
    const afterClick=await h.session();
    assert.equal(afterClick.runtime.queue[0].length,beforeClick.runtime.queue[0].length-1);
    assert.deepEqual(afterClick.runtime.rescueSlots,[null,null]);
    report.tapDuringFinalFade={...during,column:0,row:0,x:nextTarget.x,y:nextTarget.y,
      acceptedBallId:beforeClick.runtime.queue[0][0].id,remainingQueue:afterClick.runtime.queue[0].length};
    await h.page.waitForTimeout(1700);
    for(const c of [0,0,0])await h.pick(c,0,{delay:1250});
    await h.label('重新挑战');
    const ended=(await h.saved()).settlements[afterClick.id];
    assert.equal(ended.status,'lost');assert.equal(ended.revives,1);
    assert.equal(await h.page.evaluate(()=>rescueProbe.frames.at(-1).rings.filter(r=>r.gold).length),0);
    await h.shot('second-failure');
    await h.tap('重新挑战');await h.label('捕捉进度');await h.page.waitForTimeout(750);
    const replay=await h.session();
    assert.notEqual(replay.id,ended.id);assert.equal(replay.revives,0);
    assert.equal(await h.page.evaluate(()=>rescueProbe.frames.at(-1).rings.filter(r=>r.gold).length),0);
    report.afterSecondFailure={outcome:ended.status,revives:ended.revives,restartRescues:replay.revives};
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
}finally{
  await writeFile(join(out,'record.json'),JSON.stringify(report,null,2));
  await h?.close();await browser.close();
}
if(version==='after'){
  const baseline=JSON.parse(await readFile(join(output,'before/record.json')));
  assert(baseline.passed&&report.passed);
  assert.deepEqual(baseline.states,report.states);
  const stages=[
    ['two-rescue-balls','视频救援完成','球 49 及球 16 分别占用两个金色槽位。'],
    ['one-rescue-ball','球 49 已退场','球 16 仍有 1 点容量。请对照其左侧的位置。'],
    ['all-rescue-balls-finished','两个救援球均已退场','普通区仍有两个颜色球，右端的救援金圈已收起。']
  ];
  const pairs=stages.map(([file,title,caption])=>`<section><h2>${title}</h2><p>${caption}</p><div class="pair">${[['before','RC1 · 整改前'],['after','RC2 · 整改后']].map(([dir,label])=>`<figure><figcaption>${label}</figcaption><a href="${dir}/${file}.png"><img src="${dir}/${file}.png" alt="${title}，${label}"></a></figure>`).join('')}</div></section>`).join('');
  const table=report.summary.map(s=>`<tr><td>${s.index+1}</td><td>${s.index===0?49:16}</td><td>${s.framesWithPartialOpacity}</td><td>${(s.firstAbsentMs-s.lastBallDrawMs).toFixed(1)} ms</td><td>${s.goldAtEnd}</td></tr>`).join('');
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BUG-002 · 救援槽位实录</title><style>body{max-width:830px;margin:24px auto;padding:0 14px;color:#244137;background:#fffdf5;font:16px/1.6 system-ui,sans-serif}a{color:#16614b}.pair{display:flex;gap:12px}figure{margin:0;flex:1;min-width:0}img{width:100%;height:auto}video{width:min(390px,100%);height:auto}th,td{text-align:left;vertical-align:top;padding:5px;border-bottom:1px solid #ccc}table{border-collapse:collapse}</style><h1>救援槽位整改前后对照</h1><p>第1关小鸡，在两个版本中按相同顺序选择列首颜色球。救援前连续选第1列五次，救援后依次选第3、4、1、2列。两个版本各步的球 ID、容量、普通槽和四列队列数据相同。</p><p>来源为 Windows Chrome，390×844 逻辑像素，运行实际微信小游戏构建。离线宿主提供一次视频完成回调。截图可点击查看原图。</p>${pairs}<h2>两球独立退场录屏</h2><video controls preload="metadata" src="after/rescue-slots-disappearing.mp4"></video><p><a href="after/rescue-slots-disappearing.mp4">打开 MP4</a></p><h2>实际画布采样</h2><table><tr><th>救援槽位</th><th>球 ID</th><th>缩放淡出帧数</th><th>球最后绘制至金圈消失</th><th>该步结束后金圈数</th></tr>${table}</table><p>耗时为相邻绘制帧之间的观测值，包含动画边界的采样误差。最后一个金圈收起时实际点击第1列，球 ${report.tapDuringFinalFade.acceptedBallId} 进入普通选取流程。原始绘制、点击与业务状态记录见 <a href="before/record.json">RC1</a> 和 <a href="after/record.json">RC2</a>。</p></html>`;
  await writeFile(join(output,'index.html'),html);
}
