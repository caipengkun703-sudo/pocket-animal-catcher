import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {runtimeFor,assertRuntime} from '../packages/runtime-rescue/index.mjs';

const moduleURL=new URL('../wechat-minigame/src/session.ts',import.meta.url);
const compiled=await build({entryPoints:[fileURLToPath(moduleURL)],bundle:true,platform:'node',format:'esm',write:false});
const {GameSession,SAVE_KEY}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const entries=[1,2,3].map(n=>JSON.parse(readFileSync(new URL('../campaign/v0251/stage1/levels/00'+n+'.json',import.meta.url),'utf8')));
const first=entries[0];
const start=(session,entry=first)=>assert.equal(session.start(entry.levelId).ok,true);
const replay=(s,entry)=>{start(s,entry);for(const c of entry.proof.path)assert.ok(s.pick(c).ok);assert.equal(s.outcome,'win');};
const balls=list=>list.filter(Boolean).sort((a,b)=>a.serial-b.serial).map(({id,c,n})=>({id,c,n}));

test('微信：三个优化关卡每一步的棋盘、队列、保留槽、像素归属和胜负与共享引擎一致',()=>{
  const storage=new Map(),s=new GameSession(entries,storage);
  assert.equal(s.isUnlocked(entries[1].levelId),false);
  assert.equal(s.start(entries[2].levelId).ok,false);
  for(const entry of entries){
    start(s,entry);
    const rules=runtimeFor(entry.level),seen=new Set();
    let state={a:entry.level.board.cells.slice(),q:entry.level.queue,ss:[]};
    let parallel=false;
    for(const c of entry.proof.path){
      const turn=s.pick(c);assert.ok(turn.ok);
      state=rules.advanceRuntime(state,c,5);assert.ok(state);
      assert.deepEqual(s.runtime.grid,state.a);assert.deepEqual(s.runtime.queue,state.q);
      assert.deepEqual(balls(s.runtime.slots),balls(state.ss));assert.equal(s.runtime.slots.length,5);
      assert.equal(s.outcome,rules.outcome(state,5));
      if(new Set(turn.events.map(e=>e.ballId)).size>1)parallel=true;
      for(const event of turn.events){
        assert.equal(event.zone,'normal');assert.ok(event.slot>=0 && event.slot<5);
        assert.equal(seen.has(event.pixel),false);seen.add(event.pixel);
        assert.equal(entry.level.board.cells[event.pixel],event.color);
      }
    }
    assert.ok(parallel);assert.equal(seen.size,entry.level.board.cells.filter(c=>c>=0).length);
    assert.equal(s.outcome,'win');assert.equal(s.firstCatch,true);
    assert.ok(s.stats.collected.includes(entry.animalId));
    assert.ok(s.stats.completed.includes(entry.levelId));
    assert.equal(s.resumable,false);
  }
  const before=structuredClone(s.stats);
  const reopened=new GameSession(entries,storage);
  replay(reopened,first);assert.equal(reopened.firstCatch,false);assert.deepEqual(reopened.stats,before);
});

test('微信：五槽占满失败、重试以及退出后继续使用同一份稳定快照',()=>{
  const storage=new Map(),s=new GameSession(entries,storage);start(s);
  for(let i=0;i<4;i++)assert.ok(s.pick(0).ok);
  const checkpoint=structuredClone(s.runtime);
  s.home();assert.ok(s.resume().ok);assert.deepEqual(s.runtime,checkpoint);
  const restarted=new GameSession(entries,storage);
  assert.ok(restarted.resume().ok);assert.deepEqual(restarted.runtime,checkpoint);
  assert.ok(restarted.pick(0).ok);assert.equal(restarted.outcome,'lose');
  assert.equal(restarted.runtime.slots.filter(Boolean).length,5);
  assert.equal(restarted.pick(1).ok,false);assert.equal(restarted.resumable,false);
  assert.deepEqual(restarted.stats.collected,[]);assert.ok(restarted.retry().ok);
  assert.equal(restarted.outcome,'play');assert.deepEqual(restarted.runtime.grid,first.level.board.cells);
});

test('微信：四种库存道具在成功使用后扣除，支持撤回、临时槽、随手拿及容量守恒捕捉网',()=>{
  const storage=new Map(),s=new GameSession(entries,storage);start(s);
  const inventory={...s.stats.inventory};const before=structuredClone(s.runtime);
  assert.equal(s.tool('undo').ok,false);assert.deepEqual(s.stats.inventory,inventory);
  assert.equal(s.pick(0,2).ok,false);assert.ok(s.tool('grab').ok);
  assert.ok(s.tool('grab').ok);assert.equal(s.stats.inventory.grab,inventory.grab);
  assert.ok(s.tool('grab').ok);assert.ok(s.pick(0,2).ok);
  assert.equal(s.stats.inventory.grab,inventory.grab-1);
  assert.ok(s.tool('undo').ok);assert.deepEqual(s.runtime,before);
  assert.equal(s.stats.inventory.undo,inventory.undo-1);
  assert.ok(s.tool('extra').ok);assert.equal(s.runtime.slots.length,6);assert.equal(s.tool('extra').ok,false);
  assert.equal(s.stats.inventory.extra,inventory.extra-1);
  assert.ok(s.tool('net').ok);assertRuntime(s.runtime);
  assert.ok(s.runtime.grid.filter(c=>c>=0).length<first.level.board.cells.filter(c=>c>=0).length);
  assert.equal(s.stats.inventory.net,inventory.net-1);
  const reopened=new GameSession(entries,storage);assert.ok(reopened.resume().ok);
  assert.deepEqual(reopened.stats,s.stats);assert.deepEqual(reopened.runtime,s.runtime);
});

test('微信：受损主档恢复备份，写入失败时不提交动作或重复消耗道具',()=>{
  const data=new Map();
  let failing=false;
  const storage={get:key=>data.get(key),set:(key,value)=>{if(failing && key===SAVE_KEY)throw Error('quota');data.set(key,value);}};
  const s=new GameSession(entries,storage);start(s);assert.ok(s.pick(0).ok);
  const prev=structuredClone(s.runtime);assert.ok(s.pick(0).ok);
  data.set(SAVE_KEY,'invalid');
  const recovered=new GameSession(entries,storage);
  assert.match(recovered.notice,/恢复/);assert.equal(data.get(SAVE_KEY+'.unreadable'),'invalid');
  assert.ok(recovered.resume().ok);assert.deepEqual(recovered.runtime,prev);
  const inventory={...recovered.stats.inventory};failing=true;assert.equal(recovered.tool('extra').ok,false);
  assert.deepEqual(recovered.runtime,prev);assert.deepEqual(recovered.stats.inventory,inventory);
  failing=false;assert.ok(recovered.tool('extra').ok);assert.equal(recovered.stats.inventory.extra,inventory.extra-1);
});

test('微信：关卡版本升级丢弃过期断点，持续保留已获得的通关记录和收藏',()=>{
  const storage=new Map(),old=new GameSession(entries,storage);
  replay(old,first);start(old,entries[1]);assert.ok(old.pick(0).ok);
  const newer=entries.map(e=>({...e,version:e.version+1}));
  const s=new GameSession(newer,storage);assert.equal(s.resumable,false);
  assert.deepEqual(s.stats.completed,[first.levelId]);assert.deepEqual(s.stats.collected,[first.animalId]);
  start(s,newer[1]);assert.deepEqual(s.runtime.grid,entries[1].level.board.cells);
});
