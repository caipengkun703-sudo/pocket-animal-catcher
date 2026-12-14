import {parse,save,folder} from './common.mjs';
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs';
import {replayPath,pressureMetrics} from '../../../packages/analysis/index.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import assert from 'node:assert/strict';
import {readFileSync,copyFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const entries=await readOfficialEntries(),roster=[];
const json=f=>JSON.parse(readFileSync('samples/'+f+'.json','utf8'));
const previous=json('v1210/analysis/roster'),catalog=json('v120/audit/baseline').catalog;
const digest=f=>createHash('sha256').update(readFileSync(f)).digest('hex'),record=[];
assert.equal(entries.length,125);
for(const [i,e] of entries.entries()){
 const {level,proof,animalId,levelId,sortOrder:order,version}=e;
 const {name,category,id:levelRef,animalId:animalRef}=catalog[i];
 const id='R'+String(order).padStart(3,'0');
 assert.equal(i+1,order);assert.equal(levelId,levelRef);assert.equal(animalId,animalRef);
 const old=previous.find(a=>a.animalId===animalId),frozen=!!old;
 assert(await verifyProof(e));
 const {frames}=replayPath(level,proof.path),m=pressureMetrics(frames),info=pixelStats(level);
 const item={id,name,order,category,frozen,version,animalId,levelId,internalOrder:level.order,oldHash:proof.fingerprint,oldPixels:info.total,oldBalls:info.balls,oldSteps:m.steps,pairs:m.doubleSlotChoices,high:m.highPressureRatio};
 roster.push(item);
 if(old){
   assert.equal(old.order,order);assert.equal(old.oldHash,proof.fingerprint);assert.equal(old.name,name);
   const metadata={id,name,order,accepted:old.id};
   for(const kind of ['old','new']){
     const key='v1210/data/'+kind+'/'+old.id, dest='data/'+kind+'/'+id;
     const stats=json(key+'.stats'), level=json(key), proof=json(key+'.proof');
     assert(await verifyProof({level,proof}));assert.equal(level.id,levelId);
     for(const ext of ['.json','.proof.json']){
       const origin='samples/'+key+ext,copy=folder+'/'+dest+ext;
       copyFileSync(origin,copy);
       assert.equal(digest(origin),digest(copy));
     }
     save(dest+'.stats',{...stats,id,category,frozen,historicalSampleId:old.id,source:'Stage2.1'});
     metadata[kind]={fingerprint:proof.fingerprint,levelSha256:digest(folder+'/'+dest+'.json'),proofSha256:digest(folder+'/'+dest+'.proof.json')};
   }
   record.push(metadata);
 }else{
   save('data/old/'+id,level);
   save('data/old/'+id+'.proof',{...proof,frames,ad:false,rescue:false,steps:m.steps,remainingPixels:0,peak:m.allocationPeak});
 }
}
assert.equal(record.length,10);
save('analysis/roster',roster);save('analysis/frozen',record);
console.log(roster.slice(0,8).map(r=>[r.id,r.name,r.pairs,r.oldSteps,r.frozen]));
