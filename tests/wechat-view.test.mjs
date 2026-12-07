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
  const text=[],images=[],rects=[],strokes=[],surfaces=[],imageBounds=[];let points=[],corners=[];
  const ctx={save(){},restore(){},clip(){},beginPath(){points=[];corners=[];},moveTo(x,y){points.push([x,y]);},
    arcTo(x,y){corners.push([x,y]);},closePath(){},fill(){
      if(corners.length===4)surfaces.push({fill:this.fillStyle,left:corners[2][0],right:corners[0][0],top:corners[0][1],bottom:corners[1][1]});
    },
    stroke(){strokes.push({color:this.strokeStyle,width:this.lineWidth,points:[...points]});},lineTo(x,y){points.push([x,y]);},quadraticCurveTo(){},arc(){},scale(){},translate(){},
    measureText:s=>({width:s.length*13}),fillText:s=>text.push(s),fillRect:(...r)=>rects.push(r),drawImage(image,x,y,w,h){images.push(image);imageBounds.push({x,y,w,h});}};
  return {view:new GameView(ctx,path=>path),text,images,rects,strokes,surfaces,imageBounds};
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
        assert.deepEqual(view.regions.filter(r=>r.action.type==='tool').map(r=>r.action.tool),['extra','grab','net']);
        // A fresh board has no history; check the bounds and hit boxes for all four
        // controls separately when the running game allows every action.
        view.draw({...model,screen,toolEnabled:()=>true},area,0);
        const four=view.regions.filter(r=>r.action.type==='tool');
        assert.equal(four.length,4);
        for(const r of four){
          assert.ok(r.x>=0&&r.x+r.w<=width+.01&&r.y>=top-.01&&r.y+r.h<=height-bottom+.01);
          assert.deepEqual(view.hit(r.x+r.w/2,r.y+r.h/2),r.action);
        }
        assert.ok(targets.every(r=>r.w>=41&&r.h>=24));
      }
      assert.equal(view.hit(1,0),null);
    }
  });
}
test('微信首页画框紧随立绘收边，开始及继续按钮通栏，下方两入口并排',()=>{
  for(const [width,height,top,bottom] of [[320,568,66,16],[390,844,91,34],[430,932,95,34]]){
    for(const resumable of [false,true]){
      const {view,surfaces,images,imageBounds}=canvas();
      const owned={...cards[1],collected:true};
      view.draw({...model,screen:'home',cards:[cards[0],owned],lastAnimalId:owned.animalId,
        resumable,resumeLevelId:cards[0].levelId},{width,height,top,bottom,left:0,right:0},0);
      const frame=surfaces.find(r=>r.fill==='#fffdf2'),primary=surfaces.find(r=>r.fill==='#70bf89');
      const art=imageBounds[images.indexOf(owned.portrait)];
      assert.deepEqual(images,['assets/ui/home-meadow.jpg',owned.portrait]);
      assert.ok(art.y>frame.top&&art.x>=frame.left&&art.x+art.w<=frame.right);
      assert.ok(frame.bottom-art.y-art.h>=8&&frame.bottom-art.y-art.h<=20);
      assert.ok(primary.top-frame.bottom>=40&&primary.top-frame.bottom<=50);
      assert.ok(Math.abs(primary.left-frame.left)<2&&Math.abs(primary.right-frame.right)<2);
      const targets=view.regions.slice(-3),[start,levels,album]=targets;
      assert.deepEqual(targets.map(r=>r.action.type),[resumable?'resume':'start','levels','album']);
      assert.ok(levels.y>start.y+start.h&&levels.y===album.y);
      assert.equal(levels.w,album.w);assert.equal(levels.h,album.h);
      assert.ok(album.x>levels.x+levels.w);assert.equal(levels.x,start.x);
      assert.ok(Math.abs(album.x+album.w-start.x-start.w)<1e-6);
    }
  }
});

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

