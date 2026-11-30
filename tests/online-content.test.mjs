import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { png } from './fixtures/native-png.mjs';
import { canonical } from '../packages/analysis/index.mjs';
import { sha } from '../packages/operations/model.mjs';
import { openEconomy } from '../packages/economy/store.mjs';
import { openRemoteCache, latestKey, manifestKey, levelKey, assetKey, releaseCatalogKey } from '../game/remote-cache.mjs';
import { createRemoteProvider } from '../game/remote-provider.mjs';

const initial=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/level-1.json',import.meta.url)));
delete initial.referenceSolution;
const digest = value => sha(canonical(value));
async function fixture(releaseId=1, name='初版', red=127) {
  const level={...initial,name};
  const bytes=png({raw:[0,red,20,100,255]});
  const hash=await sha(bytes);
  const boardHash=await digest(level);
  const row={levelId:level.id,name,version:releaseId,animalId:'fox',sortOrder:1,sha256:boardHash};
  const refs=Object.fromEntries(['small','medium','large','collection','silhouette'].map(k=>[k,hash]));
  const manifest={releaseId,levels:[row],categories:[{categoryId:'forest',name:'森林',sortOrder:1}],
    animals:[{animalId:'fox',categoryId:'forest',name:'赤狐',sortOrder:1,displayNumber:1,enabled:true,version:1,description:'',assets:refs}],
    assets:[{sha256:hash,width:1,height:1,bytes:bytes.length}]};
  const pointer={releaseId,sha256:await digest(manifest)};
  return {level,row,manifest,pointer,hash,bytes};
}
async function setup() {
  const db=new IDBFactory(), name='test-online';
  const cache=await openRemoteCache(db,name);
  const requests=[], active={release:await fixture(),down:false,corrupt:'',before:null};
  const provider=createRemoteProvider(cache,async (path,options)=>{
    requests.push(path);
    assert.equal(options.credentials,'omit');
    if(active.down)throw Error('模拟断网');
    if(active.before)await active.before(path);
    const r=active.release;
    const response=data=>Response.json({ok:true,data});
    if(path.endsWith('/current'))return response(r.pointer);
    if(path.endsWith('/releases/'+r.pointer.releaseId))return response({...r.pointer,manifest:r.manifest});
    if(path.includes('/assets/'))return new Response(active.corrupt==='png' ? new Uint8Array(r.bytes.length) : r.bytes);
    if(path.includes('/levels/'))return response({...r.row,level:active.corrupt==='board'?{...r.level,name:'被改动'}:r.level});
    throw Error('Unexpected path');
  });
  return {db,name,cache,requests,active,provider};
}
test('installs the complete manifest, board and checked PNG before activating a release',async()=>{
  const {provider,cache,active}=await setup();const result=await provider.current();
  assert.deepEqual(result.pointer,active.release.pointer);
  assert.deepEqual(result.library.entries[0].level,active.release.level);
  assert.deepEqual(new Uint8Array(result.images.get(active.release.hash)),new Uint8Array(active.release.bytes));
  assert.deepEqual(await cache.read(latestKey),result.pointer);cache.close();
});
test('changing only the release reuses verified content hashes; unchanged pointer needs one request',async()=>{
  const {provider,active,requests}=await setup();const first=await provider.current();
  requests.length=0;
  assert.equal((await provider.current(first.pointer)).unchanged,true);
  assert.equal(requests.length,1);
  active.release=await fixture(2,'初版');
  requests.length=0;
  const second=await provider.current(first.pointer);
  assert.equal(second.pointer.releaseId,2);
  assert.equal(requests.filter(x=>x.includes('/assets/')||x.includes('/levels/')).length,0);
});
for(const corrupt of ['board','png']){
  test('incomplete '+corrupt+' update retains prior complete release including after a reload',async()=>{
    const {provider,active,cache,db,name}=await setup();
    const first=await provider.current();
    active.release=await fixture(2,'新版',92);active.corrupt=corrupt;
    const result=await provider.current();
    assert.deepEqual(result.pointer,first.pointer);assert.match(result.warning,/缓存版本 1/);
    assert.equal(await cache.read(manifestKey(2)),undefined);
    assert.equal(await cache.read(assetKey(active.release.hash)),undefined);
    assert.equal(await cache.read(levelKey(active.release.row.sha256)),undefined);
    cache.close();
    const reopened=await openRemoteCache(db,name);
    const restored=await createRemoteProvider(reopened,()=>{throw Error('离线');}).current();
    assert.deepEqual(restored.pointer,first.pointer);reopened.close();
  });
}
test('cold offline launch and corruption of an offline cached board are explicit failures',async()=>{
  const {provider,active,cache}=await setup();active.down=true;
  await assert.rejects(provider.current(),/尚无完整缓存/);
  active.down=false;await provider.current();active.down=true;
  await cache.commit([[levelKey(active.release.row.sha256),{...active.release.level,name:'损坏'}]]);
  await assert.rejects(provider.current(),/关卡完整性/);
});
test('offline restore derives the session catalog from verified bytes after local metadata damage',async()=>{
  const {provider,active,cache}=await setup();
  const original=await provider.current();
  const damaged=structuredClone(original.library);
  damaged.entries[0].animalId='incorrect-animal';
  await cache.commit([[releaseCatalogKey(1),damaged]]);
  active.down=true;
  const fallback=await provider.current();
  assert.deepEqual(fallback.library,original.library);
  assert.deepEqual(await cache.read(releaseCatalogKey(1)),original.library);
  cache.close();
});
test('public projection disallows private proof even with a matching digest',async()=>{
  const {provider,active}=await setup();const r=active.release;
  r.level.referenceSolution={path:[1],scope:'initial-queue-only'};
  r.row.sha256=await digest(r.level);r.pointer.sha256=await digest(r.manifest);
  await assert.rejects(provider.current(),/公开字段/);
});
test('manifest SHA and PNG dimensions are checked against the release pointer',async()=>{
  const {provider,active}=await setup();const r=active.release;r.manifest.assets[0].width=2;
  await assert.rejects(provider.current(),/清单完整性/);
  r.pointer.sha256=await digest(r.manifest);
  await assert.rejects(provider.current(),/素材完整性/);
});
test('old pinned release remains usable offline after promotion and rollback keeps historical identities',async()=>{
  const {provider,active,cache}=await setup();const a=active.release;await provider.current();
  active.release=await fixture(2);const b=await provider.current();active.down=true;
  const pin=await provider.pinned(a.pointer);assert.deepEqual(pin.pointer,a.pointer);
  assert.deepEqual(await cache.read(latestKey),b.pointer);
  active.down=false;active.release=a;assert.deepEqual((await provider.current()).pointer,a.pointer);
  assert.equal((await cache.read(manifestKey(2))).releaseId,2);
});
test('an active session records an immutable release alongside stable level and version',async()=>{
  const {provider,cache,active,db,name}=await setup();const a=await provider.current();
  const economy=await openEconomy({indexedDB:db,name,catalogKey:releaseCatalogKey(1),onlineRelease:a.pointer});
  const begin=await economy.dispatch({type:'begin',id:'fixed-session-01',levelId:initial.id});
  assert.deepEqual(begin.result.session.onlineRelease,a.pointer);
  active.release=await fixture(2,'新版',19);await provider.current();
  const second=await openEconomy({indexedDB:db,name,catalogKey:releaseCatalogKey(2),onlineRelease:active.release.pointer});
  const resumed=await second.dispatch({type:'begin',id:'fixed-session-02',levelId:initial.id});
  assert.equal(resumed.result.session.id,'fixed-session-01');assert.deepEqual(await cache.activeRelease(),a.pointer);
  assert.deepEqual(resumed.result.session.level,a.library.entries[0].level);assert.equal(resumed.result.session.version,1);
  await second.dispatch({type:'finish',sessionId:'fixed-session-01',expectedRevision:0,status:'exited'});
  assert.equal(await cache.activeRelease(),undefined);
  const next=await second.dispatch({type:'begin',id:'fixed-session-03',levelId:initial.id});
  assert.equal(next.result.session.version,2);assert.deepEqual(next.result.session.onlineRelease,active.release.pointer);
  economy.close();second.close();cache.close();
});
