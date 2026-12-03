import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {IDBFactory} from 'fake-indexeddb';
import {openBrowserSave} from '../packages/player-save/browser.mjs';
import {createPlayerSave,backupOf,PREF_KEYS,SAVE_METADATA} from '../packages/player-save/model.mjs';
import {openPlayerDB} from '../packages/operations/player-store.mjs';
import {emptyPlayer} from '../packages/operations/model.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {newEconomy} from '../packages/economy/model.mjs';
import {DEFAULT_CONFIG} from '../packages/economy/config.mjs';

const now=Date.UTC(2026,10,29,12);
const name='animal-catcher-operations-v1-expert100';
const level=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/level-1.json',import.meta.url)));
const entry={levelId:level.id,version:1,animalId:'pig',sortOrder:1,enabled:true,level};
const catalog={entries:[entry],animals:[{animalId:'pig',enabled:true}]};

function collection(levelId='l1',animalId='pig') {
  const p=emptyPlayer();
  p.completed[levelId]={animalId,version:1,firstAt:new Date(now).toISOString()};
  p.unlocked[animalId]={levelId,firstAt:new Date(now).toISOString()};
  return p;
}
async function setup() {
  const indexedDB=new IDBFactory();
  const bag=new Map(), storage={getItem:k=>bag.get(k)??null,setItem:(k,v)=>bag.set(k,v),removeItem:k=>bag.delete(k)};
  const db=await openPlayerDB(indexedDB,name);
  const put=(store,v,key='current')=>new Promise((ok,no)=>{
    const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(v,key);tx.oncomplete=ok;tx.onabort=()=>no(tx.error);
  });
  const adapter=await openBrowserSave({name,indexedDB,storage});
  return {db,put,adapter,indexedDB,bag,storage,save:createPlayerSave(adapter)};
}
test('reads existing V0.24.1 records without granting inventory or changing namespaces',async()=>{
  const {put,bag,save}=await setup();const p=collection(),e=newEconomy(DEFAULT_CONFIG,now);
  bag.set(PREF_KEYS.music,'off');bag.set(PREF_KEYS.tutorial,JSON.stringify({completed:['T01'],skipped:true}));
  bag.set('animal-catcher-tutorial-v1:internal','separate');
  await put('player',p);await put('economy',e);await save.start();
  const backup=await save.export();
  assert.equal(backup.version,2);assert.deepEqual(backup.data.player,p);assert.deepEqual(backup.data.economy,e);
  assert.deepEqual(Object.keys(backup.data.preferences).sort(),['music','sound','tutorial','vibration']);
  assert.equal(JSON.parse(backup.data.preferences.tutorial).completed[0],'T01');
  assert.equal(bag.get('animal-catcher-tutorial-v1:internal'),'separate');
});
test('restores complete save, retains prior data, leaves unrelated catalogs, scopes and settings untouched',async()=>{
  const source=await setup(),dest=await setup();
  source.bag.set(PREF_KEYS.vibration,'on');source.bag.set(PREF_KEYS.sound,'off');
  const p=collection(),state=JSON.parse(readFileSync(new URL('./fixtures/player-v0263-signin.json',import.meta.url),'utf8')).economy;
  await source.put('economy',state);await source.put('player',p);
  await dest.put('player',collection('second','cow'));dest.bag.set('unrelated','keep');
  const before=await dest.save.export(),file=JSON.parse(JSON.stringify(await source.save.export()));
  await dest.save.restore(await dest.save.prepare(file));
  assert.deepEqual(await dest.save.export(),file);
  await dest.save.restore(await dest.save.prepareRecovery('before-import'));
  assert.deepEqual(await dest.save.export(),before);assert.equal(dest.bag.get('unrelated'),'keep');
});
test('partial legacy backups merge collection or migrate economy without resetting tutorial and audio',async()=>{
  const {put,bag,save}=await setup();await put('player',collection());bag.set(PREF_KEYS.sound,'off');
  await save.restore(await save.prepare(collection('l2','fox')));
  assert.equal(Object.keys((await save.export()).data.player.completed).length,2);
  await save.restore(await save.prepare({format:'animal-catcher-economy-backup',version:1,
    player:collection(),state:newEconomy(DEFAULT_CONFIG,now)}));
  assert.equal((await save.export()).data.preferences.sound,'off');
});
test('broken checksum, invalid receipt/state, newer version or historical backup never overwrite data',async()=>{
  const {save}=await setup(),before=await save.export();
  const broken=structuredClone(before);broken.data.preferences.music='on';
  for(const file of [broken,{...before,version:73},{format:'animal-catcher-save-v1'},
    {format:'animal-catcher-economy-backup',version:1,state:{},player:emptyPlayer()}]) {
    await assert.rejects(save.prepare(file));assert.deepEqual(await save.export(),before);
  }
});
test('corrupt records block startup; diagnostic exports original data and a previous checkpoint recovers',async()=>{
  const {indexedDB,put,save}=await setup();
  const e=await openEconomy({indexedDB,name,now:()=>now});const initial=await e.read();
  await e.dispatch({type:'ad-begin',id:'backup-check',scene:'net',provider:'platform'});await put('economy',{version:89});e.close();
  await assert.rejects(save.start());assert.equal((await save.diagnostic()).data.economy.version,89);
  await save.restore(await save.prepareRecovery('checkpoint'));
  assert.deepEqual((await save.export()).data.economy,initial.state);await save.start();
});
test('unfinished settings projection after storage failure is durably retried before next startup',async()=>{
  const {save,storage,bag}=await setup(),before=await save.export(),data=structuredClone(before.data);
  data.preferences.music='off';data.preferences.sound='on';
  const file=await backupOf(data);const set=storage.setItem;let blocked=true;
  storage.setItem=(k,v)=>{if(k===PREF_KEYS.sound&&blocked)throw Error('配额不足');set(k,v);};
  await assert.rejects(save.restore(await save.prepare(file)),/配额/);
  blocked=false;await save.start();assert.deepEqual(await save.export(),file);assert.equal(bag.get(PREF_KEYS.sound),'on');
});
test('concurrent progress or settings changes invalidate the pending confirmation; old tab cannot write after restore',async()=>{
  const {save,indexedDB,bag}=await setup(),economy=await openEconomy({indexedDB,name,now:()=>now});
  await economy.read();const file=await save.export();const prepared=await save.prepare(file);
  await economy.dispatch({type:'ad-begin',id:'backup-check',scene:'net',provider:'platform'});await assert.rejects(save.restore(prepared),/确认期间/);
  const again=await save.prepare(file);bag.set(PREF_KEYS.sound,'off');await assert.rejects(save.restore(again),/确认期间/);
  await save.restore(await save.prepare(file));
  await assert.rejects(economy.dispatch({type:'read'}),/其他页面恢复/);
});
test('active checkpoint carries the real frozen queue and can only be restored against the correct installed level',async()=>{
  const source=await setup(),dest=await setup(),pointer={releaseId:1,sha256:'c'.repeat(64)};
  await source.put('published',catalog,'bundled:catalog:'+pointer.sha256);
  const e=await openEconomy({indexedDB:source.indexedDB,name,catalogKey:'bundled:catalog:'+pointer.sha256,bundledRelease:pointer});
  await e.dispatch({type:'begin',id:'session-test',levelId:level.id});
  const backup=await source.save.export();
  assert.deepEqual(backup.data.economy.sessions['session-test'].runtime.queue,level.queue);
  const before=await dest.save.export();await assert.rejects(dest.save.restore(await dest.save.prepare(backup)),/开局资源版本/);
  assert.deepEqual(await dest.save.export(),before);
  await dest.put('published',catalog,'bundled:catalog:'+pointer.sha256);
  await dest.save.restore(await dest.save.prepare(backup));assert.deepEqual(await dest.save.export(),backup);
});
test('metadata migration preserves older data and detects a lost record or unsupported future storage version',async()=>{
  const {db,put,save}=await setup();
  await put('economy',newEconomy(DEFAULT_CONFIG,now));await save.start();
  const diagnostic=await save.diagnostic();
  assert.deepEqual(diagnostic.data.meta,{version:2,hasPlayer:false,hasEconomy:true});
  await new Promise((ok,no)=>{const tx=db.transaction('economy','readwrite');
    tx.objectStore('economy').delete('current');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});
  await assert.rejects(save.start(),/记录缺失/);
  await put('economy',{version:100,hasEconomy:true,hasPlayer:false},SAVE_METADATA);
  await assert.rejects(save.start(),/总版本不支持/);
  assert.equal((await save.diagnostic()).data.meta.version,100);
});
test('damaged preferences and explicit invalid database null remain available for diagnostics',async()=>{
  const {put,save,bag}=await setup();bag.set(PREF_KEYS.tutorial,'bad');
  await assert.rejects(save.start(),/教学/);assert.equal((await save.diagnostic()).data.preferences.tutorial,'bad');
  bag.delete(PREF_KEYS.tutorial);await put('economy',null);
  await assert.rejects(save.start(),/运营记录为空/);
});
