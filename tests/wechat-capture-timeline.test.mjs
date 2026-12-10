import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:['wechat-minigame/src/capture-timeline.ts'],bundle:true,format:'esm',write:false});
const {CaptureTimeline,MOTION,pixelPosition}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const ball=(id,c,n)=>({id,c,n});
const board=(grid,queue=[[],[],[],[]],slots=Array(5).fill(null),rescueSlots=[null,null])=>({grid,queue,slots,rescueSlots});
const events=(id,color,slot,count,offset=0,zone='normal')=>Array.from({length:count},(_,i)=>({ballId:id,slot,color,pixel:offset+i,remaining:count-1-i,zone}));
test('每个已确认像素从真实位置起飞，两颗一批；数字只在抵达时扣减，退场后才空槽',()=>{
  const sound=[],v=new CaptureTimeline(cue=>sound.push(cue)),b=ball(10,3,7);
  const before=board(Array(7).fill(3),[[b],[],[],[]]),after=board(Array(7).fill(-1));
  const old=JSON.stringify(after);v.pick(before,after,events(10,3,0,7),0);
  const reached=new Set();
  for(let i=0;i<=1650;i+=10){
    const frame=v.frame(after,i);for(const f of frame.flights)reached.add(f.pixel);
    assert.ok(frame.flights.length<=2);
    assert.equal(frame.remaining,frame.grid.filter(c=>c>=0).length+frame.flights.length);
    if(i===100){assert.equal(frame.arrivals.length,1);assert.equal(frame.remaining,7);assert.deepEqual(frame.grid,before.grid);}
    if(i===150){assert.equal(frame.flights.length,0);assert.equal(frame.slots[0].remaining,7);assert.ok(frame.slots[0].open>0&&frame.slots[0].open<1);}
    if(i===280){assert.deepEqual(frame.flights.map(f=>f.pixel),[0,1]);assert.equal(frame.slots[0].open,1);}
    if(i===370){assert.equal(frame.slots[0].remaining,5);assert.equal(frame.remaining,5);}
    if(i===1040){assert.equal(frame.slots[0].remaining,0);assert.ok(frame.slots[0].alpha<1);assert.equal(frame.remaining,0);}
    if(i===1130){assert.equal(frame.slots[0],null);assert.equal(frame.active,false);}
  }
  assert.equal(reached.size,7);assert.deepEqual(new Set(sound),new Set(['land','open','capture','hit','close','full']));
  assert.equal(JSON.stringify(after),old);
});
test('连续两次逻辑第0槽即时清空的取球，在两个独立槽中同时飞行',()=>{
  const v=new CaptureTimeline(),a=ball(4,1,4),b=ball(9,4,4);
  const start=board([1,1,1,1,4,4,4,4],[[a],[b],[],[]]),middle=board([-1,-1,-1,-1,4,4,4,4],[[],[b],[],[]]),end=board(Array(8).fill(-1));
  v.pick(start,middle,events(4,1,0,4),0);v.pick(middle,end,events(9,4,0,4,4),45);
  const frame=v.frame(end,330);
  assert.equal(frame.slots[0].id,4);assert.equal(frame.slots[1].id,9);
  assert.deepEqual([...new Set(frame.flights.map(f=>f.slot))],[0,1]);
  assert.equal(new Set(frame.flights.map(f=>f.pixel)).size,4);
  v.reset();assert.equal(v.frame(end,300).active,false);assert.deepEqual(v.frame(end,300).grid,end.grid);
});
test('普通五槽与救援两槽并行共用12粒子上限，同色不合并，七条轨迹全部完成',()=>{
  const v=new CaptureTimeline(),state=board(Array(49).fill(-1)),input=[];
  for(let n=0;n<7;n++)input.push(...events(9+n,2,n%5,7,n*7,n<5?'normal':'rescue'));
  v.enqueue(input,100);let peak=0;const seen=new Set();
  for(let i=100;i<2000;i+=10){
    const frame=v.frame(state,i);peak=Math.max(peak,frame.flights.length);
    assert.ok(frame.flights.length<=MOTION.pool);
    assert.equal(new Set(frame.flights.map(p=>p.pixel)).size,frame.flights.length);
    if(frame.flights.length)for(const f of frame.flights)seen.add(f.pixel);
    if(i===340)assert.ok(frame.flights.some(p=>p.zone==='normal')&&frame.flights.some(p=>p.zone==='rescue'));
  }
  assert.equal(peak,12);assert.equal(seen.size,49);assert.equal(v.active(2000),false);
});
test('满槽触摸直接丢弃，双球只能在两个可见槽释放后重选',()=>{
  const v=new CaptureTimeline(),short=Array.from({length:5},(_,i)=>ball(i+1,0,2));
  const first=board(Array(12).fill(0)),later=board(Array(12).fill(-1));
  let offset=0;
  for(const b of short){
    const initial={...first,queue:[[b],[],[],[]]};
    v.pick(initial,later,events(b.id,b.c,0,b.n,offset),0);offset+=b.n;
  }
  const pair=[ball(31,1,1),ball(32,2,1)];
  const pickPair=at=>v.pick({...first,queue:[[pair[0]],[pair[1]],[],[]]},later,[...events(31,1,0,1,10),...events(32,2,1,1,11)],at);
  for(const at of [20,30,100,369,589]){
    assert.equal(v.freeNormalSlots(later,at),0);
    assert.equal(pickPair(at),false);
  }
  assert.equal(v.frame(later,589).arrivals.length,0);
  assert.equal(v.frame(later,590).arrivals.length,0);
  assert.equal(pickPair(590),true);
  const arrivals=v.frame(later,610).arrivals;
  assert.deepEqual(arrivals.map(a=>a.id),[31,32]);assert.equal(arrivals[0].t,arrivals[1].t);
  assert.equal(v.frame(later,2000).active,false);
});
test('色块以RC2直线精确抵达对应球中心',()=>{
  const a={x:12,y:22},b={x:150,y:502};
  assert.deepEqual(pixelPosition(a,b,7,0),{...a,alpha:1,scale:1});
  const last=pixelPosition(a,b,7,1);assert.equal(last.x,b.x);assert.equal(last.y,b.y);
  assert.ok(Math.abs(last.scale-.52)<1e-10&&last.alpha===1);
  assert.deepEqual(pixelPosition(a,b,7,.5),pixelPosition(a,b,8,.5));
  assert.equal(pixelPosition(a,b,7,.5).x,(a.x+b.x)/2);assert.equal(pixelPosition(a,b,7,.5).y,(a.y+b.y)/2);
});
test('six-slot burst rejects repeated taps until each individual departing lane is free',()=>{
 const v=new CaptureTimeline(),empty=board(Array(6).fill(-1),undefined,Array(6).fill(null));
 for(let i=0;i<6;i++){
   const before={...empty,queue:[[ball(i+1,0,1)],[],[],[]]};
   assert.equal(v.pick(before,empty,events(i+1,0,0,1,i),i*15),true);
 }
 const extra={...empty,queue:[[ball(7,0,1)],[],[],[]]};
 for(const t of [90,100,369,589]){
   assert.equal(v.freeNormalSlots(empty,t),0);
   assert.equal(v.pick(extra,empty,[],t),false);
 }
 assert.equal(v.freeNormalSlots(empty,590),1);
 assert.equal(v.freeNormalSlots(empty,604),1);
 assert.equal(v.freeNormalSlots(empty,605),2);
});

for(const count of [5,6])test('Stage4 / '+count+' occupied lanes reject 2000 rapid selections while draining',()=>{
  const lane=new CaptureTimeline(),empty=board(Array(count*3).fill(-1),undefined,Array(count).fill(null));
  const next=(id)=>({...empty,queue:[[ball(id,1,3)],[],[],[]]});
  for(let i=0;i<count;i++)assert.equal(lane.pick(next(i+1),empty,events(i+1,1,i,3,i*3),i),true);
  const observed=new Set();
  for(let i=0;i<2000;i++){
    const now=10+i*0.35;
    assert.equal(lane.pick(next(100+i),empty,[],now),false);
    const frame=lane.frame(empty,now);
    const pixels=frame.flights.map(f=>f.pixel);
    assert.equal(new Set(pixels).size,pixels.length);
    for(const pixel of pixels)observed.add(pixel);
  }
  assert.equal(observed.size,count*3);
  assert.equal(lane.freeNormalSlots(empty,2000),count);
  assert.equal(lane.frame(empty,2000).active,false);
});
