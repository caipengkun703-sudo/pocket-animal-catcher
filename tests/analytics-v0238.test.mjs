import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {createAnalyticsService} from '../packages/analytics/service.mjs';
import {eventData,encodeCSV} from '../packages/analytics/events.mjs';
import {economyObserver} from '../packages/analytics/economy-events.mjs';
import {installAnalyticsLifecycle} from '../game/analytics.mjs';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';

const session={id:'s1',levelId:'level-a',version:2,revives:0,usedTools:false};
const pick={column:1,row:0,ballIds:[2,7],bound:true};
function journal(){
  const data=new Map();
  return {get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,
    setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test('analytics keeps distinct scopes and one anonymous identity across tabs',async()=>{
  const options={factory:new IDBFactory(),storage:journal()};
  const [one,other,internal]=['official','official','internal'].map(s=>createAnalyticsService(s,options));
  one.record('ball_select',pick,session,'pick-9');other.record('ball_select',pick,session,'pick-9');
  other.record('game_launch');internal.record('game_launch');
  await Promise.all([one.exportData(),other.exportData(),internal.exportData()]);
  const {events}=await one.exportData(),ie=(await internal.exportData()).events;
  assert.equal(events.length,2);assert.equal(new Set(events.map(e=>e.playerId)).size,1);
  assert.notEqual(ie[0].playerId,events[0].playerId);
  assert.deepEqual(events.find(e=>e.type==='ball_select').params,pick);
  await assert.rejects(one.reset());await internal.reset();internal.record('game_exit');
  assert.deepEqual((await internal.exportData()).events,[]);assert.equal((await one.exportData()).events.length,2);
});
test('analytics allowlist drops unrelated personal fields, validates values and signs CSV strings safely',()=>{
  const data=eventData('tool_use',{tool:'undo',email:'hidden'},{...session,playerName:'x',level:{huge:true}});
  assert.deepEqual(data,{type:'tool_use',sessionId:'s1',levelId:'level-a',levelVersion:2,params:{tool:'undo'}});
  assert.throws(()=>eventData('ad_complete',{adId:'a',scene:'undo',simulated:false}));
  assert.throws(()=>eventData('ball_select',{...pick,ballIds:[2,'private']}));
  assert.throws(()=>eventData('ad_fail',{adId:'a',scene:'undo',simulated:true,stage:'bad'}));
  const csv=encodeCSV([{...data,eventId:'=SUM(1)',playerId:'abc',scope:'internal',time:'2026-11-30'}]);
  assert.ok(csv.startsWith('\ufeff'));assert.ok(csv.includes("\"'=SUM(1)\""));assert.ok(csv.includes('""tool"":""undo""'));
});
test('analytics recovers last background writes and de-duplicates exits across reload',async()=>{
  const options={factory:new IDBFactory(),storage:journal()};
  const one=createAnalyticsService('preview',options),win=new EventTarget(),doc=new EventTarget();
  const uninstall=installAnalyticsLifecycle(one,()=>session,win,doc);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  const cached=new Event('pagehide');cached.persisted=true;win.dispatchEvent(cached);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('pagehide'));win.dispatchEvent(new Event('pagehide'));
  assert.ok(options.storage.length);
  const fresh=createAnalyticsService('preview',options);
  await one.exportData();
  const {events}=await fresh.exportData();
  assert.deepEqual(events.map(r=>r.type),['game_launch','game_background','game_foreground','game_exit']);
  assert.equal(events.at(-1).sessionId,'s1');assert.equal(options.storage.length,0);
  uninstall();
});
test('unavailable storage does not block play and export surfaces the error',async()=>{
  const service=createAnalyticsService('history',{factory:null,storage:null});
  assert.equal(service.record('game_launch'),true);
  await assert.rejects(service.exportData(),/存储/);
  assert.equal(service.record('not-an-event'),false);
});
test('committed economy facts distinguish energy recovery, spend, tools and successful animal unlock',()=>{
  const events=[],observe=economyObserver({scope:'official',record:(...e)=>events.push(e)},'official');
  const before={revision:5,clock:0,energy:{value:3,anchor:0},sessions:{s1:session},ledger:[]};
  const state={sessions:{s1:{...session,status:'won'}},clock:1200000,activeSessionId:null,ledger:[
    {id:'t1',kind:'tool-use',tool:'undo',sessionId:'s1'},{id:'award',kind:'ad-energy',energy:1}
  ]};
  observe({type:'finish',sessionId:'s1'},before,{config:DEFAULT_CONFIG,state,result:{status:'won',newAnimal:true}});
  assert.deepEqual(events.map(e=>e[0]),['energy_recover','level_win','animal_unlock','tool_use','energy_recover']);
  assert.deepEqual(events[0][1],{amount:1,reason:'natural'});assert.deepEqual(events.at(-1)[1],{amount:1,reason:'ad-energy'});
  events.length=0;
  observe({type:'finish',sessionId:'s1'},{...before,clock:0},{config:DEFAULT_CONFIG,state:{...state,clock:0,ledger:[{id:'settle-s1',kind:'settlement',energy:-1,status:'lost',sessionId:'s1'}]},result:{status:'lost'}});
  assert.deepEqual(events.map(e=>e[0]),['energy_spend']);
});
test('ad start, early close, error and completed watch are separate confirmed facts',()=>{
  const events=[],observe=economyObserver({scope:'internal',record:(...e)=>events.push(e)},'internal');
  for(const status of ['closed','load-failed','play-failed','completed']){
    const id='ad-'+status,state={activeSessionId:'s1',sessions:{s1:session},ledger:[]};
    const send=(type,adState,duplicate=false)=>observe({type},null,{config:DEFAULT_CONFIG,state,result:{
      duplicate,receipt:{id,scene:'undo',state:adState}
    }});
    send('ad-begin','loading');send('ad-state','playing');send('ad-state',status);send('ad-state',status,true);
  }
  assert.deepEqual(events.map(e=>e[0]),['ad_start','ad_cancel','ad_start','ad_fail','ad_start','ad_fail','ad_start','ad_complete']);
  assert.ok(events.every(e=>e[1].simulated&&e[2].id==='s1'));
});
test('known failure before rescue, actual revival and second failure have separate IDs',()=>{
  const events=[],observe=economyObserver({scope:'official',record:(...e)=>events.push(e)},'official');
  const s={...session},state={clock:0,activeSessionId:'s1',sessions:{s1:s},ledger:[]};
  const before={...state,revision:1,energy:{value:5,anchor:0},sessions:{s1:{...s,status:'playing'}}};
  s.status='rescue-pending';observe({type:'fail',sessionId:'s1'},before,{config:DEFAULT_CONFIG,state,result:{}});
  before.sessions.s1.status='rescue-pending';
  observe({type:'fail',sessionId:'s1'},before,{config:DEFAULT_CONFIG,state,result:{}});
  s.revives=1;s.status='revived';state.ledger=[{kind:'revive',id:'ad-id',sessionId:'s1'}];
  observe({type:'ad-claim'},before,{config:DEFAULT_CONFIG,state,result:{}});
  before.sessions.s1.status='revived';before.ledger=state.ledger;s.status='lost';
  observe({type:'fail',sessionId:'s1'},before,{config:DEFAULT_CONFIG,state,result:{status:'lost'}});
  assert.deepEqual(events.map(e=>e[0]),['level_fail','revive','level_fail']);assert.notEqual(events[0][3],events[2][3]);
});
