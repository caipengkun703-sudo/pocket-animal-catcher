import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const {outputFiles}=await build({stdin:{contents:`export * from './wechat-minigame/src/home-scene';export * from './wechat-minigame/src/home-frame-sample';`,resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {HomeVisit,homeLayout,HomeFrameSample}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const cards=[{animalId:'whale',collected:false},{animalId:'animal-domestic-001',collected:false},{animalId:'animal-forest-001',collected:false}];
test('没有正式收藏时展示品牌赤狐，试玩和其他动物不计入进度',()=>{
  const v=new HomeVisit();v.enter(cards);assert.equal(v.featured,cards[2]);assert.equal(v.collected,0);
  v.enter([cards[0]]);assert.equal(v.featured,undefined);assert.equal(v.collected,0);
});
test('每次进入首页先显示品牌赤狐，绘制保留手选结果且不随机抽取',()=>{
  const items=cards.map((c,i)=>({...c,collected:i!==1}));let index=0;const v=new HomeVisit(()=>index++%2?.9:.1);
  v.enter(items);assert.equal(v.featured.animalId,'animal-forest-001');assert(v.cycle(1));assert.equal(v.featured.animalId,'whale');
  for(let i=0;i<100;i++)v.enter(items);
  assert.equal(index,0);assert.equal(v.featured.animalId,'whale');assert.equal(v.collected,2);
  v.leave();v.enter(items);assert.equal(v.featured.animalId,'animal-forest-001');
});
test('互动去重、气泡消失并在离开时清除',()=>{
  const v=new HomeVisit(()=>0);v.enter(cards);assert(v.tap(10));assert(!v.tap(20));
  assert(v.motion(310).jump>.99);assert(v.motion(310).bubble);assert.equal(v.motion(645).jump,0);
  assert.equal(v.motion(1900).bubble,'');assert(v.tap(2000));v.leave();assert(!v.tap(2010));assert.equal(v.motion(2100).bubble,'');
});
test('不同竖屏高度中动物与主次按钮及顶部控件保持分离',()=>{
  for(const [w,h] of [[280,440],[320,505],[360,578],[390,727],[430,802]]){
    const {animal,card,logo,start,btnH,linkH,links}=homeLayout(w,h);
    assert(logo.y>=60);assert(animal.w>45);assert(animal.y>card.y+26);
    assert(animal.y+animal.h<=card.y+card.h-8);assert(start>=card.y+card.h+36);
    assert(links>=start+btnH+8);assert(links+linkH<=h-8);
  }
});
test('性能采样保留上限、排除离开首页或切后台的时间',()=>{
  const samples=new HomeFrameSample();samples.frame(0,1);samples.frame(40,41);
  samples.pause();samples.frame(9000,9001);
  for(let i=1;i<=600;i++)samples.frame(9000+40*i,9001+40*i);
  const report=samples.report();assert.match(report,/512 帧/);assert.match(report,/25.0 帧\/秒/);assert.match(report,/1.0 毫秒/);
});
