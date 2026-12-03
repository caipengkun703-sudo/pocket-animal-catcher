import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seededRandom,context} from '../packages/analysis/index.mjs';
import {validateLevel} from '../packages/level-format/index.js';
import {simulate} from '../scripts/expert/measure.mjs';
import {base,invariant,read,simulatePolicies,targets,SEEDS,derived} from '../scripts/v0251/common.mjs';
import {VISIBLE_BOND_POLICY} from '../packages/visible-bonds/policy.mjs';
import {planner,deal,mutate} from '../scripts/v0251/design.mjs';
import {verifyProof} from '../packages/operations/model.mjs';

test('proposals retain all board, ball, bond and rule fields across legal edits',()=>{
 const entry=base[4],rng=seededRandom(97),seq=planner(entry)(rng,true);
 let level={...entry.level,queue:deal(seq,rng,3,VISIBLE_BOND_POLICY)};
 assert.equal(validateLevel(level).valid,true);
 for(let i=0;i<25;i++){invariant(entry.level,level);level={...level,queue:mutate(level.queue,rng,VISIBLE_BOND_POLICY)};}
 const altered=structuredClone(level);altered.queue.flat()[0].n++;
 assert.throws(()=>invariant(entry.level,altered));
});
test('cached simulation gives identical wins and mean operation counts to the original policies',()=>{
 for(const i of [0,4,99]){
   const level=base[i].level,seed=derived(SEEDS.search,i+1);
   assert.deepEqual(simulatePolicies(level,seed,35),simulate(level,seed,35));
 }
});
test('budget cutoffs and cancellation never publish an unproven candidate',t=>{
 const dir=mkdtempSync(join(tmpdir(),'ac251-search-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const go=(...args)=>spawnSync(process.execPath,['scripts/v0251/optimize.mjs','1','--attempts','1','--budget','1','--out',dir,...args],{encoding:'utf8'});
 const r=go();assert.notEqual(r.status,0);assert.equal(read(join(dir,'001/progress.json')).trace[0].status,'unknown');
 assert.equal(existsSync(join(dir,'001/selected.json')),false);
 const stop=join(dir,'cancel');writeFileSync(stop,'cancel');
 const c=go('--cancel-file',stop);assert.match(c.stderr,/Cancelled/);assert.equal(read(join(dir,'001/progress.json')).attempted,0);
});
test('stage snapshot retains frozen ids, fresh proofs and the original ten independent level files',async()=>{
 const p='campaign/v0251/stage1/',selection=read(p+'selection.json');
 assert.equal(selection.selected.length,10);assert.notEqual(SEEDS.search,SEEDS.holdout);
 for(const {n,fingerprint} of selection.selected){
   const entry=read(p+'levels/'+String(n).padStart(3,'0')+'.json'),old=base[n-1];
   invariant(old.level,entry.level);assert.equal(entry.proof.fingerprint,fingerprint);
   assert.notEqual(fingerprint,old.proof.fingerprint);assert.equal(entry.version,old.version+1);
   assert.equal(entry.animalId,old.animalId);assert.equal(entry.levelId,old.levelId);assert.ok(await verifyProof(entry));
 }
 assert.deepEqual(targets(100),{score:[65,80],rate:[.01,.05]});
 assert.throws(()=>context({...base[0].level,queue:[]}));
});

test('stage exports 100 public JSON boards from binary source buffers with fresh release and no answer fields',async()=>{
 const {stageContentFiles}=await import('../scripts/v0251/player-content.mjs');
 const {levelPath,manifestPath,pointerPath}=await import('../packages/offline-content/layout.mjs');
 const files=await stageContentFiles(),json=path=>JSON.parse(new TextDecoder().decode(files.get(path)));
 const pointer=json(pointerPath),{manifest}=json(manifestPath(pointer.releaseId));
 assert.equal(pointer.releaseId,2);assert.equal(manifest.levels.length,100);assert.equal(files.has(manifestPath(1)),false);
 for(const [i,row] of manifest.levels.entries()){
   const board=json(levelPath(row.sha256));assert.equal(board.id,base[i].levelId);
   assert.ok(!('proof' in board)&&!('referenceSolution' in board));
   if(i>=10)assert.deepEqual(board,base[i].level);
 }
});
