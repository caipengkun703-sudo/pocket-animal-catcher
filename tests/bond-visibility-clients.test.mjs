import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {queueBondDisplay,bondRoute} from '../game/bond-display.mjs';
import {initialRuntime} from '../packages/runtime-rescue/index.mjs';

const read=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
const old=(await read('../public/expert100-v2/release.json')).payload.entries.find(s=>s.sortOrder===5);
const updated=await read('../campaign/v0262.1-visible/entries/005.json');
const {outputFiles}=await build({entryPoints:['wechat-minigame/src/operations-session.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const ok=r=>assert.equal(r.ok,true,r.message);
const inputs=[2,2,1,2,1,3,3,4,3,2].map(i=>i-1);

test('微信旧局在更新后按开局版本继续，重开采用新策略并保留库存',()=>{
  const memory=new Map();
  const original=new OperationsSession([old],memory);ok(original.start(old.levelId));
  for(const c of inputs)ok(original.pick(c));
  const snapshot=structuredClone(original.runtime),inventory={...original.stats.inventory};
  const upgraded=new OperationsSession([updated],memory);ok(upgraded.resume());
  assert.equal(upgraded.entry.version,old.version);assert.deepEqual(upgraded.runtime,snapshot);
  assert.equal(upgraded.canSelect(1,0),false);
  ok(upgraded.retry());assert.equal(upgraded.entry.version,updated.version);
  assert.deepEqual(upgraded.runtime,initialRuntime(updated.level));assert.deepEqual(upgraded.stats.inventory,inventory);
  for(const c of inputs)ok(upgraded.pick(c));
  assert.equal(upgraded.canSelect(1,0),true);assert.equal(upgraded.runtime.queue[1][0].pendingBond,25);
  assert.deepEqual(queueBondDisplay(upgraded.runtime.queue),{pairs:[],hidden:[]});
  const before=structuredClone(upgraded.runtime);ok(upgraded.pick(1));
  assert.ok(upgraded.runtime.queue.flat().some(b=>b.id===25&&b.pendingBond===undefined&&b.bond===undefined));
  ok(upgraded.tool('undo'));assert.deepEqual(upgraded.runtime,before);
  const reopened=new OperationsSession([updated],memory);ok(reopened.resume());
  assert.deepEqual(reopened.runtime,before);assert.equal(reopened.stats.inventory.undo,inventory.undo-1);
});

test('连线使用实时球 ID；同一个可见球既没有离屏标注，也不与其他预设伙伴误连',()=>{
  const r=initialRuntime(updated.level),positions=queueBondDisplay(r.queue);
  assert.deepEqual(positions.pairs.map(({from,to})=>[from.ball.id,to.ball.id]),[[4,5]]);
  assert.deepEqual(positions.hidden,[]);
  assert.ok(r.queue.flat().some(b=>b.pendingBond));
});

test('新规则的同排可见伙伴通过两个短折角连线上侧，旧场次保持原样',()=>{
  const a={id:3,x:32,y:82,r:16},b={id:4,x:104,y:82,r:16};
  const old=bondRoute(a,b,[a,b]),fresh=bondRoute(a,b,[a,b],[],true);
  assert.equal(old.length,2);assert.equal(fresh.length,4);
  assert.equal(fresh[1].y,fresh[2].y);assert.ok(fresh[1].y<fresh[0].y);
  for(const node of fresh)assert.ok(node.y>=a.y-a.r&&node.x>=a.x&&node.x<=b.x);
});

test('有可用通道时，后画的折线避开已画线段，同时连接两颗真实球',()=>{
  const a={id:1,x:32,y:30,r:16},b={id:2,x:104,y:82,r:16},others=[{id:3,x:104,y:30,r:16},{id:4,x:32,y:82,r:16}];
  const blocked=[[{x:70,y:48},{x:70,y:64}]],balls=[a,b,...others];
  const intersects=points=>points.slice(1).some((q,i)=>{const p=points[i];return Math.min(p.x,q.x)<=70&&Math.max(p.x,q.x)>=70&&Math.min(p.y,q.y)<=64&&Math.max(p.y,q.y)>=48;});
  assert.ok(intersects(bondRoute(a,b,balls)));
  const clear=bondRoute(a,b,balls,blocked);
  assert.equal(intersects(clear),false);
  for(const [p,dot] of [[clear[0],a],[clear.at(-1),b]])assert.ok(Math.hypot(p.x-dot.x,p.y-dot.y)<dot.r);
});
