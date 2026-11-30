import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {assertLevel} from '../../packages/level-format/index.js';
import {verifyProof} from '../../packages/operations/model.mjs';
import {canonical} from '../../packages/analysis/index.mjs';
import {assetPath,levelPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';

const root=new URL('../../',import.meta.url);
const read=path=>readFile(new URL(path,root));
const json=async path=>JSON.parse(await read(path));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const base=(await json('public/expert100-v2/release.json')).payload;
const edition=await json('player-dist/'+pointerPath);
const {manifest,sha256}=await json('player-dist/'+manifestPath(edition.releaseId));
assert.equal(sha(canonical(manifest)),sha256);assert.equal(edition.sha256,sha256);
const expected=base.entries.slice().sort((a,b)=>a.sortOrder-b.sortOrder);
assert.equal(expected.length,100);assert.equal(manifest.animals.length,100);const assetCount=manifest.assetProfile==='player-gallery-v1'?200:500;assert.equal(manifest.assets.length,assetCount);
assert.deepEqual(expected.map(e=>e.levelId),manifest.levels.map(e=>e.levelId));
const levels=[];
for(let i=0;i<expected.length;i++){
  const entry=expected[i],row=manifest.levels[i];
  const publicBoard=await json('player-dist/'+levelPath(row.sha256));
  assert.equal(sha(canonical(publicBoard)),row.sha256);assert.equal(row.animalId,entry.animalId);assert.equal(row.version,entry.version);
  const {referenceSolution,...original}=entry.level;
  assert.deepEqual(publicBoard,original);assert.equal(await verifyProof({level:entry.level,proof:entry.proof}),true);
  assertLevel(publicBoard);
  const pixels=Array(6).fill(0),capacity=Array(6).fill(0),balls=publicBoard.queue.flat();
  for(const c of publicBoard.board.cells)if(c>=0)pixels[c]++;
  for(const ball of balls)capacity[ball.c]+=ball.n;
  assert.deepEqual(capacity,pixels);assert.equal(entry.proof.capacity,5);assert.equal(entry.proof.usesTools,false);
  levels.push({protocol:true,colorPixels:pixels,colorCapacity:capacity,staticPairs:balls.filter(b=>b.bond).length/2,
    dynamicThresholds:publicBoard.rules.bondMilestones,animalMatched:true,resourceVerified:true,order:i+1,levelId:entry.levelId,animalId:entry.animalId,levelVersion:entry.version,publicSHA256:row.sha256,
    proofFingerprint:entry.proof.fingerprint,slots:entry.proof.capacity,usesTools:entry.proof.usesTools,steps:entry.proof.path.length,replayed:true});
}
const art=await json('assets/animal-library/manifest.json');
for(const animal of manifest.animals){
  const source=art.animals.find(x=>x.animalId===animal.animalId);
  assert.equal(source.categoryId,animal.categoryId);assert.equal(source.displayNumber,animal.displayNumber);
  for(const [kind,digest] of Object.entries(animal.assets)){
    const bytes=await read('player-dist/'+assetPath(digest));assert.equal(sha(bytes),digest);
    assert.deepEqual(bytes,await read('assets/animal-library/'+source.files[kind]));
  }
}
console.log(JSON.stringify({passed:true,releaseId:edition.releaseId,manifestSHA256:sha256,checkedLevels:levels.length,
  uniqueAnimals:new Set(levels.map(x=>x.animalId)).size,byteIdenticalAnimalImages:assetCount,levels},null,2));
