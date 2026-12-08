import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const source=await build({stdin:{contents:`export {BoardTexture} from './wechat-minigame/src/board-texture';export {webBattleLayout} from './wechat-minigame/src/web-layout';`,resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {BoardTexture,webBattleLayout}=await import('data:text/javascript;base64,'+Buffer.from(source.outputFiles[0].contents).toString('base64'));
test('新微信棋盘遵守RC2验收布局，触摸点位于球的中心',()=>{
  const g=webBattleLayout(390,742,5);
  // RC2 orders the battlefield, slots, queue and tool buttons from top to bottom.
  assert.equal(g.board.w,g.board.h);assert.ok(g.board.w>=330);
  assert.ok(g.boardRim.y+g.boardRim.h<g.zone.y);
  assert.ok(g.zone.y+g.zone.h<g.queue[0][0].y);
  assert.ok(g.queue[2][2].y+g.queue[2][2].h<g.tools[0].y);
  assert.ok(g.tools[0].y+g.tools[0].h<=742);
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
  assert.deepEqual(calls,{fill:12,clear:0,draw:61,factory:1});
  draw([0,1,-1,1]);assert.equal(calls.clear,1);assert.equal(calls.fill,15);
  draw([0,1,-1,1]);assert.equal(calls.fill,15);
  assert.equal(new BoardTexture(()=>null).paint(output,card,[0,1,0,1],rect,origin,2),false);
});
