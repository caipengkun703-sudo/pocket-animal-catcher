import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadTypeScript} from './load-typescript.mjs';
import {createDraft,changeDraft,clone,createHistory,nextOrder,ruleFingerprint,playableLevel,pixelStats} from '../packages/editor-model/index.js';
const {imageLevel}=await loadTypeScript('image-workflow.ts');
const official=JSON.parse(readFileSync(new URL('../levels/level-01.json',import.meta.url),'utf8'));
const result=()=>({cells:[0,1,-1,2],palette:['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#ffff00'],count:3,size:2,name:'图片狐狸',sourceName:'fox.png',targetPixels:{min:0,max:4}});
test('image application preserves official/source bytes and independent draft identity',()=>{
 const copy=clone(official),old=createDraft({level:official,order:31}),before=clone(old),d=createDraft({order:nextOrder([1,2,30,31]),size:2,name:'图片狐狸'});
 d.level=imageLevel(d.level,result());assert.equal(d.level.order,32);assert.notEqual(d.id,old.id);assert.equal(d.level.id,d.id);assert.deepEqual(old,before);assert.deepEqual(official,copy);
});
test('image replacement clears queue and reference proof while keeping gameplay rules',()=>{
 const r=imageLevel(official,result());assert.deepEqual(r.queue,[[],[],[],[]]);assert.equal(r.referenceSolution,undefined);assert.deepEqual(r.rules,official.rules);assert.deepEqual(r.generation,official.generation);assert.equal(pixelStats(r).total,3);
});
test('image apply is one complete history transaction including colors, targets and queue',()=>{
 const d=createDraft({level:official}),before={level:clone(d.level),targetPixels:clone(d.targetPixels),queueBasis:d.queueBasis},next=changeDraft(d,{level:imageLevel(d.level,result()),targetPixels:result().targetPixels,queueBasis:null});
 const after={level:clone(next.level),targetPixels:clone(next.targetPixels),queueBasis:next.queueBasis},h=createHistory();h.push(before,after);
 assert.notEqual(ruleFingerprint(before.level),ruleFingerprint(after.level));assert.deepEqual(h.undo(after),before);assert.equal(h.canUndo,false);assert.deepEqual(h.redo(before),after);assert.equal(h.canRedo,false);
});
test('empty conversion can remain a draft but cannot pass playable export gate',()=>{
 const input=result();input.cells.fill(-1);input.count=0;const d=createDraft({size:2});d.level=imageLevel(d.level,input);d.targetPixels=input.targetPixels;assert.equal(pixelStats(d.level).total,0);assert.throws(()=>playableLevel(d));
});
test('image workflow validates capacity, palette, indices and reported count',()=>{
 for(const patch of [{count:4},{cells:[0,1,2,6]},{size:3},{palette:['#ffffff']},{targetPixels:{min:0,max:5}}])assert.throws(()=>imageLevel(official,{...result(),...patch}));
});
test('conversion payload is cloned so later preview changes cannot mutate saved draft',()=>{
 const input=result(),level=imageLevel(official,input);input.cells[0]=5;input.palette[0]='#abcdef';assert.equal(level.board.cells[0],0);assert.equal(level.palette[0],'#000000');
});
