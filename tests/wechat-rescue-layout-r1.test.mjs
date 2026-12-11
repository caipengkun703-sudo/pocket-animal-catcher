import test from 'node:test';
import assert from 'node:assert/strict';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';
import {card, viewport, mount, withSlots} from './helpers/rescue-canvas.mjs';

const {MOTION,RESCUE_RING_FADE_MS}=await importTypeScript('wechat-minigame/src/capture-timeline.ts');
const ringGone=MOTION.fly+MOTION.pulse+MOTION.depart+RESCUE_RING_FADE_MS;
const maxReflowMs=180;
const balls=[{id:21,c:1,n:1},{id:32,c:2,n:1}];
const sizes=[[360,640],[375,667],[390,844],[393,852],[430,932]];
function hit(ball,slot,pixel,remaining=0,zone='rescue'){
  return {ballId:ball.id,color:ball.c,remaining,pixel,slot,zone};
}
function near(actual,expected,message,tolerance=1e-5){
  assert(Math.abs(actual-expected)<tolerance,`${message}: ${actual} vs ${expected}`);
}
function allRings(frame){return [...frame.normal,...frame.rings];}
function checkSettled(frame,normal,rescue,device){
  assert.equal(frame.normal.length,normal,'empty normal slots belong to the row');
  assert.equal(frame.rings.length,rescue,'only active physical rescue slots are drawn');
  const row=allRings(frame),first=row[0],last=row.at(-1);
  const gap=row[1].x-first.x;
  near((first.x+last.x)/2,(device.width+device.left-device.right)/2,'center of safe area');
  assert(first.x-first.r>=device.left && last.x+last.r<=device.width-device.right);
  for(let i=0;i<row.length;i++){
    near(row[i].x,first.x+gap*i,'equal spacing');
    near(row[i].r,first.r,'equal radius');
    near(row[i].y,first.y,'same row');
    near(row[i].alpha,1,'fully opaque');
  }
  assert(gap>=first.r*2,'non-overlapping settled rings');
}
function checkTouch(view,current,initial){
  assert.deepEqual(current.picks,initial.picks);
  assert.deepEqual(current.links,initial.links);
  for(const box of current.picks){
    assert.deepEqual(view.hit(box.x+box.w/2,box.y+box.h/2),box.action);
  }
}
function assertNoOverlap(frame){
  const row=allRings(frame);
  for(let i=1;i<row.length;i++){
    assert(row[i].x-row[i-1].x+1e-6>=row[i].r+row[i-1].r,'overlapping ring at '+i);
  }
}

