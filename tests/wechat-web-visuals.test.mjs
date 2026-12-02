import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const source=await build({stdin:{contents:`export {BoardTexture} from './wechat-minigame/src/board-texture';export {webBattleLayout} from './wechat-minigame/src/web-layout';`,resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {BoardTexture,webBattleLayout}=await import('data:text/javascript;base64,'+Buffer.from(source.outputFiles[0].contents).toString('base64'));
test('新微信棋盘对齐正式网页的实际 DOM 几何，触摸点位于球的中心',()=>{
  const g=webBattleLayout(390,742,5);
  // Captured from the published browser CSS at 390 × 742, rounded by getBoundingClientRect().
  assert.deepEqual(g.boardRim,{x:64,y:82,w:262,h:262});
  assert.deepEqual([g.field.x,g.field.y,g.field.w,Math.round(g.field.h)],[8,46,374,384]);
  const rows=g.queue[2].map(box=>Math.round(box.y));
  for(const [i,pos] of [537,586,635].entries())assert.ok(Math.abs(rows[i]-pos)<=1);
  assert.equal(g.tools[0].h,43);assert.ok(Math.abs(g.tools[0].y-457)<1);
  assert.equal(g.slots.length,5);assert.equal(g.queue.length,4);
});
test('原生棋盘缓存复用纹理，只重绘改变及其新暴露的格子',()=>{
  const calls={fill:0,clear:0,draw:0,factory:0};
  const ctx={fillRect(){calls.fill++},strokeRect(){},clearRect(){calls.clear++}};
  const texture=new BoardTexture((width,height)=>{calls.factory++;return{width,height,getContext:()=>ctx}});
  const output={save(){},restore(){},drawImage(){calls.draw++}};
  const card={levelId:'l',level:{board:{width:2,height:2},palette:['#001122','#88ffaa']}};
  const rect={x:3,y:2,w:40,h:40},origin={x:0,y:0};
  const draw=grid=>texture.paint(output,card,grid,rect,origin,2);
  assert.equal(draw([0,1,0,1]),true);
  for(let i=0;i<60;i++)draw([0,1,0,1]);
  assert.deepEqual(calls,{fill:4,clear:0,draw:61,factory:1});
  draw([0,1,-1,1]);assert.equal(calls.clear,1);assert.equal(calls.fill,5);
  draw([0,1,-1,1]);assert.equal(calls.fill,5);
  assert.equal(new BoardTexture(()=>null).paint(output,card,[0,1,0,1],rect,origin,2),false);
});
