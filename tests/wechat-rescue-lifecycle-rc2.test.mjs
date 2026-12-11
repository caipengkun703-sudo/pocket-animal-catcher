import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {runtimeFor, runtimeOutcome} from '../packages/runtime-rescue/index.mjs';

const {CaptureTimeline,MOTION}=await importTypeScript('wechat-minigame/src/capture-timeline.ts');
const {PresentationClock}=await importTypeScript('wechat-minigame/src/presentation-clock.ts');
const {GameView}=await importTypeScript('wechat-minigame/src/view.ts');
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const level=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/loss.json',import.meta.url),'utf8'));
const card={levelId:'rc2-rescue-test',animalId:'animal-domestic-001',version:1,
  level:{...level,id:'rc2-rescue-test',order:1},name:'小鸡',category:'家养',categoryId:'domestic',
  displayNumber:1,unlocked:true,completed:false,collected:false};
const viewport={width:390,height:844,top:88,bottom:34,left:0,right:0,pixelRatio:2};
const ringDuration=180;
const release=MOTION.fly+MOTION.pulse+MOTION.depart;
const first={id:21,c:1,n:1},second={id:32,c:2,n:1};
const stock=()=>new Map();
function board(rescueSlots,extra={}) {
  return {grid:[-1,-1,-1,2],queue:[[],[],[],[]],slots:Array(5).fill(null),rescueSlots,...extra};
}
function hit(ball,slot,pixel,zone='rescue'){
  return {ballId:ball.id,color:ball.c,remaining:0,pixel,slot,zone};
}
function considerFinish(timeline,at=0,other=second){
  const before=board([first,other]),after=board([null,other]);
  assert(timeline.pick(before,after,[hit(first,0,0)],at));
  return after;
}
function complete(result){assert.equal(result.ok,true,result.message);}
async function rescue(store=stock()){
  const game=new OperationsSession([card],store,{config:DEFAULT_CONFIG});
  complete(game.start(card.levelId));
  for(let i=0;i<5;i++)complete(game.pick(0));
  assert.equal(game.rescuePending,true);
  const adapter={kind:'simulated',async play({onState}){await onState('playing');return 'completed';}};
  const award=await createAdService(game.adStore,adapter).show('revive',game.challenge);
  assert.equal(award.status,'rewarded');
  assert.deepEqual(game.runtime.rescueSlots.map(b=>b?.id),[1,2]);
  return game;
}
test('RC2 · 未启用、已用完和单球旧档按真实索引呈现',()=>{
  for(const [occupancy,expected] of [
    [[null,null],[0,0]],[[null,second],[0,1]],[[first,null],[1,0]],[[first,second],[1,1]]
  ]){
    const timeline=new CaptureTimeline();
    const frame=timeline.frame(board(occupancy),123);
    assert.deepEqual(frame.rescueRings,expected);
    assert.equal(frame.rescueRingAnimating,false);
  }
});
test('RC2 · 先完成、再退场、再独立缩小180ms，另一个救援球保持原索引',()=>{
  const timeline=new CaptureTimeline(),after=considerFinish(timeline);
  for(const at of [0,35,MOTION.fly,MOTION.fly+MOTION.pulse,release-1]){
    const f=timeline.frame(after,at);
    assert.deepEqual(f.rescueRings,[1,1]);
    assert.equal(f.rescueSlots[0].id,first.id);
    assert.equal(f.rescueSlots[1].id,second.id);
    if(at>=MOTION.fly) assert.equal(f.rescueSlots[0].remaining,0);
  }
  let last=1;
  for(const elapsed of [1,45,90,135,179]){
    const f=timeline.frame(after,release+elapsed);
    assert.equal(f.rescueSlots[0],null);
    assert.equal(f.rescueRingAnimating,true);
    assert(f.rescueRings[0]>0 && f.rescueRings[0]<last);
    assert.equal(f.rescueRings[1],1);
    last=f.rescueRings[0];
  }
  const settled=timeline.frame(after,release+ringDuration);
  assert.deepEqual(settled.rescueRings,[0,1]);
  assert.equal(settled.rescueRingAnimating,false);
});
test('RC2 · 两个错时退场的环可以同时缩小，按自身完成时间消失',()=>{
  const timeline=new CaptureTimeline(),middle=considerFinish(timeline),end=board([null,null]);
  const stagger=85;
  assert(timeline.pick(middle,end,[hit(second,1,1)],stagger));
  const overlap=timeline.frame(end,release+stagger+40).rescueRings;
  assert(overlap[0]>0 && overlap[0]<overlap[1] && overlap[1]<1);
  const one=timeline.frame(end,release+ringDuration).rescueRings;
  assert.equal(one[0],0);assert(one[1]>0 && one[1]<1);
  assert.deepEqual(timeline.frame(end,release+stagger+ringDuration).rescueRings,[0,0]);
});
test('RC2 · 同时完成时共享吸附调度，两个环在同一180ms窗口消失',()=>{
  const timeline=new CaptureTimeline(),before=board([first,second]),end=board([null,null]);
  assert(timeline.pick(before,end,[hit(first,0,0),hit(second,1,1)],0));
  const flights=timeline.frame(end,75).flights;
  assert.deepEqual(flights.map(f=>[f.ballId,f.slot,f.pixel]),[[first.id,0,0],[second.id,1,1]]);
  for(const elapsed of [20,90,160]){
    const ring=timeline.frame(end,release+elapsed).rescueRings;
    assert(ring[0]>0 && ring[0]<1);assert.equal(ring[0],ring[1]);
  }
  assert.deepEqual(timeline.frame(end,release+ringDuration).rescueRings,[0,0]);
});
test('RC2 · 独立装饰动画不延长结算等待且不新增完成声或震动触发依据',()=>{
  const cues=[],timeline=new CaptureTimeline((kind,last)=>cues.push({kind,last})),end=considerFinish(timeline,0,null);
  for(let t=0;t<release;t+=10)timeline.frame(end,t);
  assert.equal(cues.filter(c=>c.kind==='full').length,1);
  const prior=structuredClone(cues);
  for(let t=release;t<=release+ringDuration+200;t+=10){
    timeline.frame(end,t);
    assert.equal(timeline.active(t),false);
  }
  assert.deepEqual(cues,prior);
});
test('RC2 · 救援环消失时普通球可选、可吸附，像素不会重新分配至救援球',()=>{
  const timeline=new CaptureTimeline(),middle=considerFinish(timeline);
  const normal={id:45,n:2,c:1};
  const queued={...middle,queue:[[normal],[],[],[]]}, after={...middle,slots:[{...normal,n:1},null,null,null,null]};
  assert(timeline.pick(queued,after,[{...hit(normal,0,2,'normal'),remaining:1}],release+10));
  assert.equal(timeline.freeNormalSlots(after,release+15),4);
  assert(timeline.frame(after,release+65).rescueRings[0]<1);
  const f=timeline.frame(after,release+10+MOTION.land+MOTION.shell+30);
  assert.equal(f.rescueRings[0],0);
  assert.deepEqual(f.flights.map(z=>[z.pixel,z.zone,z.ballId]),[[2,'normal',normal.id]]);
  assert.equal(f.rescueSlots[1].id,second.id);
});
test('RC2 · 暂停、广告与后台双重挂起后按实际前台时间续播',()=>{
  let wall=0;
  const clock=new PresentationClock(()=>wall),timeline=new CaptureTimeline(),end=considerFinish(timeline,0,null);
  wall=release+45;
  const start=timeline.frame(end,clock.now()).rescueRings[0];
  assert(start>0 && start<1);
  clock.pause('background');clock.pause('advert');wall+=4000;
  assert.equal(timeline.frame(end,clock.now()).rescueRings[0],start);
  clock.resume('background');wall+=4000;
  assert.equal(timeline.frame(end,clock.now()).rescueRings[0],start);
  clock.resume('advert');
  assert.equal(timeline.frame(end,clock.now()).rescueRings[0],start);
  wall+=135;
  assert.deepEqual(timeline.frame(end,clock.now()).rescueRings,[0,0]);
});
test('RC2 · 重试、换关或返回后清理上局的淡出状态，恢复时按存档球重画',()=>{
  const timeline=new CaptureTimeline(),after=considerFinish(timeline);
  assert(timeline.frame(after,release+43).rescueRingAnimating);
  timeline.reset();
  assert.deepEqual(timeline.frame(board([null,null]),release+44).rescueRings,[0,0]);
  timeline.reset();
  const restored=timeline.frame(board([first,second]),release+45);
  assert.deepEqual(restored.rescueRings,[1,1]);
  assert.equal(restored.rescueRingAnimating,false);
});
test('RC2 · 真实挑战救援后空救援槽不能成为选球容量，关卡结果只使用普通槽',async()=>{
  const game=await rescue();
  for(const c of [0,1,1])complete(game.pick(c));
  assert.deepEqual(game.runtime.rescueSlots,[null,null]);
  assert.equal(game.challenge.revives,1);
  const unchanged=structuredClone(game.runtime);
  const last=game.pick(1);complete(last);
  assert(last.events.every(e=>e.zone==='normal'));
  assert.deepEqual(game.runtime.rescueSlots,[null,null]);
  assert.equal(runtimeOutcome(runtimeFor(card.level),game.runtime),'win');
  assert.deepEqual(unchanged.rescueSlots,[null,null]);
});
test('RC2 · 捕捉网清空真实救援球，撤回及重启后可独立恢复右侧救援球',async()=>{
  const store=stock(),game=await rescue(store),timeline=new CaptureTimeline();
  complete(game.pick(0));
  assert.deepEqual(game.runtime.rescueSlots.map(b=>b?.id??null),[null,2]);
  const pre=structuredClone(game.runtime),net=game.tool('net');complete(net);
  assert(net.net.pixels.length>0);
  assert(net.events.some(e=>e.zone==='rescue'&&e.ballId===2&&e.remaining===0));
  timeline.enqueue(net.events,100);
  assert.deepEqual(timeline.frame(game.runtime,101).rescueRings,[0,1]);
  assert.deepEqual(timeline.frame(game.runtime,100+release+ringDuration+400).rescueRings,[0,0]);
  complete(game.tool('undo'));assert.deepEqual(game.runtime,pre);
  timeline.reset();assert.deepEqual(timeline.frame(game.runtime,1800).rescueRings,[0,1]);
  const reopened=new OperationsSession([card],store,{config:DEFAULT_CONFIG});complete(reopened.resume());
  assert.deepEqual(new CaptureTimeline().frame(reopened.runtime,0).rescueRings,[0,1]);
});