for(const count of [5,6]){
  for(const removed of [0,1]){
    const survivor=1-removed;
    test(`RC2-R1 · ${count}普通槽，救援索引${removed}先到期，在五种安全区按可见槽重排`,()=>{
      for(const [width,height] of sizes){
        const device={...viewport,width,height,left:6,right:14};
        const {view,draw}=mount(device);
        const both=withSlots(count,balls);
        const left=[...balls];left[removed]=null;
        const middle=withSlots(count,left);
        const empty=withSlots(count,[null,null]);
        const initial=draw(both,0);
        checkSettled(initial,count,2,device);
        view.animatePick(both,middle,[hit(balls[removed],removed,removed+3)],0);
        const fading=draw(middle,ringGone-1);
        assert.equal(fading.rings.length,2);
        assert(fading.rings[removed].r<fading.rings[survivor].r*.02);
        near(fading.rings[survivor].x,initial.rings[survivor].x,'movement waits until disappearing ring is gone');
        let previous=draw(middle,ringGone),maxStep=0;
        near(previous.rings[0].x,fading.rings[survivor].x,'no jump at expiry');
        for(let t=ringGone+8;t<=ringGone+maxReflowMs;t+=8){
          const next=draw(middle,t);
          assertNoOverlap(next);checkTouch(view,next,initial);
          assert.equal(view.effectsActive(t),false,'decorative reflow does not delay legal picks or outcome');
          assert.equal(next.rings.length,1);
          const a=allRings(previous),b=allRings(next);
          for(let i=0;i<b.length;i++)maxStep=Math.max(maxStep,Math.abs(a[i].x-b[i].x));
          previous=next;
        }
        const settled=draw(middle,ringGone+maxReflowMs+1);
        checkSettled(settled,count,1,device);
        const normalTravel=settled.normal.at(-1).x-initial.normal.at(-1).x;
        assert(normalTravel>10 && maxStep<normalTravel*.19,'row must move smoothly');
        checkTouch(view,settled,initial);
        assert.equal(view.effectsActive(ringGone+maxReflowMs+1),false);
        assert(view.hasRoom(middle,0,0,ringGone+maxReflowMs+1));
        const finalPick=ringGone+maxReflowMs+20;
        view.animatePick(middle,empty,[hit(balls[survivor],survivor,survivor+3)],finalPick);
        const ordinary=draw(empty,finalPick+ringGone+maxReflowMs+1);
        checkSettled(ordinary,count,0,device);
        assert.deepEqual(ordinary.normal,mount(device).draw(empty,0).normal);
        checkTouch(view,ordinary,initial);
      }
    });
  }
  test(`RC2-R1 · ${count}普通槽，两个救援球同时完成或相隔64ms，收起过程中不重叠`,()=>{
    for(const delta of [0,64]){
      const {view,draw}=mount();
      const both=withSlots(count,balls),middle=withSlots(count,[null,balls[1]]),empty=withSlots(count,[null,null]);
      const initial=draw(both,0);
      if(delta){
        view.animatePick(both,middle,[hit(balls[0],0,3)],0);
        draw(middle,delta);
        view.animatePick(middle,empty,[hit(balls[1],1,6)],delta);
      }else{
        view.animatePick(both,empty,[hit(balls[0],0,3),hit(balls[1],1,6)],0);
      }
      let previous=initial;
      const counts=new Set();
      for(let t=0;t<=ringGone+delta+maxReflowMs+20;t+=4){
        const frame=draw(empty,t);
        assertNoOverlap(frame);checkTouch(view,frame,initial);
        assert.equal(frame.rings.length,Number(t<ringGone)+Number(t<ringGone+delta));
        counts.add(frame.rings.length);
        for(let i=0;i<count;i++)assert(Math.abs(frame.normal[i].x-previous.normal[i].x)<5,'discontinuous normal slot');
        previous=frame;
      }
      assert.equal(counts.has(1),delta>0);
      checkSettled(previous,count,0,viewport);
    }
  });
}

test('RC2-R1 · 实际像素在180ms内分别飞向移动中的普通槽与存活的右侧救援槽',()=>{
  const {view,draw}=mount();
  const normal={id:45,c:0,n:3},survivor={...balls[1],n:3};
  const both=withSlots(5,[balls[0],survivor]);both.slots[4]=normal;
  const middle=structuredClone(both);middle.rescueSlots[0]=null;middle.grid[3]=-1;
  const next=structuredClone(middle);next.slots[4].n=2;next.rescueSlots[1].n=2;
  next.grid[0]=-1;next.grid[6]=-1;
  const saved=structuredClone(next);
  const initial=draw(both,0);
  view.animatePick(both,middle,[hit(balls[0],0,3)],0);
  draw(middle,ringGone);
  view.animatePick(middle,next,[hit(normal,4,0,2,'normal'),hit(survivor,1,6,2)],ringGone);
  for(const elapsed of [24,80,128,179]){
    const frame=draw(next,ringGone+elapsed);
    assert.equal(frame.rings.length,1);
    assert.equal(frame.pixels.length,2);
    assert.equal(view.freeSlots(next,ringGone+elapsed),4);
    for(const [ball,target,pixel,old] of [
      [normal,frame.normal[4],0,initial.normal[4]],
      [survivor,frame.rings[0],6,initial.rings[1]]
    ]){
      const shell=frame.shells.find(p=>Math.abs(p.x-target.x)<1e-6 && Math.abs(p.y-target.y)<1e-6);
      assert(shell,'shell follows its own physical ring');
      const flight=frame.pixels.find(p=>p.color===card.level.palette[ball.c]);
      assert(flight,'incoming pixel retains owner color');
      const b=frame.board;
      const sx=frame.origin.x+b.x+(pixel%3+.5)*b.w/3;
      const sy=frame.origin.y+b.y+(Math.floor(pixel/3)+.5)*b.h/3;
      const progress=elapsed/MOTION.fly;
      near(flight.x,sx+(target.x-sx)*progress,'pixel targets current X');
      near(flight.y,sy+(target.y-sy)*progress,'pixel targets current Y');
      if(elapsed===80)assert(Math.abs(target.x-old.x)>1,'layout should continue moving during a flight');
    }
    checkTouch(view,frame,initial);
  }
  assert.equal(draw(next,ringGone+180).pixels.length,0);
  assert.deepEqual(next,saved,'layout preserves the committed turn');
});

