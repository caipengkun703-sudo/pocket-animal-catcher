import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {IDBFactory} from 'fake-indexeddb';
import {png} from './fixtures/native-png.mjs';
import {canonical} from '../packages/analysis/index.mjs';
import {sha} from '../packages/operations/model.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {bundleFileSource,openBundledSnapshot,requiresContentSwitch,stageNextPack} from '../game/bundled-campaign.mjs';
import {openRemoteCache,bundledKeys,onlineKeys} from '../game/remote-cache.mjs';
import {contentReader} from '../game/content-reader.mjs';
const base=new URL('https://offline.test/a/');
const hash=v=>sha(canonical(v));
const board=JSON.parse(await readFile(new URL('../examples/v0236-acceptance/level-1.json',import.meta.url),'utf8'));
delete board.referenceSolution;
async function fixture(name,releaseId=1) {
  const level={...board,name}, levelHash=await hash(level);
  const raw=png({raw:[0,228,90,5,255]}),pngHash=await sha(raw);
  const refs=Object.fromEntries(['small','medium','large','collection','silhouette'].map(k=>[k,pngHash]));
  const manifest={releaseId,categories:[{name:'森林',categoryId:'forest',sortOrder:1}],
    animals:[{name:'狐',animalId:'fox',categoryId:'forest',sortOrder:1,version:1,displayNumber:1,enabled:true,assets:refs}],
    levels:[{name,levelId:level.id,animalId:'fox',version:1,sortOrder:1,sha256:levelHash}],
    assets:[{sha256:pngHash,bytes:raw.length,width:1,height:1}]};
  const pointer={releaseId,sha256:await hash(manifest)};
  const files=new Map([['current.json',pointer],['releases/'+releaseId+'/manifest.json',{...pointer,manifest}],
    ['levels/'+levelHash+'.json',level],['assets/'+pngHash+'.png',raw]]);
  const requests=[];
  const source=bundleFileSource(base,async(url,opts)=>{
    requests.push(url.href);assert.equal(url.origin,base.origin);assert.ok(url.pathname.startsWith(base.pathname+'content/'));assert.equal(opts.credentials,'omit');
    const path=url.pathname.slice((base.pathname+'content/').length),value=files.get(path);
    if(!value)return new Response(null,{status:404});
    return path.endsWith('.png')?new Response(value):Response.json(value);
  });
  return {source,pointer,manifest,levelHash,files,requests};
}
const unreachable={current(){throw Error('offline');},manifest(){throw Error('offline');},image(){throw Error('offline');},board(){throw Error('offline');}};
async function setup(){
  const indexedDB=new IDBFactory(),name='offline';
  const cache=await openRemoteCache(indexedDB,name);
  return {indexedDB,name,cache};
}
test('standalone first installation reads only static files and verifies all assets before opening',async()=>{
  const {cache}=await setup(),pack=await fixture('原始');
  const first=await openBundledSnapshot(cache,pack.source);
  assert.equal(first.library.entries[0].level.name,'原始');assert.equal(first.catalogKey,bundledKeys.catalog(pack.pointer));
  assert.equal(pack.requests.length,4);assert.equal(first.images.size,1);assert.deepEqual(await cache.read(bundledKeys.current),pack.pointer);
  assert.equal(await cache.read(onlineKeys.current),undefined);cache.close();
});
test('installed game recovers complete stored boards and art with every request unavailable',async()=>{
  const {cache}=await setup(),pack=await fixture('原始');
  await openBundledSnapshot(cache,pack.source);
  const result=await openBundledSnapshot(cache,unreachable);
  assert.deepEqual(result.library.entries[0].level,{...board,name:'原始'});assert.equal(result.fromCache,true);assert.equal(result.images.size,1);cache.close();
});
test('invalid replacement with reused release ID preserves the exact previous playable package',async()=>{
  const {cache}=await setup(),old=await fixture('旧'),next=await fixture('新');
  await openBundledSnapshot(cache,old.source);
  next.files.delete('levels/'+next.levelHash+'.json');
  const result=await openBundledSnapshot(cache,next.source);
  assert.equal(result.fromCache,true);assert.deepEqual(result.pointer,old.pointer);assert.equal(await cache.read(bundledKeys.catalog(next.pointer)),undefined);cache.close();
});
test('cold missing package gives an explicit local recovery instruction',async()=>{
  const {cache}=await setup();await assert.rejects(openBundledSnapshot(cache,unreachable),/单机资源/);cache.close();
});
test('new standalone releases with the same numeric edition use separate immutable derived catalogs',async()=>{
  const {cache}=await setup(),old=await fixture('初'),next=await fixture('后');
  const a=await openBundledSnapshot(cache,old.source),b=await openBundledSnapshot(cache,next.source);
  assert.notEqual(a.catalogKey,b.catalogKey);assert.equal((await cache.read(a.catalogKey)).entries[0].level.name,'初');
  assert.equal(b.library.entries[0].level.name,'后');cache.close();
});
for(const scope of ['bundled','online'])test('active '+scope+' challenge resumes with frozen rules on an entirely offline device',async()=>{
  const {cache,indexedDB,name}=await setup(),a=await fixture('旧'),b=await fixture('新',2);
  const keys=scope==='online'?onlineKeys:bundledKeys;
  await contentReader(cache,a.source,keys)(a.pointer,true,true);
  const store=await openEconomy({indexedDB,name,catalogKey:keys.catalog(a.pointer),[scope+'Release']:a.pointer});
  const started=await store.dispatch({type:'begin',id:'session-242',levelId:board.id});
  assert.deepEqual(started.result.session[scope+'Release'],a.pointer);
  const resumed=await openBundledSnapshot(cache,unreachable);
  assert.equal(resumed.historical,true);assert.deepEqual(resumed.pointer,a.pointer);assert.equal(resumed.library.entries[0].level.name,'旧');
  const calls=b.requests.length;await openBundledSnapshot(cache,b.source);assert.equal(b.requests.length,calls);
  await store.dispatch({type:'finish',sessionId:'session-242',expectedRevision:0,status:'exited'});
  const next=await openBundledSnapshot(cache,b.source);assert.deepEqual(next.pointer,b.pointer);assert.equal(next.historical,false);
  store.close();cache.close();
});