test('百关列表只命中可见卡片，滑到末尾及定位当前关均可操作',()=>{
  const {view}=canvas();
  const many=Array.from({length:100},(_,n)=>({...cards[0],levelId:'level-'+n,animalId:'animal-'+n,
    unlocked:n<=74,completed:n<74,collected:n<74,level:{...cards[0].level,order:n+1}}));
  const state={...model,screen:'levels',cards:many};
  view.draw(state,vp,0);
  const visible=()=>view.regions.filter(r=>r.action.type==='start');
  assert.ok(visible().length<25);
  assert.ok(visible().some(r=>r.action.levelId==='level-74'));
  assert.ok(view.scrollBy(100000));view.draw(state,vp,0);
  assert.ok(visible().some(r=>r.action.levelId==='level-99'));
  assert.equal(view.scrollBy(800),false);
  for(const r of visible())assert.deepEqual(view.hit(r.x+r.w/2,r.y+r.h/2),r.action);
  view.locateCurrent();view.draw(state,vp,0);
  assert.ok(visible().some(r=>r.action.levelId==='level-74'));
  assert.ok(view.scrollBy(-100000));view.draw(state,vp,0);
  assert.equal(visible()[0].action.levelId,'level-0');
});

test('百种图鉴按需读取可见图片，滚动不改收藏',()=>{
  const {view,images}=canvas();
  const many=Array.from({length:100},(_,i)=>({...cards[i%3],animalId:'animal-'+i,silhouette:'shadow-'+i,portrait:'portrait-'+i,collected:i===99}));
  const state={...model,screen:'album',cards:many};
  view.draw(state,vp,0);assert.ok(images.length<24);assert.ok(!images.includes('portrait-99'));
  view.scrollBy(100000);view.draw(state,vp,50);assert.ok(images.includes('portrait-99'));
  assert.equal(many.filter(a=>a.collected).length,1);
});

test('两个已选球飞入槽位并同时开合，在重玩时清除所有旧呈现任务',()=>{
  const {view}=canvas();
  const first=model.runtime.queue[0][0],second=model.runtime.queue[1][0];
  const waiting={...model.runtime,queue:model.runtime.queue.map((c,i)=>i<2?c.slice(1):c),slots:[first,second,null,null,null]};
  view.animatePick(model.runtime,waiting,[],555);
  assert.equal(view.draw({...model,runtime:waiting},vp,585),true);
  assert.equal(view.draw({...model,runtime:waiting},vp,800),true); // Web queue refill is still running at 245 ms.
  assert.equal(view.draw({...model,runtime:waiting},vp,815),false);
  view.animatePick(model.runtime,waiting,[{pixel:32,color:first.c,slot:0,remaining:0,ballId:first.id}],900);
  view.resetEffects();assert.equal(view.draw({...model,runtime:waiting},vp,901),false);
});

test('结算遮罩仅保留弹窗的触摸命中区',()=>{
  const {view,text}=canvas();view.draw({...model,screen:'win'},vp,0);
  assert.deepEqual(view.regions.map(r=>r.action.type),['next','retry','home']);
  view.draw({...model,screen:'lose'},vp,0);
  assert.deepEqual(view.regions.map(r=>r.action.type),['retry','home']);
  assert.deepEqual(text.slice(-2),['重新挑战','返回首页']);
  assert.ok(text.includes('捕捉槽位已满。'));
  const [retry,home]=view.regions;
  assert.equal(retry.y,home.y);assert.equal(retry.h,home.h);assert.equal(retry.w,home.w);
  assert.ok(home.x>retry.x+retry.w);assert.ok(Math.abs((retry.x+home.x+home.w)/2-vp.width/2)<1e-6);
});

test('绑定折线连接真实可见球的 ID，伙伴位于第四排时不伪造连线',()=>{
  const {view,strokes}=canvas(),r=structuredClone(model.runtime);
  const a=r.queue[0][0],b=r.queue[2][1];a.bond=b.id;b.bond=a.id;
  view.draw({...model,runtime:r},vp,0);
  const links=()=>strokes.filter(s=>s.color==='#855020'&&s.width===2.5&&s.points.length===4);
  assert.equal(links().length,1);
  const [start,,,end]=links()[0].points;
  assert.ok((end[0]-start[0])*(end[1]-start[1])>0);
  [r.queue[2][1],r.queue[2][3]]=[r.queue[2][3],r.queue[2][1]];
  strokes.length=0;view.draw({...model,runtime:r},vp,1);
  assert.equal(links().length,0);
});
