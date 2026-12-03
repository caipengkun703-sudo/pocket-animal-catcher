import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVisibleEntries,readDiagonalEntries,releaseDigest} from '../scripts/diagonal-bonds/release-entries.mjs';
import {diagonalPlayerFiles} from '../scripts/diagonal-bonds/content.mjs';
import {diagonal,opening,proposals} from '../scripts/diagonal-bonds/rearrange.mjs';
import {inspectPairs} from '../scripts/visible-bonds/rearrange.mjs';
import {activationTrace} from '../scripts/visible-bonds/activation-trace.mjs';
import {importPackage} from '../packages/operations/model.mjs';
import {assertPublicationBonds} from '../packages/visible-bonds/authoring.mjs';
import {manifestPath,levelPath,pointerPath} from '../packages/offline-content/layout.mjs';

test('formal diagonal edition preserves the accepted boards, non-bonded sequences, ball attributes and IDs',async()=>{
  const [before,after]=await Promise.all([readVisibleEntries(),readDiagonalEntries()]);
  assert.equal(after.length,100);
  let originalViolations=0,pairs=0,modifiedLayouts=0;
  const unbound=q=>q.map(col=>col.filter(b=>b.bond===undefined).map(b=>b.id));
  const normalized=l=>({...l,queue:l.queue.flat().sort((a,b)=>a.id-b.id),rules:{...l.rules,bondPolicy:undefined}});
  for(const [i,e] of after.entries()){
    const old=before[i];
    assert.deepEqual([e.levelId,e.animalId,e.sortOrder],[old.levelId,old.animalId,old.sortOrder]);
    assert.deepEqual(normalized(e.level),normalized(old.level));
    assert.deepEqual(unbound(e.level.queue),unbound(old.level.queue));
    const previous=inspectPairs(old.level.queue),next=inspectPairs(e.level.queue);
    originalViolations+=previous.filter(p=>!diagonal(p)).length;
    modifiedLayouts+=Number(JSON.stringify(e.level.queue)!==JSON.stringify(old.level.queue));
    pairs+=next.length;assert.ok(next.every(diagonal));assertPublicationBonds(e.level);
    if(i<3)assert.deepEqual(e,old);
    else{
      assert.equal(e.level.rules.bondPolicy,'visible-diagonal-v1');
      assert.equal(e.previousFingerprint,old.proof.fingerprint);
      assert.equal(e.proof.fingerprint,releaseDigest(e.level));
    }
  }
  assert.equal(pairs,200);assert.equal(originalViolations,176);assert.equal(modifiedLayouts,95);
});

test('formally imported release, public resource fingerprints and independently read source queues match',async()=>{
  const pack=JSON.parse(await readFile(new URL('../public/diagonal-bonds/release.json',import.meta.url)));
  const [library,files,expected]=await Promise.all([importPackage(pack),diagonalPlayerFiles(),readDiagonalEntries()]);
  assert.deepEqual(library.entries,expected);
  const pointer=JSON.parse(files.get(pointerPath)),{manifest}=JSON.parse(files.get(manifestPath(pointer.releaseId)));
  assert.equal(pointer.releaseId,2620102);assert.equal(pointer.sha256,releaseDigest(manifest));
  for(const [i,row] of manifest.levels.entries()){
    assert.equal(row.levelId,expected[i].levelId);assert.equal(row.sha256,expected[i].proof.fingerprint);
    assert.deepEqual(JSON.parse(files.get(levelPath(row.sha256))),expected[i].level);
  }
});

test('production proof frames activate adjacent first/second row diagonals and preserve links after alignment',async()=>{
  const entries=await readDiagonalEntries();let staticCount=0,dynamicCount=0,horizontal=0,canceled=0;
  for(const entry of entries){
    const trace=activationTrace(entry.level,entry.proof.path,(a,b)=>opening({a,b}));
    staticCount+=trace.staticActivated;dynamicCount+=trace.dynamicActivated;
    horizontal+=trace.horizontalAfterActivation.length;canceled+=trace.pendingCanceled.length;
  }
  assert.equal(staticCount+canceled,200);assert.ok(staticCount>0&&dynamicCount>0&&horizontal>0&&canceled>0);
});

test('repair proposals for black bear move existing endpoints deterministically without changing any unbound order',async()=>{
  const old=(await readVisibleEntries())[4],input=structuredClone(old.level.queue);
  const candidates=proposals(input);assert.ok(candidates.length);
  assert.deepEqual(candidates,proposals(input));assert.deepEqual(input,old.level.queue);
  for(const p of candidates){
    assert.ok(inspectPairs(p.queue).every(diagonal));
    for(let col=0;col<4;col++)assert.deepEqual(p.queue[col].filter(b=>b.bond===undefined),input[col].filter(b=>b.bond===undefined));
  }
});
