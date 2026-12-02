import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:['wechat-minigame/src/view.ts'],bundle:true,format:'esm',platform:'neutral',write:false});
const {GameView}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const entries=await Promise.all([1,2,3].map(n=>readFile('campaign/v0251/stage1/levels/00'+n+'.json','utf8').then(JSON.parse)));
const numbers=[1,26,51];
const cards=entries.map((e,i)=>({...e,name:e.name.split(' · ')[1],category:'',description:'',displayNumber:numbers[i],
  portrait:e.animalId+'-collection.png',silhouette:e.animalId+'-silhouette.png',unlocked:i===0,completed:false,collected:false}));
const model={screen:'play',cards,selectedId:cards[0].levelId,runtime:{grid:cards[0].level.board.cells,
  queue:cards[0].level.queue,slots:Array(5).fill(null)},inventory:{undo:3,extra:3,grab:3,net:3},grabMode:false,firstCatch:false,resumable:false,sound:true};
function canvas(){
  const text=[],images=[],rects=[];
  const ctx={save(){},restore(){},clip(){},beginPath(){},moveTo(){},arcTo(){},closePath(){},fill(){},stroke(){},lineTo(){},quadraticCurveTo(){},arc(){},scale(){},translate(){},
    measureText:s=>({width:s.length*13}),fillText:s=>text.push(s),fillRect:(...r)=>rects.push(r),drawImage:image=>images.push(image)};
  return {view:new GameView(ctx,path=>path),text,images,rects};
}
const vp={width:390,height:844,top:90,bottom:34,left:0,right:0};
for(const [width,height,top,bottom] of [[320,568,66,16],[360,640,70,18],[375,667,76,24],[390,844,91,34],[393,852,94,34],[430,932,95,34]]){
  test('微信画布布局及触控 '+width+'×'+height,()=>{
    const {view}=canvas(),area={width,height,top,bottom,left:0,right:0};
    for(const screen of ['home','levels','play','win','lose','album','detail']){
      view.draw({...model,screen},area,0);
      for(const r of view.regions){
        assert.ok(r.x>=-.01&&r.y>=top-.01&&r.x+r.w<=width+.01&&r.y+r.h<=height-bottom+.01,screen+' safe area');
        assert.deepEqual(view.hit(r.x+r.w/2,r.y+r.h/2),r.action,screen+' center');
      }
      if(screen==='play'){
        const targets=view.regions.filter(r=>r.action.type==='pick');
        assert.equal(targets.length,12);
        assert.equal(view.regions.filter(r=>r.action.type==='tool').length,4);
        assert.ok(targets.every(r=>r.w>=41&&r.h>=24));
      }
      assert.equal(view.hit(1,0),null);
    }
  });
}
test('锁定图鉴只请求剪影，展示编号与正式关序相互独立',()=>{
  const {view,images,text}=canvas();
  view.draw({...model,screen:'detail',selectedId:cards[2].animalId},vp,0);
  assert.deepEqual(images,[cards[2].silhouette]);
  assert.ok(text.includes('图鉴 051'));assert.ok(text.includes('通关第 3 关即可收藏'));
  view.draw({...model,screen:'album',cards:cards.map((c,i)=>({...c,collected:i===0}))},vp,0);
  assert.deepEqual(images.slice(1),[cards[0].portrait,cards[1].silhouette,cards[2].silhouette]);
});
test('并行飞行动效采用不同球的已确认坐标，结束及退出时回收，渲染不修改规则状态',()=>{
  const {view,text}=canvas();
  const old=JSON.stringify(model.runtime);
  const events=[{pixel:31,color:0,slot:0,remaining:0,ballId:1},{pixel:32,color:1,slot:1,remaining:0,ballId:2}];
  view.animate(events,1000);
  assert.equal(view.draw(model,vp,1100),true);
  assert.equal(view.draw(model,vp,1600),false);
  view.animate(events,1800);view.resetEffects();
  assert.equal(view.draw(model,vp,1810),false);
  assert.equal(JSON.stringify(model.runtime),old);
  assert.ok(text.every(t=>!t.includes('等待')));
});
test('首次捕捉带登场动画，普通通关只绘制一次',()=>{
  const {view}=canvas();
  assert.equal(view.draw({...model,screen:'win',firstCatch:true},vp,2000),true);
  assert.equal(view.draw({...model,screen:'win',firstCatch:true},vp,2600),false);
  assert.equal(view.draw({...model,screen:'win',firstCatch:false},vp,3000),false);
});
test('像素画的共享色块边缘贴齐物理像素，避免分数缩放漏出底色',()=>{
  const {view,rects}=canvas();
  const viewport={...vp,width:330,top:81,pixelRatio:2.75};
  view.draw(model,viewport,55);
  const scale=viewport.width/360;
  const pageHeight=Math.min(815,(viewport.height-viewport.top-viewport.bottom)/scale);
  const y=viewport.top+(viewport.height-viewport.top-viewport.bottom-pageHeight*scale)/2;
  for(const [x1,y1,w,h] of rects.slice(1)){
    const physical=[x1*scale,(x1+w)*scale,y+y1*scale,y+(y1+h)*scale].map(n=>n*viewport.pixelRatio);
    assert.ok(physical.every(n=>Math.abs(n-Math.round(n))<1e-7));
  }
});