// Read only the outer circle of each physical slot from the real Canvas drawing calls.
function recordingCanvas(){
  const paints=[],stack=[];
  let path=null;
  const c={canvas:{width:780,height:1688},globalAlpha:1,fillStyle:'',
    originX:0,originY:0,sx:1,sy:1,measureText:t=>({width:t.length*10}),
    save(){stack.push([this.originX,this.originY,this.sx,this.sy,this.globalAlpha,this.fillStyle]);},
    restore(){[this.originX,this.originY,this.sx,this.sy,this.globalAlpha,this.fillStyle]=stack.pop();},
    translate(x,y){this.originX+=x*this.sx;this.originY+=y*this.sy;},
    scale(x,y){this.sx*=x;this.sy*=y;},
    beginPath(){path=null;},
    arc(x,y,r){path={x:this.originX+x*this.sx,y:this.originY+y*this.sy,r:r*this.sx};},
    fill(){if(path&&['#e9b339','#fffdf1','#fff3cf'].includes(this.fillStyle))paints.push({...path,color:this.fillStyle,alpha:this.globalAlpha});}
  };
  const ctx=new Proxy(c,{get(o,k){
    if(k in o)return o[k];
    if(k==='createLinearGradient'||k==='createRadialGradient')return undefined;
    return ()=>{};
  }});
  return {ctx,paints};
}
function mount(screenSize=viewport){
  const {ctx,paints}=recordingCanvas(),view=new GameView(ctx,()=>null);
  const model={screen:'play',cards:[card],selectedId:card.levelId,economy:{rescue:{used:1}},
    inventory:{undo:1,net:1,extra:1,grab:1},grabMode:false,sound:true,music:true};
  function draw(state,now,screen='play'){
    paints.length=0;
    const redraw=view.draw({...model,runtime:state,screen},screenSize,now);
    return {redraw,rings:paints.filter(p=>p.color==='#e9b339'),
      normal:paints.filter(p=>p.color==='#fffdf1'),links:paints.filter(p=>p.color==='#fff3cf'),
      picks:view.regions.filter(r=>r.action.type==='pick').map(r=>({...r})),
      board:view.geometry.layout.board,queue:view.geometry.layout.queue};
  }
  return {view,draw};
}
function withSlots(count,balls){
  const queue=[[{id:90,c:0,n:1,bond:91}],[{id:91,c:2,n:1,bond:90}],[],[]];
  return board(balls,{grid:card.level.board.cells.slice(),slots:Array(count).fill(null),queue});
}
test('RC2 · 两张网间最后5ms仍绘制第一只退场救援球，第二张网不会提前清除它的环',()=>{
  const {view}=mount();
  const original=withSlots(5,[first,second]),afterFirst=withSlots(5,[null,second]);
  const afterSecond=withSlots(5,[null,null]);
  const netPixels=Array.from({length:15},(_,i)=>i);
  const firstStart=425,netResolved=1700,ballDepart=1920;
  // Committed snapshots model a direct net debit, which has no pixel-flight event for this ball.
  view.animateNet(netPixels,first.c,firstStart,original,afterFirst,[]);
  view.animate([],firstStart);
  assert.equal(view.motion.frame(afterFirst,netResolved-1).rescueSlots[0].remaining,1);
  assert.equal(view.motion.frame(afterFirst,netResolved).rescueSlots[0].remaining,0);
  assert.equal(view.netBusy(ballDepart-6),true);
  const secondStart=ballDepart-5;
  assert.equal(view.netBusy(secondStart),false);
  assert.equal(view.effectsActive(secondStart),false);
  const prior=view.motion.frame(afterFirst,secondStart);
  assert.equal(prior.rescueSlots[0].id,first.id);
  assert(prior.rescueSlots[0].alpha>0&&prior.rescueSlots[0].alpha<1);
  // Same public calls/order as the player. The second net also schedules a real rescue flight.
  const nextEvents=[hit(second,1,0)];
  view.animateNet(netPixels,0,secondStart,afterFirst,afterSecond,nextEvents);
  view.animate(nextEvents,secondStart);
  const continued=view.motion.frame(afterSecond,ballDepart-3);
  assert.equal(continued.rescueSlots[0].id,first.id);
  assert(continued.rescueSlots[0].alpha>0&&continued.rescueSlots[0].alpha<prior.rescueSlots[0].alpha);
  assert.deepEqual(continued.rescueRings,[1,1]);
  const startFade=view.motion.frame(afterSecond,ballDepart);
  assert.equal(startFade.rescueSlots[0],null);
  assert.deepEqual(startFade.rescueRings,[1,1]);
  assert.deepEqual(view.motion.frame(afterSecond,ballDepart+90).rescueRings,[.5,1]);
  assert.deepEqual(view.motion.frame(afterSecond,ballDepart+180).rescueRings,[0,1]);
  const secondResolved=secondStart+1275;
  assert.equal(view.motion.frame(afterSecond,secondResolved+30).flights[0].ballId,second.id);
  assert.deepEqual(view.motion.frame(afterSecond,secondResolved+release+180).rescueRings,[0,0]);
});
test('RC2 · 真实绘制仅在对应索引画金色环，左环淡出不会让右环或点击区移位',()=>{
  const {view,draw}=mount(),a=withSlots(5,[first,second]),b=withSlots(5,[null,second]);
  const before=draw(a,0);assert.equal(before.rings.length,2);assert.equal(before.links.length,2);
  view.animatePick(a,b,[hit(first,0,0)],0);
  const mid=draw(b,release+90);
  assert(mid.redraw);
  assert.equal(mid.rings.length,2);
  const [left,right]=mid.rings;
  assert(left.r>0&&left.r<before.rings[0].r && left.alpha>0 && left.alpha<1);
  assert.deepEqual(right,before.rings[1]);
  const done=draw(b,release+ringDuration+1);
  assert.deepEqual(done.rings,[right]);
  assert.deepEqual(done.picks,before.picks);assert.deepEqual(done.links,before.links);
  for(const hitbox of done.picks)assert.deepEqual(view.hit(hitbox.x+hitbox.w/2,hitbox.y+hitbox.h/2),hitbox.action);
  assert.equal(view.hit(right.x,right.y),null);
});
for(const count of [5,6]){
  test('RC2 · 两环收起恢复'+count+'槽，五种屏宽的棋盘、队列、绑定线和点击热区稳定',()=>{
    for(const [width,height] of [[360,640],[375,667],[390,844],[393,852],[430,932]]){
      const {view,draw}=mount({...viewport,width,height});
      const a=withSlots(count,[first,second]),b=withSlots(count,[null,null]);
      const before=draw(a,0);assert.equal(before.normal.length,count);
      view.animatePick(a,b,[hit(first,0,0),hit(second,1,1)],0);
      let previous=before.normal.map(p=>p.x);let maxDelta=0;
      for(let t=0;t<=release+ringDuration*2+48;t+=12){
        const current=draw(b,t);
        assert.equal(current.normal.length,count);
        assert.deepEqual(current.board,before.board);assert.deepEqual(current.queue,before.queue);
        assert.deepEqual(current.picks,before.picks);assert.deepEqual(current.links,before.links);
        if(t>=release+ringDuration)assert.equal(current.rings.length,0);
        const xs=current.normal.map(p=>p.x);
        for(let i=0;i<xs.length;i++)maxDelta=Math.max(maxDelta,Math.abs(xs[i]-previous[i]));
        previous=xs;
      }
      const end=draw(b,release+ringDuration*2+200),ordinary=mount({...viewport,width,height}).draw(withSlots(count,[null,null]),0);
      assert.deepEqual(end.normal,ordinary.normal);
      const displacement=end.normal.at(-1).x-before.normal.at(-1).x;
      assert(displacement>20);
      assert(maxDelta<.2*displacement,'slot row jumped by '+maxDelta+'px');
      assert.equal(end.rings.length,0);
      assert.equal(draw(b,release+ringDuration*2+400,'lose').rings.length,0);
    }
  });
}
test('RC2 · 冷读已使用救援的存档不会重新画空环，重开时清理动画',()=>{
  const {view,draw}=mount(),newGame=withSlots(5,[null,null]),after=withSlots(5,[null,second]);
  assert.equal(draw(newGame,0).rings.length,0);
  const both=withSlots(5,[first,second]);draw(both,10);
  view.animatePick(both,after,[hit(first,0,0)],10);
  assert.equal(draw(after,release+100).rings.length,2);
  view.resetEffects();
  assert.equal(draw(newGame,release+101).rings.length,0);
  assert.equal(draw(after,release+102).rings.length,1);
});
