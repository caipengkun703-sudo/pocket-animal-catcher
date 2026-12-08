import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:[
  "export * from './wechat-minigame/src/home-scene'","export * from './wechat-minigame/src/layout'",
  "export * from './wechat-minigame/src/iris'","export * from './wechat-minigame/src/economy-panels'"
].join(';'),resolveDir:process.cwd()},bundle:true,format:'esm',write:false,define:{__WECHAT_DEV_ADS__:'false'}});
const {homeLayout,fitPage,Iris,economyPanel}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const manifest=JSON.parse(await readFile('wechat-minigame/art/rc2/visuals.json'));
for(const [width,height,top,bottom] of [[360,640,68,17],[375,667,72,20],[390,844,92,34],[393,852,99,34],[430,932,104,34]]){
  test('首页实际透明轮廓和安全区 '+width+'×'+height,()=>{
    const f=fitPage({width,height,top,bottom,left:0,right:0});
    const w=360*f.scale,h=f.h*f.scale;
    assert.equal(Object.keys(manifest.animals).length,125);
    for(const [id,biome] of Object.entries(manifest.animals)){
      const g=homeLayout(w,h,id,biome),ink=g.animalInk,s=g.islandInk;
      assert.ok(g.logo.y-g.headerBottom>=12-.01);
      assert.ok(Math.abs(g.logo.w/g.logo.h-1000/262)<.001);
      assert.ok(g.caption-g.nameSize*.65-(s.y+s.h)>=12-.01,id);
      assert.ok(ink.y-g.animal.h*.20>=g.sceneTop-.01,id);
      assert.ok(ink.y+ink.h+g.animal.h*.12<g.caption-g.nameSize*.65,id);
      assert.ok(g.caption+20+8<g.start&&f.y+g.links+g.linkH+4<=height-bottom,id);
    }
  });
}
function clipContext(){
  const log=[];
  return {log,save(){log.push('save');},beginPath(){},arc(x,y,r){log.push([x,y,r]);},clip(){log.push('clip');},restore(){log.push('restore');}};
}
for(const screen of ['exit-confirm','win','rescue','lose','settings','play']){
  test('从 '+screen+' 返回时在首页上层裁剪真实挑战画面',()=>{
    const iris=new Iris(),ctx=clipContext(),home={screen:'home'},previous={screen,modalBase:'play',runtime:{}};
    const paints=[],paint=m=>paints.push(m.screen);
    iris.change(previous,home,100);
    iris.compose(ctx,{width:393,height:852},100,home,()=>true,paint);
    iris.compose(ctx,{width:393,height:852},350,home,()=>true,paint);
    assert.deepEqual(paints,['home','play','home','play']);
    const [a,b]=ctx.log.filter(Array.isArray);
    assert.deepEqual(a.slice(0,2),[196.5,426]);assert.ok(a[2]>Math.hypot(196.5,426));
    assert.ok(Math.abs(a[2]/2-b[2])<.001);
    assert.equal(iris.compose(ctx,{width:393,height:852},600,home,()=>true,paint),false);
    assert.equal(iris.active,false);
  });
}
test('资源准备期间保留来源画面，等待有界且时钟从就绪开始；中断清除引用',()=>{
  const i=new Iris(),home={screen:'home'},target={screen:'play'},v={width:360,height:640},log=[];
  const c=clipContext(),paint=m=>log.push(m.screen);
  i.change(home,target,0);i.compose(c,v,800,target,()=>false,paint);
  assert.deepEqual(log,['home']);i.compose(c,v,1100,target,()=>true,paint);
  i.compose(c,v,1250,target,()=>true,paint);assert.ok(c.log.some(Array.isArray));assert(i.active);
  i.reset();assert.equal(i.compose(c,v,1300,target,()=>true,paint),false);
  i.change(home,target,0);i.compose(c,v,1201,target,()=>false,paint);
  i.compose(c,v,1500,target,()=>false,paint);assert.deepEqual(log.slice(-2),['home','play']);
  assert(!i.compose(c,v,1702,target,()=>false,paint));
  i.change(home,{screen:'energy'},0);assert.equal(i.active,false);
});
test('广告弹窗命中区与视觉同宽居中，实际可入账体力按上限显示',()=>{
  for(const w of [360,375,390,393,430]){
    const h=600,labels=[],targets=[];
    const c=new Proxy({measureText:t=>({width:t.length*14}),fillText:t=>labels.push(t)},{get(t,k){if(k in t)return t[k];if(k==='createLinearGradient')return undefined;return ()=>{};}});
    const energy={enabled:true,value:4,maximum:5,adAmount:2,adUsed:0,adDailyLimit:5,remainingMs:5000};
    const panel={w,h,c,m:{screen:'energy',economy:{energy,rescue:{available:true}}},target:(r,a)=>targets.push({r,a})};
    economyPanel(panel);const [video,later]=targets;
    assert.equal(video.r.w,(w*.95-36)*.75);assert.equal(video.r.h,34);assert.equal(later.r.w,video.r.w);
    assert.equal(video.r.x+video.r.w/2,w/2);assert.ok(labels.some(t=>t.endsWith('补充体力 +1')));
    targets.length=0;panel.m.screen='rescue';economyPanel(panel);
    assert.equal(targets[0].r.w,(Math.min(344,w*.95)-36)*.75);assert.equal(targets[0].r.h,35);
    assert.equal(targets[0].r.x+targets[0].r.w/2,w/2);
    assert.equal(targets[1].r.w,targets[2].r.w);assert.equal(targets[1].r.h,44);
  }
});
