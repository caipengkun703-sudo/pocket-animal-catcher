import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
import {indexedDB} from 'fake-indexeddb';
import {emptyLibrary,createEntry,replaceFromDraft,validateAssets} from '../packages/operations/model.mjs';
import {openOperations} from '../packages/operations/store.mjs';
import {createDraft,importAsDraft,changeDraft,createHistory} from '../packages/editor-model/index.js';
import {openDraftStore} from '../packages/draft-storage/index.js';

const server=await createServer({configFile:false,logLevel:'silent',server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
after(()=>server.close());
const {artworkPath,catalogAnimals,filterCatalog,importLibraryPixels}=await server.ssrLoadModule('/editor/src/library-catalog.ts');
const {restorePixels}=await server.ssrLoadModule('/editor/src/native-pixels.ts');
const {withAtlas}=await server.ssrLoadModule('/editor/src/library-atlas.ts');
const file=async path=>readFile(new URL('../'+path,import.meta.url));
const manifest=JSON.parse(await file('assets/animal-library/manifest.json'));
const oracle=JSON.parse(await file('docs/acceptance-v0237.2/library-rgba-sha256.json'));
const catalog=()=>catalogAnimals(manifest.animals,emptyLibrary(),emptyLibrary());
const base=JSON.parse(await file('levels/level-01.json'));
test('library IDs join all 100 seed animals including category and original number',()=>{
 const rows=catalog();assert.equal(rows.length,100);
 for(const row of rows)for(const k of ['animalId','name','categoryId','displayNumber'])assert.equal(row.art[k],row.animal[k]);
 assert.deepEqual([...new Set(rows.map(r=>r.art.categoryId))].map(c=>rows.filter(r=>r.art.categoryId===c).length),[25,25,25,25]);
});
test('library joins the live data by stable ID after catalog metadata edits',()=>{
 const lib=emptyLibrary(),a=lib.animals[0];a.name='新名字';a.displayNumber=201;a.categoryId='forest';
 const rows=catalogAnimals(manifest.animals,lib,emptyLibrary()),found=filterCatalog(rows,'forest','201',false);
 assert.equal(found.length,1);assert.equal(found[0].animal.name,'新名字');assert.equal(found[0].art.directory,'domestic/animal-domestic-001');
});
test('library searches padded and unpadded numbers, # prefix, names and categories',()=>{
 const rows=catalog();for(const q of ['1','#001',' 001 '])assert.equal(filterCatalog(rows,'',q,false)[0].animal.displayNumber,1);
 assert.deepEqual(filterCatalog(rows,'domestic','小猪',false).map(r=>r.animal.name),['小猪']);
 assert.deepEqual(filterCatalog(rows,'forest','小猪',false),[]);
});
test('unmade filter accounts for working, archived and published-only records independently of drafts',()=>{
 const lib=emptyLibrary(),published=emptyLibrary();
 const ids=lib.animals.slice(0,3).map(a=>a.animalId);
 lib.entries.push({...createEntry(lib,base),animalId:ids[0],archived:true});published.entries.push({...createEntry(published,base),animalId:ids[1]});
 const rows=catalogAnimals(manifest.animals,lib,published);assert.equal(filterCatalog(rows,'','',true).length,98);
 assert.deepEqual(rows.slice(0,3).map(r=>[r.working,r.published]),[[1,0],[0,1],[0,0]]);
});
test('mixed IDs, duplicate manifest IDs or paths outside the animal directory are rejected',()=>{
 const e=manifest.animals[0];assert.throws(()=>catalogAnimals([e,e],emptyLibrary(),emptyLibrary()),/重复/);
 for(const path of ['../small.png',manifest.animals[1].files.small,'https://example.org/small.png'])
  assert.throws(()=>artworkPath({...e,files:{...e.files,small:path}},'small'),/路径/);
});
for(const spec of ['small','medium','large'])test('library import '+spec+' matches all 100 independent positional RGBA hashes',async()=>{
 for(const e of manifest.animals){
  const {board,diff,minimum}=await importLibraryPixels(await file(artworkPath(e,spec).slice(1)),spec);
  const hash=createHash('sha256').update(restorePixels(board).rgba).digest('hex');
  assert.equal(hash,oracle[e.files[spec]],e.animalId);assert.equal(diff.difference,0);assert.ok(minimum>=20);
 }
});
test('wrong variant and damaged material cannot be applied',async()=>{
 const bytes=await file(artworkPath(manifest.animals[0],'small').slice(1));
 await assert.rejects(importLibraryPixels(bytes,'medium'),/尺寸/);
 await assert.rejects(importLibraryPixels(bytes.subarray(0,80),'small'));
});
test('draft association survives backup import, IndexedDB, undo and redo without extending the level protocol',async()=>{
 const animalId=manifest.animals[0].animalId,before=createDraft(),after=changeDraft(before,{animalId});
 const history=createHistory();history.push(before,after);assert.equal(history.undo(after).animalId,undefined);assert.equal(history.redo(before).animalId,animalId);
 const copy=importAsDraft(after,[31]);assert.equal(copy.animalId,animalId);assert.notEqual(copy.id,after.id);assert.ok(!('animalId' in copy.level));
 const store=await openDraftStore({indexedDB,name:crypto.randomUUID()});
 try{await store.save(copy,null);assert.equal((await store.get(copy.id)).draft.animalId,animalId);}finally{store.close();}
 assert.throws(()=>changeDraft(before,{animalId:{}}),/动物 ID/);
});
test('manual promotion carries the association, keeps entry disabled and rejects unknown ID',async()=>{
 const w=emptyLibrary(),id=w.animals[0].animalId;
 const entry=createEntry(w,base,{fromDraft:true,animalId:id});assert.equal(entry.animalId,id);assert.equal(entry.enabled,false);assert.deepEqual(w.entries,[]);
 assert.throws(()=>createEntry(w,base,{animalId:'absent'}));assert.equal(createEntry(w,base).animalId,null);
 const newer=createDraft({level:base,animalId:w.animals[1].animalId});
 assert.equal((await replaceFromDraft(entry,newer)).animalId,newer.animalId);
 assert.equal((await replaceFromDraft(entry,createDraft({level:base}))).animalId,id);
});
test('paired atlas replaces exactly one animal atomically and stale revisions cannot replace newer work',async()=>{
 const id=manifest.animals[0].animalId,assets=[];
 for(const k of ['collection','silhouette']){
  const bytes=await file(artworkPath(manifest.animals[0],k).slice(1)),sha256=createHash('sha256').update(bytes).digest('hex');
  assets.push({sha256,assetId:'asset-'+sha256,dataUrl:'data:image/png;base64,'+bytes.toString('base64')});
 }
 const store=await openOperations({indexedDB,name:crypto.randomUUID()});
 try{
  const old=await store.readWorkspace(),next=withAtlas(old,id,{image:assets[0],silhouette:assets[1]});await validateAssets(next);
  assert.equal(old.animals[0].image,null);await store.saveWorkspace(next,old.revision);
  await assert.rejects(store.saveWorkspace(old,old.revision),/其他页面/);
  const saved=await store.readWorkspace();assert.equal(saved.animals[0].image,assets[0].assetId);assert.equal(saved.animals[0].silhouette.assetId,assets[1].assetId);
  assert.deepEqual(saved.animals.slice(1),old.animals.slice(1));assert.deepEqual(saved.entries,[]);
  assert.deepEqual(await store.readPublished(),emptyLibrary());
 }finally{store.close();}
});
