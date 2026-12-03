import assert from 'node:assert/strict';
import test from 'node:test';
import {IDBFactory} from 'fake-indexeddb';
import {paintBoard} from '../game/board-view.mjs';
import {browserVisibility,visibleInterval} from '../game/lifecycle.mjs';
import {playerContentFiles} from '../scripts/v0243/player-content.mjs';
import {checkManifest} from '../game/content-reader.mjs';
import {manifestPath,pointerPath,assetPath} from '../packages/offline-content/layout.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {emptyPlayer} from '../packages/operations/model.mjs';
import {openPlayerDB} from '../packages/operations/player-store.mjs';
import {newEconomy} from '../packages/economy/model.mjs';
import {openBrowserSave} from '../packages/player-save/browser.mjs';
import {createPlayerSave,validateRecords} from '../packages/player-save/model.mjs';
import {playtestSummary,summaryCsv} from '../packages/playtest/summary.mjs';

function board(){
  return {children:[],style:{},allocations:0,ownerDocument:{createElement:()=>({style:{},dataset:{}})},
    replaceChildren(...nodes){this.children=nodes;this.allocations+=nodes.length;}};
}
test('restarting and undo repaint a captured pixel in place, including a changed palette',()=>{
  const view=board(),shape=[0,-1,1,1],edge=(_,i)=>i===0;
  paintBoard(view,shape,2,['#abcdef','#551200'],edge);const cell=view.children[0];
  cell.className='pixel captured';paintBoard(view,shape,2,['#aaaaaa','#551200'],edge);
  assert.equal(view.children[0],cell);assert.equal(cell.className,'pixel exposed');assert.equal(cell.style.background,'#aaaaaa');
  assert.equal(view.allocations,4);assert.equal(view.children[1].style.background,'');
  paintBoard(view,[-1],1,[],edge);assert.equal(view.children.length,1);assert.equal(view.children[0].className,'pixel gone');
});
test('repeated mobile hide/resume notifications own at most one timer and release the subscription',()=>{
  const doc=new EventTarget();doc.hidden=false;let id=0,rendered=0;const timers=new Set();
  const stop=visibleInterval(()=>rendered++,f=>browserVisibility(f,doc),{
    setInterval(){timers.add(++id);return id;},clearInterval(k){timers.delete(k);}
  });
  assert.equal(timers.size,1);
  for(let i=0;i<30;i++){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,0);
    doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,1);}
  stop();doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,0);assert.equal(rendered,31);
});
test('standalone export verifies the compact manifest and ships exactly the two runtime variants per animal',async()=>{
  const files=await playerContentFiles(),parse=path=>JSON.parse(new TextDecoder().decode(files.get(path)));
  const pointer=parse(pointerPath),{manifest}=parse(manifestPath(pointer.releaseId));await checkManifest(manifest,pointer);
  assert.equal(files.size,302);assert.equal(manifest.assets.length,200);assert.equal(manifest.levels.length,100);
  for(const a of manifest.animals){assert.deepEqual(Object.keys(a.assets).sort(),['collection','silhouette']);
    for(const hash of Object.values(a.assets))assert.ok(files.has(assetPath(hash)));}
});
function collected(){
  const p=emptyPlayer();p.completed.l1={animalId:'pig',version:1,firstAt:'2026-01-01'};p.unlocked.pig={levelId:'l1',firstAt:'2026-01-01'};return p;
}
test('rejects incomplete wins while preserving historical collection-only entitlements and animal remapping',()=>{
  const p=collected();p.unlocked.cow={...p.unlocked.pig};validateRecords({player:p,economy:null});
  delete p.unlocked.pig;assert.throws(()=>validateRecords({player:p,economy:null}),/缺少/);
  p.unlocked.pig=p.unlocked.cow;p.unlocked.cow={levelId:'retired',firstAt:'2026-01-01'};validateRecords({player:p,economy:null});
});
test('repair of a damaged current record keeps the last valid pre-import checkpoint and original damage',async()=>{
  const indexedDB=new IDBFactory(),name='test-save-243',storage={getItem(){return null;},setItem(){},removeItem(){}};
  const db=await openPlayerDB(indexedDB,name),adapter=await openBrowserSave({indexedDB,name,storage});
  const put=(store,value)=>new Promise((ok,no)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value,'current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});
  const save=createPlayerSave(adapter);try{
    await put('player',collected());await put('economy',newEconomy());await save.start();const file=await save.export();
    await save.restore(await save.prepare(file));const previous=await adapter.checkpoint('before-import');
    await put('player',{...collected(),unlocked:{}});await assert.rejects(save.start());
    await save.restore(await save.prepare(file));assert.deepEqual(await adapter.checkpoint('before-import'),previous);
    assert.deepEqual((await save.diagnostic()).data.lastDamaged.player.unlocked,{});assert.deepEqual(await save.export(),file);
  }finally{save.close();db.close();}
});
test('internal statistics count final sessions separately from offered rescue and ignore duplicate and official events',()=>{
  const sessions=[{id:'a',levelId:'l1',version:2,status:'won',createdAt:0,settledAt:4000,revives:1},{id:'b',levelId:'l1',version:2,status:'playing',createdAt:5000,revives:0}];
  const item={eventId:'ev',scope:'internal',type:'tool_use',levelId:'l1',levelVersion:2,params:{tool:'undo'}};
  const report=playtestSummary({format:'animal-catcher-internal-playtest',economy:{sessions},player:collected()},[item,item,{...item,eventId:'y',scope:'official'}]);
  const [row]=report.levels;assert.equal(row.meanSettledDurationMs,4000);assert.equal(row.wins,1);assert.equal(row.open,1);
  assert.equal(row.firstResult,'won');assert.equal(row.tools,1);assert.match(summaryCsv(report),/meanSettledDurationMs/);
});

test('a running game aborts a reward transaction after the live record is lost, preserving its valid snapshot',async()=>{
  const indexedDB=new IDBFactory(),name='late-corruption',db=await openPlayerDB(indexedDB,name);
  const economy=await openEconomy({name,indexedDB});const storage={getItem:()=>null};
  const adapter=await openBrowserSave({indexedDB,name,storage});
  try{
    await economy.read();await economy.dispatch({type:'ad-begin',id:'backup-check',scene:'net',provider:'platform'});
    const original=await adapter.checkpoint('checkpoint');assert.ok(original);
    await new Promise((ok,no)=>{const tx=db.transaction('economy','readwrite');tx.objectStore('economy').delete('current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});
    await assert.rejects(economy.dispatch({type:'ad-state',id:'backup-check',state:'closed'}),/记录缺失/);
    assert.deepEqual(await adapter.checkpoint('checkpoint'),original);
  }finally{db.close();economy.close();adapter.close();}
});
