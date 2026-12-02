import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {queueBondDisplay,bondRoute,partnerMarker,roundedBond} from '../game/bond-display.mjs';
const release=JSON.parse(await readFile(new URL('../public/expert100-v2/release.json',import.meta.url),'utf8'));
const stage=release.payload.entries.find(e=>e.sortOrder===5);
const field=(r=20)=>Array.from({length:12},(_,i)=>({id:i+1,r,x:45+(i%4)*90,y:30+Math.floor(i/4)*46}));
test('黑熊第五关给屏外两名真实伙伴分别标注列号',()=>{
  const q=stage.level.queue.map((col,c)=>col.slice([2,5,3,1][c]));
  const {hidden,pairs}=queueBondDisplay(q);
  assert.deepEqual(hidden.filter(s=>s.from.column===1).map(({from,to})=>[from.ball.id,to.ball.id,to.column,to.row,partnerMarker(from,to)]),
    [[26,25,2,10,'→3'],[34,33,0,6,'1←']]);
  assert.ok(pairs.every(p=>p.from.column!==p.to.column));
});
test('同一伙伴进入第三排或退出第三排后按照当前ID即时重连',()=>{
  const q=structuredClone(stage.level.queue);
  const seen=()=>queueBondDisplay(q).pairs.map(({from,to})=>[from.ball.id,to.ball.id,from.row,to.row]);
  assert.ok(seen().some(v=>v.join()==='4,5,2,0'));
  const first=q[1].shift();assert.ok(seen().some(v=>v.join()==='4,5,1,0'));
  q[1].unshift(first);assert.ok(seen().some(v=>v.join()==='4,5,2,0'));
  q[1].splice(2,0,{id:9999,c:0,n:9});assert.ok(!seen().some(v=>v[0]===4));
  assert.ok(queueBondDisplay(q).hidden.some(({from,to})=>from.ball.id===5&&to.ball.id===4));
});
test('一方丢失、缺少反向引用、自己绑定自己都不会产生伪造的可视配对',()=>{
  const b=(id,bond)=>({id,c:2,n:10,bond});
  const q=[[b(1,2)],[b(2,3)],[b(3,3)],[b(4,99)]];
  assert.deepEqual(queueBondDisplay(q),{pairs:[],hidden:[]});
});
test('跨两排的绑定经列间空隙绕过未绑定球，实时补位坐标随绘制帧变化',()=>{
  const dots=field(),a=dots[0],b=dots[9];
  for(const dy of [0,24,-5,12,0]){
    const from={...a,y:a.y+dy},visible=[from,...dots.slice(1)],route=bondRoute(from,b,visible);
    assert.equal(route[0].y,from.y);assert.equal(route.at(-1).y,b.y);
    assert.ok(route.slice(1,-1).every(p=>p.x===(from.x+b.x)/2));
    assert.equal(roundedBond(route)[0][0],'M');
  }
});
test('同排远距离静态绑定绕过中间球，紧邻的同排伙伴保留直线',()=>{
  const balls=field();
  const close=bondRoute(balls[0],balls[1],balls);
  assert.equal(close.length,2);
  const far=bondRoute(balls[0],balls[3],balls);
  assert.ok(Math.min(...far.map(p=>p.y))<balls[1].y-balls[1].r);
  for(let i=1;i<far.length;i++){
    const a=far[i-1],b=far[i];
    for(let t=0;t<=1;t+=.01)
      for(const o of [balls[1],balls[2]])assert.ok(Math.hypot(a.x+(b.x-a.x)*t-o.x,a.y+(b.y-a.y)*t-o.y)>o.r);
  }
});
