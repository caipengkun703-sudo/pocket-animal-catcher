import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {fingerprint,replayPath} from '../../../packages/analysis/index.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
const at=f=>new URL(f,import.meta.url),read=f=>JSON.parse(readFileSync(at(f),'utf8'));
const hash=f=>createHash('sha256').update(readFileSync(at(f))).digest('hex');
const {selected,catalog}=read('protection.json'),rows=[];
for(const row of selected){
 const id=row.sample,ref=catalog[row.order-1],pair={};
 assert.equal(ref.id,row.levelId);
 assert.equal(ref.animalId,row.animalId);
 assert.equal(ref.category,row.category);
 assert.equal(ref.name,row.name);
 for(const [role,suffix] of [['collection','hd'],['silhouette','shadow']]){
  const digest=hash('../art/'+id+'-'+suffix+'.png');assert.equal(digest,ref.art[role].sourceSHA256);
  pair[role]=digest;
 }
 for(const v of ['old','new']){
  const file='../data/'+v+'/'+id,level=assertLevel(read(file+'.json')),proof=read(file+'.proof.json');
  const art=read('../art/'+id+(v==='old'?'-old':'')+'.json');
  assert.equal(level.id,row.levelId);assert.equal(level.order,row.internalOrder);
  assert.equal(level.name,read('../data/old/'+id+'.json').name);
  assert.equal(art.name,row.name);assert.deepEqual(art.palette,level.palette);
  assert.equal(art.rows.length,level.board.height);
  for(const s of art.rows)assert.equal(s.length,level.board.width);
  assert.deepEqual([...art.rows.join('')].map(k=>k==='.'?-1:Number(k)),level.board.cells);
  assert.equal(level.rules.slotCapacity,5);assert(pixelStats(level).balanced);
  const fp=await fingerprint(level);assert.equal(proof.fingerprint,fp);
  assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false);
  const {frames}=replayPath(level,proof.path);assert.equal(frames.at(-1).status,'win');
  pair[v]={fingerprint:fp,steps:proof.path.length,levelSHA256:hash(file+'.json'),proofSHA256:hash(file+'.proof.json')};
 }
 assert.equal(pair.old.fingerprint,ref.fingerprint);assert.notEqual(pair.new.fingerprint,ref.fingerprint);
 assert.notEqual(pair.new.proofSHA256,pair.old.proofSHA256);
 rows.push({...row,...pair});
}
assert.equal(new Set(rows.map(r=>r.levelId)).size,10);
assert.equal(new Set(rows.map(r=>r.animalId)).size,10);
writeFileSync(at('identity.json'),JSON.stringify(rows,null,2)+'\n');
console.log('10 matching identities, 20 art files, 20 boards and 20 independent replay checks');
