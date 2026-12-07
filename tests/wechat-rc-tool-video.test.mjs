import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';

const {outputFiles}=await build({entryPoints:['wechat-minigame/src/operations-session.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const level=JSON.parse(await readFile(new URL('../examples/v0236-acceptance/loss.json',import.meta.url),'utf8'));
const entry={levelId:level.id,animalId:'animal-domestic-001',version:1,level};
const empty={undo:0,extra:0,grab:0,net:0};
function open(storage=new Map(),inventory=empty){
  return new OperationsSession([entry],storage,{config:{...DEFAULT_CONFIG,simulatedAds:false,initialTools:{...inventory}}});
}
async function confirm(session,tool,id){
  const v=session.challenge;
  await session.adStore.dispatch({type:'ad-begin',scene:tool,id,provider:'platform',sessionId:v.id,expectedRevision:v.revision});
  await session.adStore.dispatch({type:'ad-state',id,state:'playing'});
  await session.adStore.dispatch({type:'ad-state',id,state:'completed'});
}
const turn=s=>({id:s.challenge.id,revision:s.challenge.revision});

test('zero-stock preflight requires a live challenge, undo history, and a physically free grab slot',()=>{
  const s=open();
  for(const tool of Object.keys(empty))assert.equal(s.canOfferToolAd(tool,5),false);
  assert.ok(s.start(entry.levelId).ok);
  assert.equal(s.canOfferToolAd('undo',5),false);
  assert.equal(s.canOfferToolAd('extra',5),true);
  assert.equal(s.canOfferToolAd('grab',0),false);
  assert.equal(s.canOfferToolAd('grab',5),true);
  assert.equal(s.canOfferToolAd('net',5),true);
  assert.ok(s.pick(0).ok);
  assert.equal(s.canOfferToolAd('undo',4),true);
  assert.ok(s.exitChallenge().ok);
  assert.equal(s.canOfferToolAd('undo',5),false);
});

test('grab eligibility checks visible legal pairs against the actual slots including departing balls',()=>{
  const s=open();assert.ok(s.start(entry.levelId).ok);
  const ball=(id,bond)=>({id,bond,c:0,n:2});
  s.runtime={...s.runtime,queue:[[ball(1,2)],[ball(2,1)],[],[]]};
  assert.equal(s.canOfferToolAd('grab',1),false);
  assert.equal(s.canOfferToolAd('grab',2),true);
  s.runtime={...s.runtime,queue:[[ball(1,2),ball(3,4),ball(5,6),ball(7)],[ball(2,1),ball(4,3),ball(6,5)],[],[]]};
  assert.equal(s.canOfferToolAd('grab',1),false,'an unbound fourth-row ball is hidden');
});

test('net offers require real exposed pixels of a color whose capacity can be consumed',()=>{
  const s=open();assert.ok(s.start(entry.levelId).ok);
  const original=s.runtime;
  s.runtime={...original,grid:original.grid.map(()=>-1)};
  assert.equal(s.canOfferToolAd('net',5),false);
  s.runtime={...original,queue:[[],[],[],[]],slots:Array(5).fill(null)};
  assert.equal(s.canOfferToolAd('net',5),false);
});

test('expansion is unavailable after the slot was used in this session even if undo restored a five-slot board',()=>{
  const s=open(new Map(),{...empty,extra:1,undo:1});assert.ok(s.start(entry.levelId).ok);
  assert.ok(s.pick(0).ok);
  assert.ok(s.tool('extra').ok);
  assert.ok(s.tool('undo').ok);
  assert.equal(s.runtime.slots.length,5);
  assert.equal(s.canOfferToolAd('extra',5),false);
  assert.equal(s.stats.inventory.extra,0);
});

for(const change of ['revision','challenge'])test('confirmed ad keeps its inventory when the challenge '+change+' changes',async()=>{
  const data=new Map(),s=open(data);assert.ok(s.start(entry.levelId).ok);
  const request=turn(s);const id='rc-extra-'+change;
  await confirm(s,'extra',id);
  if(change==='revision')assert.ok(s.pick(0).ok);
  else assert.ok(s.retry().ok);
  await s.adStore.dispatch({type:'ad-claim',id});
  const before=s.runtime;
  assert.equal(s.toolForTurn('extra',request,5).ok,false);
  assert.equal(s.stats.inventory.extra,1);assert.deepEqual(s.runtime,before);
  const restored=open(data);
  assert.equal(restored.stats.inventory.extra,1);
  assert.equal(restored.economy.ledger.filter(e=>e.id===id).length,1);
});

test('restart after confirmed close keeps unused tool; restart immediately after tool use keeps the same board and debit',async()=>{
  const data=new Map(),s=open(data);assert.ok(s.start(entry.levelId).ok);
  const id='rc-cut-process';
  await confirm(s,'extra',id);
  const recovered=open(data);assert.ok(recovered.resume().ok);
  assert.equal(recovered.stats.inventory.extra,1);
  assert.equal(recovered.runtime.slots.length,5);
  assert.ok(recovered.tool('extra').ok);
  const after=open(data);assert.ok(after.resume().ok);
  assert.equal(after.stats.inventory.extra,0);
  assert.equal(after.runtime.slots.length,6);
  assert.equal(after.economy.ledger.filter(e=>e.id===id).length,1);
  assert.equal(after.economy.ledger.filter(e=>e.kind==='tool-use'&&e.tool==='extra').length,1);
});
