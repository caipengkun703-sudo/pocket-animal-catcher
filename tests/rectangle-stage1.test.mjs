import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rulesForLevel} from '../packages/visible-bonds/index.mjs';
import {validateLevel} from '../packages/visible-bonds/protocol.mjs';
import {verifyProof} from '../packages/operations/model.mjs';
import {confirmRuntime,initialRuntime,assertRuntime} from '../packages/runtime-rescue/index.mjs';
import {packStage,openStage} from '../wechat-minigame/packed-level.mjs';
import {paintLine,floodFill,pointInCanvas,resizeBoard,validateDraftLevel} from '../packages/editor-model/index.js';
import {build} from 'esbuild';
const json=async p=>JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'));
const prefix='campaign/v0300/stage1/',{samples,names}=await json(prefix+'roster.json');
const old=await json('packages/operations/animals.json');
test('zoo roster • 25 new stable numbers, unique display names and IDs',()=>{
  for(const key of ['animalId','displayNumber','name']){
    const values=[...old.animals,...names].map(a=>a[key]);assert.equal(new Set(values).size,125);
  }
});
for(const sample of samples)test('rectangular board • native data, solver proof, packed content • '+sample.name,async()=>{
  const e=await json(prefix+'levels/'+sample.animalId+'.json'),l=e.level;
  assert(validateDraftLevel(l).valid);assert(validateLevel(l).valid);assert(await verifyProof(e));
  assert.deepEqual(openStage(packStage({level:l})).level,l);
  assert.deepEqual(l.board.cells,(await json('assets/zoo-stage1/'+sample.animalId+'/metadata.json')).cells);
  assertRuntime(initialRuntime(l));const broken=structuredClone(l);broken.board.cells.pop();
  assert(!validateLevel(broken).valid);
});
test('zoo review queues keep all four lanes supplied beyond the first visible rows',async()=>{
  for(const {animalId} of samples){
    const {level}=await json(prefix+'levels/'+animalId+'.json');
    const queue=openStage(packStage({level})).level.queue;
    const counts=queue.map(lane=>lane.length);
    assert.equal(counts.length,4);
    assert(Math.min(...counts)>level.rules.visibleRows,animalId);
    assert(Math.max(...counts)-Math.min(...counts)<=1,animalId+' '+counts.join('/'));
  }
});
test('rectangular capture • bottommost first, stable column locks and concurrent ownership',async()=>{
  const {level}=await json(prefix+'levels/animal-zoo-021.json');
  for(const [width,height] of [[22,22],[26,26],[28,28],[32,24],[36,24],[24,32]]){
    const grid=Array(width*height).fill(-1),left=grid.length-width+1,right=grid.length-2;
    grid[left]=grid[left-width]=grid[right]=0;grid[right-width]=grid[right-2*width]=1;
    const r=rulesForLevel({...level,board:{width,height,cells:grid}});
    const make=(id,c,n)=>({id,c,n,ready:true,running:false,serial:id});
    const state={grid:grid.slice(),slots:[make(1,0,2),make(2,0,1),null,null,null],rescueSlots:[make(3,1,2),null]};
    const events=confirmRuntime(r,state);
    assert.deepEqual(events.map(e=>e.pixel),[left,left-width,right,right-width,right-2*width]);
    assert.deepEqual(events.map(e=>e.ballId),[1,1,2,3,3]);
    assert.equal(new Set(events.map(e=>e.pixel)).size,5);
  }
});
test('rectangular editing • tall bottom row, pointer, fill, and crop/resize',()=>{
  const grid=Array(24*32).fill(-1);
  const p=pointInCanvas(239,319,{left:0,top:0,width:240,height:320},24,32);assert.deepEqual(p,{x:23,y:31});
  const cells=paintLine(grid,24,p,p,4);assert.equal(cells.at(-1),4);assert.equal(floodFill(cells,24,{x:0,y:31},2)[0],2);
  const resized=resizeBoard({width:24,height:32,cells},36,32);assert.equal(resized.cells[31*36+23],4);
});
test('rectangular viewport • six screen sizes, slots, queue, and equal cell sides',async()=>{
  const built=await build({stdin:{contents:"export {webBattleLayout} from './wechat-minigame/src/web-layout';export {fitPage} from './wechat-minigame/src/layout';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm'});
  const {webBattleLayout,fitPage}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'));
  for(const [width,height] of [[320,568],[360,640],[375,667],[390,844],[393,852],[430,932]]){
    const f=fitPage({width,height,left:0,right:0,top:65,bottom:18});
    for(const [cols,rows] of [[22,22],[26,26],[28,28],[32,24],[36,24],[24,32]])for(const rescue of [0,2]){
      const l=webBattleLayout(360*f.scale,f.h*f.scale,6,rescue,cols,rows);
      assert(Math.abs(l.board.w/cols-l.board.h/rows)<1e-9);assert(l.board.y+l.board.h<l.zone.y);
      assert(l.queue[3][2].y+l.queue[3][2].h<=f.h*f.scale+1,'clipped queue: '+[width,height,rescue,l.queuePanel.y+l.queuePanel.h,f.h*f.scale]);
    }
  }
});

test('flight origin • renderer starts the bottom-right pixel at the correct cell in both orientations',async()=>{
  const b=await build({entryPoints:['wechat-minigame/src/capture-timeline.ts'],bundle:true,write:false,format:'esm'});
  const {drawCaptureMotion}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
  for(const [width,height] of [[36,24],[24,32]]){
    const moves=[],ctx={save(){},restore(){},beginPath(){},moveTo(x,y){moves.push([x,y]);},arcTo(){},closePath(){},fill(){}};
    const frames={arrivals:[],flights:[{zone:'normal',slot:0,pixel:width*height-1,ballId:7,color:0,t:0}]};
    drawCaptureMotion(ctx,frames,{width,height,board:{x:7,y:11,w:width*8,h:height*8},slots:[{x:42,y:350}]},['#334455'],()=>{});
    assert.deepEqual(moves,[[7+(width-1)*8+2,11+(height-1)*8]]);
  }
});
