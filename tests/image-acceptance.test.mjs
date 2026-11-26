import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assertDraft,pixelStats} from '../packages/editor-model/index.js';
import {assertLevel} from '../packages/level-format/index.js';
import {createRules} from '../packages/core/index.js';
import {loadTypeScript} from './load-typescript.mjs';
const {parseImageHeader}=await loadTypeScript('safe-image.ts');
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
for(const [dir,file,format,total] of [['A-fox','fox.png','png',555],['B-rabbit','rabbit.jpg','jpeg',350],['C-parrot','parrot.webp','webp',501]]){
 test('real image sample: '+dir+' has valid source header and consistent exported draft',()=>{
  const path='examples/image-import/'+dir+'/',bytes=readFileSync(new URL('../'+path+file,import.meta.url));
  const header=parseImageHeader(bytes.subarray(0,262144),bytes.length);assert.equal(header.format,format);assert.equal(header.width,1254);assert.equal(header.height,1254);
  const draft=assertDraft(read(path+'converted.draft.json')),stats=pixelStats(draft.level),record=read(path+'statistics.json');
  assert.equal(stats.total,total);assert.equal(record.total,total);assert.deepEqual(stats.colors,record.colors.map(c=>c.pixels));assert.equal(draft.level.palette.length,6);assert.equal(stats.balls,0);
 });
}
test('acceptance 31: exact converted fox pixels, 500–600 pixels, five slots and conserved capacity',()=>{
 const level=assertLevel(read('examples/level-31/level-31.level.json')),draft=assertDraft(read('examples/level-31/level-31.draft.json')),converted=read('examples/image-import/A-fox/converted.draft.json');
 assert.equal(level.order,31);assert.equal(level.board.width,28);assert.equal(level.rules.slotCapacity,5);assert.deepEqual(level,draft.level);assert.deepEqual(level.board,converted.level.board);assert.deepEqual(level.palette,converted.level.palette);
 const stats=pixelStats(level);assert.equal(stats.total,555);assert.ok(stats.total>=500&&stats.total<=600);assert.equal(stats.balanced,true);assert.equal(stats.balls,62);assert.deepEqual(stats.colors,stats.capacity);
});
test('acceptance 31: original generator reproduces exported queue; full solver path replays to win',()=>{
 const level=read('examples/level-31/level-31.level.json'),solution=read('examples/level-31/solution.json'),rules=createRules({size:level.board.width,levelIndex:level.rules.legacyLevelIndex,seed:level.generation.seed,bondMilestones:level.rules.bondMilestones});
 const generated=rules.generate(level.board.cells,level.generation.seed+level.rules.legacyLevelIndex,2);assert.deepEqual(generated.q,level.queue);
 const initial={a:level.board.cells,q:level.queue,ss:[]},proof=rules.solveLevel(initial,{budget:5000,capacity:5,total:555});assert.equal(proof.status,'solved');assert.equal(proof.verified,true);assert.deepEqual(proof.path,solution.path);
 const replay=rules.validateSolution(initial,solution.path,{capacity:5,total:555});assert.equal(replay.valid,true);assert.equal(replay.reason,'win');assert.equal(replay.step,59);assert.equal(replay.state.a.filter(c=>c>=0).length,0);assert.equal(replay.events.length,3);
});
test('all 39 protected files remain byte-identical to V0.23.1',()=>{
 const files=read('docs/protected-v0231-baseline.json');assert.equal(files.length,39);
 for(const f of files)assert.equal(createHash('sha256').update(readFileSync(new URL('../'+f.file,import.meta.url))).digest('hex'),f.baseline_sha256,f.file);
});