test('RC2-R1 · 救援球在重排期间退场，壳和金环保持同一横坐标',()=>{
  const {view,draw}=mount();
  const both=withSlots(5,balls),middle=withSlots(5,[null,balls[1]]),empty=withSlots(5,[null,null]);
  const initial=draw(both,0);
  view.animatePick(both,middle,[hit(balls[0],0,3)],0);
  const sample=ringGone+75,secondStart=sample-MOTION.fly-MOTION.pulse-MOTION.depart/2;
  draw(middle,secondStart);
  view.animatePick(middle,empty,[hit(balls[1],1,6)],secondStart);
  draw(empty,ringGone);
  const mid=draw(empty,sample);
  assert.equal(mid.rings.length,1);
  const [survivor]=mid.rings;
  assert(Math.abs(survivor.x-initial.rings[1].x)>1);
  assert(mid.shells.some(s=>Math.abs(s.x-survivor.x)<1e-6 && s.y<survivor.y && s.y>=survivor.y-4 && s.alpha>0 && s.alpha<1));
});

test('RC2-R1 · 重新挑战、撤回或恢复带单个救援球的快照，立即显示该身份的紧凑行',()=>{
  for(const survivor of [0,1]){
    const {view,draw}=mount();
    const both=withSlots(5,balls),single=structuredClone(both);
    single.rescueSlots[1-survivor]=null;
    draw(both,0);
    view.animatePick(both,single,[hit(balls[1-survivor],1-survivor,3)],0);
    draw(single,ringGone+40);
    view.resetEffects();
    const restored=draw(single,ringGone+41);
    checkSettled(restored,5,1,viewport);
    assert.deepEqual(restored.rings,mount().draw(single,0).rings);
    view.resetEffects();
    checkSettled(draw(withSlots(5,[null,null]),ringGone+42),5,0,viewport);
  }
});

test('RC2-R1 · 金环收尾时选入新球，飞入动画追随正在移动的普通槽',()=>{
  const {view,draw}=mount();
  const both=withSlots(5,balls),queued={id:115,c:3,n:9};
  both.queue[2]=[queued];
  // Four occupied normal slots make the incoming ball choose the last one.
  for(let i=0;i<4;i++)both.slots[i]={id:140+i,c:0,n:2};
  const middle=structuredClone(both);
  middle.rescueSlots[0]=null;middle.grid[3]=-1;
  const next=structuredClone(middle);
  next.queue[2]=[];next.slots[4]=queued;
  draw(both,0);
  view.animatePick(both,middle,[hit(balls[0],0,3)],0);
  const tappedAt=ringGone-30;
  const before=draw(middle,tappedAt);
  assert(view.hasRoom(middle,2,0,tappedAt));
  const box=before.picks.find(b=>b.action.column===2);
  const source={x:box.x+box.w/2,y:box.y+box.h/2};
  assert.deepEqual(view.hit(source.x,source.y),{type:'pick',column:2,row:0});
  view.animatePick(middle,next,[],tappedAt);
  for(const elapsed of [58,85,119]){
    assert(elapsed<MOTION.land);
    const frame=draw(next,tappedAt+elapsed),target=frame.normal[4];
    assert(Math.abs(target.x-before.normal[4].x)>1);
    const moving=frame.shells.filter(shell=>shell.y>target.y+.001 && shell.y<source.y-.001);
    assert.equal(moving.length,1,'one new ball in flight');
    const progress=(moving[0].y-source.y)/(target.y-source.y);
    near(moving[0].x,source.x+(target.x-source.x)*progress,'incoming ball follows its own normal slot');
    assert.equal(view.freeSlots(next,tappedAt+elapsed),0);
  }
  const landed=draw(next,tappedAt+MOTION.land);
  assert(landed.shells.some(shell=>Math.abs(shell.x-landed.normal[4].x)<1e-6 && Math.abs(shell.y-landed.normal[4].y)<1e-6));
});
