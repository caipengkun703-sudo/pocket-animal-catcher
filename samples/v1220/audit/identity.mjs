import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {fingerprint,replayPath} from '../../../packages/analysis/index.mjs';
import {adoptVisibleBonds,assertPublicationBonds,assertPresetQueue} from '../../../packages/visible-bonds/authoring.mjs';
import {importAsDraft,playableLevel,pixelStats} from '../../../packages/editor-model/index.js';
const at=f=>new URL(f,import.meta.url),read=f=>JSON.parse(readFileSync(at(f),'utf8'));
const hash=f=>createHash('sha256').update(readFileSync(at(f))).digest('hex');
const {selected,catalog,frozen}=read('protection.json'),rows=[];
const occupiedOrders=selected.map(v=>v.internalOrder),editorImports=[];
const max=Number(process.argv[2]??125);assert(max>0&&max<=125);
for(const row of selected.slice(0,max)){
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
  assert.equal(frames.at(-1).remainingPixels,0);
  assert.equal(proof.steps,proof.path.length);
  assert.equal(proof.peak,Math.max(...frames.map(f=>f.pressure.allocationOccupancy)));
  assert(proof.peak<=5);assert.equal(proof.ad,false);assert.equal(proof.rescue,false);
  assert.deepEqual(proof.frames,JSON.parse(JSON.stringify(frames)),id+' '+v+' full frame replay');
  const {colors,total,balls}=pixelStats(level);
  assert(colors.every(n=>n>0));assert.equal(new Set(level.palette).size,6);
  if(v==='new'){
    assertPublicationBonds(level);
    assert(readFileSync(at(file+'.json')).length<2*1024*1024);
    const imported=importAsDraft(level,occupiedOrders,{id:'draft-test-'+id});
    assertPresetQueue(imported.level.queue);
    imported.level=adoptVisibleBonds(imported.level);
    const draft=playableLevel(imported);
    assert(!occupiedOrders.includes(draft.order));occupiedOrders.push(draft.order);
    assert.equal(imported.source.id,row.levelId);assert.equal(imported.source.order,row.internalOrder);
    for(const k of ['name','board','palette','queue','rules','generation'])assert.deepEqual(draft[k],adoptVisibleBonds(level)[k],id+' '+k);
    assert.deepEqual(replayPath(draft,proof.path).frames,frames,id+' editor full frame replay');
    editorImports.push({id,file:file+'.json',importSha256:hash(file+'.json'),source:imported.source,draftOrder:draft.order,policy:draft.rules.bondPolicy,fullReplayMatches:true,steps:proof.steps});
  }
  pair[v]={width:level.board.width,height:level.board.height,colors,total,balls,peak:proof.peak,fingerprint:fp,steps:proof.path.length,levelSHA256:hash(file+'.json'),proofSHA256:hash(file+'.proof.json')};
 }
 assert.equal(pair.old.fingerprint,ref.fingerprint);assert.notEqual(pair.new.fingerprint,ref.fingerprint);
 assert.notEqual(pair.new.proofSHA256,pair.old.proofSHA256);
 if(row.frozen){const f=frozen.find(f=>f.id===id);assert.equal(pair.new.levelSHA256,f.levelSha256);assert.equal(pair.new.proofSHA256,f.proofSha256);assert.equal(pair.new.fingerprint,f.fingerprint)}
 rows.push({...row,...pair});
}
assert.equal(new Set(rows.map(r=>r.levelId)).size,max);
assert.equal(new Set(rows.map(r=>r.animalId)).size,max);
assert.equal(editorImports.length,max);
if(max===125){
 writeFileSync(at('identity.json'),JSON.stringify(rows,null,2)+'\n');
 writeFileSync(at('editor-api.json'),JSON.stringify(editorImports,null,2)+'\n');
}
console.log({identities:rows.length,replays:rows.length*2,imports:editorImports.length,originalSteps:rows.reduce((n,r)=>n+r.old.steps,0),newSteps:rows.reduce((n,r)=>n+r.new.steps,0)});