test('finishing a resumed challenge offline does not redirect the next play of the same edition',async()=>{
  const {cache}=await setup(),a=await fixture('A');
  await openBundledSnapshot(cache,a.source);
  assert.equal(await requiresContentSwitch(cache,unreachable,a.pointer,bundledKeys.catalog(a.pointer)),false);
  const b=await fixture('B');
  assert.equal(await requiresContentSwitch(cache,b.source,a.pointer,bundledKeys.catalog(a.pointer)),true);
  cache.close();
});
test('same-content online-to-standalone continuation installs a valid local catalog without reloading',async()=>{
  const {cache}=await setup(),a=await fixture('A');
  await contentReader(cache,a.source,onlineKeys)(a.pointer,true,true);
  assert.equal(await requiresContentSwitch(cache,a.source,a.pointer,onlineKeys.catalog(a.pointer)),false);
  assert.deepEqual(await cache.read(bundledKeys.current),a.pointer);
  assert.ok(await cache.read(bundledKeys.catalog(a.pointer)));
  cache.close();
});

test('online-upgrade visit installs the whole standalone edition before declaring offline readiness',async()=>{
  const {cache}=await setup(),a=await fixture('A');
  await contentReader(cache,a.source,onlineKeys)(a.pointer,true,true);
  assert.equal(await stageNextPack(cache,unreachable),false);
  assert.equal(await stageNextPack(cache,a.source),true);
  assert.equal(await requiresContentSwitch(cache,unreachable,a.pointer,onlineKeys.catalog(a.pointer)),false);
  const offline=await openBundledSnapshot(cache,unreachable);
  assert.equal(offline.fromCache,true);
  cache.close();
});
