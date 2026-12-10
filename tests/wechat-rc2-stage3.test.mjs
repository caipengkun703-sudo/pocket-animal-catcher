import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
const root='wechat-minigame/';
const bundle=await build({stdin:{contents:["export * from './wechat-minigame/src/iris'","export * from './wechat-minigame/src/rc2-theme'","export * from './wechat-minigame/src/web-layout'","export * from './wechat-minigame/src/home-scene'","export * from './wechat-minigame/src/rc2-actor.mjs'","export * from './wechat-minigame/src/web-paint'"].join(';'),resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {Iris,contrastInk,webBattleLayout,HomeVisit,NativeActor,webBall}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const read=async path=>JSON.parse(await readFile(root+path));
const registry=await read('art/rc2/visuals.json'),levels=await read('generated/runtime-campaign.json');
function ctx(){const ops=[];const c=new Proxy({ops,canvas:{width:780,height:1688}},{get(t,k){if(k in t)return t[k];if(k==='createRadialGradient'||k==='createLinearGradient')return ()=>({addColorStop(){}});return (...a)=>ops.push([k,t.fillStyle,t.globalAlpha,...a]);}});return c;}
test('125 个正式动物只使用真实分类岛，小熊猫与普通动物园动物按正式分类显示',async()=>{
 assert.equal(levels.length,125);assert.equal(Object.keys(registry.animals).length,125);assert.equal(Object.keys(registry.brands).length,5);
 for(const l of levels){assert.equal(registry.animals[l.animalId],l.categoryId);assert.ok(registry.islands[l.categoryId]);}
 assert.deepEqual(Object.values(registry.animals).reduce((counts,k)=>(counts[k]=(counts[k]||0)+1,counts),{}),{domestic:25,forest:25,grassland:25,ocean:25,zoo:25});
 assert.equal(registry.animals[levels.find(l=>l.name==='小熊猫').animalId],'forest');
 for(const path of Object.values(registry.islands)){const bytes=await readFile(root+'art/rc2/textures/'+path.split('/rc2/')[1]);assert.equal(bytes.toString('ascii',8,12),'WEBP');}
});
test('首页在默认赤狐及已拥有动物中循环，重新进入显示赤狐且不增加收藏',()=>{
 const v=new HomeVisit(()=>0);const cards=levels.map((l,i)=>({...l,collected:i===2||i===9}));
 v.enter(cards);assert.equal(v.collected,2);assert.equal(v.featured.animalId,'animal-forest-001');assert.ok(v.cycle(-1));assert.equal(v.featured,cards[9]);v.cycle(1);assert.equal(v.featured.animalId,'animal-forest-001');assert.ok(v.cycle(1));assert.equal(v.featured,cards[2]);
 v.leave();v.enter(cards.map(a=>({...a,collected:false})));assert.equal(v.featured.animalId,'animal-forest-001');assert.equal(v.collected,0);assert.equal(v.cycle(1),false);
});
for(const [id,brand] of Object.entries(registry.brands))test('品牌角色 '+brand.key+' 用正式图层绘制，动画能安全中断',()=>{
 const buffers=[],screen=ctx(),requested=[];const actor=new NativeActor((width,height)=>{const c=ctx();const layer={width,height,getContext:()=>c};buffers.push(layer);return layer;});
 const card={animalId:id,portrait:'business-gallery-original'},box={x:8,y:70,w:220,h:220};
 const lookup=path=>(requested.push(path),{width:512,height:512});
 for(let t=0;t<950;t+=50)actor.render(screen,card,box,t,lookup);
 assert.equal(actor.state,'IDLE');actor.action('PIXEL_STEAL');actor.render(screen,card,box,1000,lookup);
 assert.ok(requested.includes(brand.atlas)&&requested.includes(brand.image));assert.ok(screen.ops.some(o=>o[0]==='drawImage'));
 actor.release('TRANSITION');assert.equal(actor.id,null);assert.ok(buffers.every(b=>b.width===1&&b.height===1));
});
test('普通动物首页使用真实原画，不另行加载品牌图集',()=>{
 const c=ctx(),actor=new NativeActor(),paths=[];actor.render(c,{animalId:'animal-zoo-001',portrait:'owned.webp'},{x:0,y:0,w:64,h:64},0,k=>(paths.push(k),{width:512,height:512}));
 assert.deepEqual(paths,['owned.webp']);assert.ok(c.ops.some(o=>o[0]==='drawImage'));
});
test('圆形转场在同一时钟向两个方向绘制，重复画帧不重启并可安全中断',()=>{
 const c=ctx(),iris=new Iris(),home={screen:'home'},play={screen:'play'},v={width:390,height:844};
 const order=[],paint=s=>order.push(s.screen),ready=()=>true;
 iris.change(home,play,100);assert.ok(iris.active);iris.compose(c,v,100,play,ready,paint);
 iris.compose(c,v,350,play,ready,paint);const a=c.ops.find(o=>o[0]==='arc');assert.ok(Math.abs(a[5]-(Math.hypot(195,422)+2)/2)<.01);
 assert.deepEqual(order.slice(-2),['home','play']);
 iris.change(play,play,470);assert.equal(iris.compose(c,v,600,play,ready,paint),false);
 iris.change({...play,screen:'exit-confirm',runtime:{}},home,900);assert.ok(iris.compose(c,v,1000,home,ready,paint));
 assert.deepEqual(order.slice(-2),['home','play']);iris.reset();assert.equal(iris.compose(c,v,1050,home,ready,paint),false);
});
test('RC2 颜色球数字底盘为原始 RGB，不同明度有可读字色',()=>{
 for(const color of ['#fff5e1','#151c38','#df369a']){
   const c=ctx();webBall(c,20,22,16,color,19);const printed=c.ops.findLast(o=>o[0]==='fillText');assert.ok(printed);assert.equal(printed[1],contrastInk(color));
   const i=c.ops.indexOf(printed);assert.equal(c.ops.slice(0,i).findLast(o=>o[0]==='fill')[1],color);
 }
});
test('六种屏幕上，横竖矩形画布、六普通和两救援槽、12个球位与4个道具安全且无重叠',()=>{
 for(const [w,h] of [[320,470],[360,553],[375,571],[390,742],[393,760],[430,826]])for(const [cols,rows] of [[36,24],[24,32]])for(const slots of [5,6])for(const rescue of [0,2]){
  const g=webBattleLayout(w,h,slots,rescue,cols,rows),points=[...g.slots,...g.rescueSlots];
  assert.ok(Math.abs(g.board.w/cols-g.board.h/rows)<1e-7);assert.equal(points.length,slots+rescue);
  for(let i=1;i<points.length;i++)assert.ok(points[i].x-points[i-1].x>=g.slotRadius*2);
  for(const col of g.queue){assert.equal(col.length,3);assert.ok(col[0].y>points[0].y+g.slotRadius);assert.ok(col[2].y+col[2].h<g.tools[0].y);}
  for(const t of g.tools)assert.ok(t.y+t.h<=h&&t.x>=0&&t.x+t.w<=w);
 }
});
