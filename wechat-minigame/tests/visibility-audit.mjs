// Observe the shipping turn API independently of the solver's branch enumeration.
import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readVisibleEntries} from '../../scripts/visible-bonds/content.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import {initialRuntime,runtimeFor,runtimeOutcome} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';
const folder=new URL('../../docs/v0262.1/visibility/',import.meta.url);
const entries=await readVisibleEntries();
const digest=s=>createHash('sha256').update(s).digest('hex');
function inspect(queue,key){
  const positions=new Map();
  for(const [col,list] of queue.entries())for(const [row,b] of list.entries()){
    assert(!positions.has(b.id));assert(!(b.bond&&b.pendingBond));
    positions.set(b.id,{col,row,id:b.id,mate:b[key]});
  }
  const pairs=new Map();
  for(const a of positions.values()){
    if(a.mate==null)continue;
    const b=positions.get(a.mate);
    assert(b&&a.id!==b.id&&a.col!==b.col&&b.mate===a.id,'悬空、自绑定、同列或非双向引用');
    if(a.id<b.id)pairs.set(a.id+'-'+b.id,{a,b,d:Math.abs(a.row-b.row)+Math.abs(a.col-b.col)});
  }
  return pairs;
}
function begins(pair){
  assert(pair.a.row<3&&pair.b.row<3&&pair.d<=3,'激活超出可视区域或距离上限');
}
function audit(entry,trial){
  const l=assertLevel(entry.level),r=runtimeFor(l);
  const seed=(0x261021+entry.sortOrder*1009+trial)>>>0,random=r.rng(seed);
  const prefix=trial<0?entry.proof.path.length:trial%4===0?Math.floor(random()*entry.proof.path.length):0;
  let state=initialRuntime(l),active=inspect(state.queue,'bond'),pending=inspect(state.queue,'pendingBond');
  for(const pair of inspect(l.queue,'bond').values())assert(pair.d<=3,'预设距离超过3格');
  active.forEach(begins);
  let starts=active.size,cancelled=0,dynamic=0,joint=0,steps=0,outcome;
  const total=state.grid.filter(x=>x>=0).length,trace=[];
  while((outcome=runtimeOutcome(r,state))==='play'){
    const options=new Map();
    for(let c=0;c<4;c++){
      const choice=r.selection(state.queue,state.slots,c);
      if(choice&&choice.length)options.set(c,choice);
    }
    const unique=Array.from(options.keys()).filter(c=>Math.min(...options.get(c).map(p=>p.c))===c);
    assert(unique.length);
    const col=steps<prefix?entry.proof.path[steps]:unique[Math.floor(random()*unique.length)];
    const choice=options.get(col);assert(choice,'证明路径包含非法操作');
    const picked=choice.map(p=>state.queue[p.c][p.row]);
    if(picked[0].bond!==undefined){
      assert.equal(choice.length,2);assert(choice.every(p=>p.row===0));
      assert.equal(picked[0].bond,picked[1].id);assert.equal(picked[1].bond,picked[0].id);
      assert(state.slots.filter(b=>!b).length>=2);joint++;
    }else assert.equal(choice.length,1);
    for(const p of choice){
      const [ball]=state.queue[p.c].splice(p.row,1),i=state.slots.indexOf(null);assert(i>=0);
      state.slots[i]={...ball,serial:++state.serial,display:ball.n,ready:false,running:false};
    }
    const turn=confirmSelection(r,state,total);state=turn.state;
    const after=inspect(state.queue,'bond'),deferred=inspect(state.queue,'pendingBond');
    const chosen=new Set(picked.map(b=>b.id));
    for(const [key,{a,b}] of active)if(!after.has(key))assert(chosen.has(a.id)&&chosen.has(b.id),'已激活的伙伴发生变化');
    for(const [key,{a,b}] of pending)if(!deferred.has(key)&&!after.has(key)){
      assert(chosen.has(a.id)||chosen.has(b.id),'预设无故消失');cancelled++;
    }
    for(const [key,pair] of after)if(!active.has(key)){
      begins(pair);starts++;
      if(!pending.has(key)){
        assert.deepEqual([pair.a.id,pair.b.id],turn.freshBondIds.slice().sort((x,y)=>x-y));
        assert.deepEqual([pair.a.row,pair.b.row].sort(),[0,1]);assert.equal(Math.abs(pair.a.col-pair.b.col),1);
        dynamic++;
      }
    }
    for(const pair of deferred.values())assert(!(pair.a.row<3&&pair.b.row<3&&pair.d<=3),'合规预设未激活');
    active=after;pending=deferred;trace.push(col);steps++;assert(steps<=l.queue.flat().length);
  }
  if(trial<0)assert.equal(outcome,'win');
  return {levelId:entry.levelId,trial,seed,prefix,steps,joint,starts,cancelled,dynamic,outcome,trace:digest(trace.join(''))};
}
if(!isMainThread){
  for(const i of workerData){
    const e=entries[i],proof=audit(e,-1),games=[];
    for(let t=0;t<100;t++)games.push(audit(e,t));
    parentPort.postMessage({order:e.sortOrder,levelId:e.levelId,fingerprint:e.proof.fingerprint,proof,games});
  }
}else{
  const rows=[],count=4;
  await Promise.all(Array.from({length:count},(_,n)=>new Promise((ok,bad)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:entries.map((_,i)=>i).filter(i=>i%count===n)});
    worker.on('message',r=>{rows.push(r);if(rows.length%10===0)console.log(rows.length+'/100');});
    worker.on('error',bad);worker.on('exit',code=>code?bad(Error('Worker '+code)):ok());
  })));
  rows.sort((a,b)=>a.order-b.order);assert.equal(rows.length,100);
  const games=rows.flatMap(r=>r.games);assert.equal(games.length,10000);
  const summary=items=>Object.fromEntries(['steps','joint','starts','cancelled','dynamic'].map(k=>[k,items.reduce((n,g)=>n+g[k],0)]));
  await writeFile(new URL('visibility-games.ndjson',folder),games.map(g=>JSON.stringify(g)).join('\n')+'\n');
  const result={seed:'0x261021 + order*1009 + trial',games:games.length,wins:games.filter(g=>g.outcome==='win').length,
    totals:summary(games),violations:[],levels:rows.map(({games,...r})=>({...r,simulations:games.length,totals:summary(games)}))};
  await writeFile(new URL('visibility-audit.json',folder),JSON.stringify(result,null,2)+'\n');console.log(result.totals);
}
