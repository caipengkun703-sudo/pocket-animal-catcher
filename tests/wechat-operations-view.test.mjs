import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {DEFAULT_CONFIG, rewardText} from '../packages/economy/config.mjs';
import {readFile} from 'node:fs/promises';

async function source(filename){
  const {outputFiles}=await build({entryPoints:['wechat-minigame/src/'+filename],bundle:true,write:false,format:'esm',platform:'neutral',define:{__WECHAT_DEV_ADS__:'true'}});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
}
const {GameView}=await source('view.ts'),{NetMotion}=await source('net-motion.ts');
const entry=JSON.parse(await readFile('campaign/v0251/stage1/levels/001.json','utf8'));
const card={...entry,name:'小鸡',description:'家养动物资料',category:'家养动物',categoryId:'domestic',displayNumber:1,
  portrait:'art.webp',silhouette:'shadow.webp',collected:false,completed:false,unlocked:true};
const categories=['家养动物','森林动物','草原动物','海洋动物'];
// Interleave the four categories as the real campaign does, independently of gallery display numbers.
const cards=Array.from({length:100},(_,i)=>{
  const g=i%4,n=Math.floor(i/4);return {...card,category:categories[g],categoryId:'group-'+g,animalId:'animal-'+i,
    levelId:'level-'+i,displayNumber:g*25+n+1,collected:n<5,
    portrait:'full-'+i,silhouette:'shadow-'+i,level:{...card.level,order:i+1}};
});
const milestones=categories.flatMap((name,g)=>DEFAULT_CONFIG.milestones.map(({count,reward})=>({
  id:'group-'+g+'-'+count,categoryId:'group-'+g,name,count,collected:5,reward:rewardText(reward),status:count===5?'available':'locked'
})));
const economy={energy:{enabled:true,value:2,maximum:5,remainingMs:76000,adAmount:2,adDailyLimit:5,adUsed:1},
  signIn:{count:0,claimedToday:false,rewards:DEFAULT_CONFIG.signIn.map(rewardText)},milestones,
  rescue:{used:0,limit:1,chargeable:true,available:true,reason:''},simulatedAds:true};
const model={cards,selectedId:cards[0].levelId,runtime:{grid:card.level.board.cells,queue:card.level.queue,
  slots:Array(5).fill(null),rescueSlots:[null,null]},inventory:{...DEFAULT_CONFIG.initialTools},economy,
  firstCatch:false,resumable:false,sound:true,music:true,grabMode:false};
const vp={width:390,height:844,top:88,bottom:34,left:0,right:0,pixelRatio:2};
function mounted(){
  const labels=[],images=[];
  const ctx=new Proxy({measureText:s=>({width:[...s].reduce((n,c)=>n+(c.charCodeAt(0)>127?13:7),0)}),
    fillText:t=>labels.push(t),drawImage:p=>images.push(p),canvas:{width:780,height:1688}},{
    get(target,k){if(k in target)return target[k];if(['createRadialGradient','createLinearGradient'].includes(k))return undefined;return ()=>{};}
  });
  const view=new GameView(ctx,path=>path);
  return {view,labels,images,draw(screen,extra={},area=vp,now=1000){
    labels.length=0;images.length=0;view.draw({...model,screen,...extra},area,now);return view.regions.map(r=>r.action);
  }};
}
for(const [width,height,top,bottom] of [[320,568,66,16],[390,844,88,34]]){
  test('运营弹窗命中范围限定在可见安全区域 '+width,()=>{
    const {view,draw}=mounted();
    for(const screen of ['home','album','detail','settings','rules','energy','play','rewards','rescue','advert','exit-confirm']){
      draw(screen,{toolEnabled:()=>true,adReturn:'rescue',adState:'playing',adReady:true},{width,height,top,bottom,left:0,right:0});
      for(const r of view.regions){
        assert.ok(r.x>=0&&r.x+r.w<=width+.01&&r.y>=top-.01&&r.y+r.h<=height-bottom+.01,screen);
        assert.deepEqual(view.hit(r.x+r.w/2,r.y+r.h/2),r.action,screen+' overlapping control');
      }
    }
  });
}
test('玩法说明保留六条原文，仅居中关闭可点击，原两侧热区均失效',()=>{
  const expected=['玩法说明','三行四列：从每列最上方选择捕捉球。','按颜色捕捉：球的数字表示剩余容量。',
    '同色像素从暴露的外层飞入对应的球。','五个槽位：未装满的球会留在槽中。',
    '绑定球须双双露出，并有两个空槽。','捕捉完所有像素，即可收集对应动物。','关闭'];
  const {view,draw,labels}=mounted();
  for(const [width,height,top,bottom] of [[320,568,66,16],[360,640,66,16],[390,844,88,34],[430,932,92,34]]){
    const area={width,height,top,bottom,left:0,right:0};
    draw('home',{},area);
    assert.deepEqual(draw('rules',{modalBase:'home'},area),[{type:'back'}]);
    assert.deepEqual(labels.slice(labels.indexOf('玩法说明')),expected);
    const [close]=view.regions,midY=close.y+close.h/2;
    assert.ok(Math.abs(close.x+close.w/2-width/2)<.01);
    assert.deepEqual(view.hit(width/2,midY),{type:'back'});
    for(const dx of [-52,52])assert.equal(view.hit(width/2+dx,midY),null);
  }
});
test('图鉴独立于关卡顺序，按编号展示，切换分类后只展示本分类立绘与剪影',()=>{
  const {view,labels,images,draw}=mounted();
  const all=draw('album');
  assert.equal(all.filter(a=>a.type==='category').length,4);
  assert.deepEqual(all.filter(a=>a.type==='detail').slice(0,3).map(a=>a.animalId),['animal-0','animal-4','animal-8']);
  assert.ok(labels.includes('森林动物'));assert.ok(labels.includes('已捕捉 5 / 25'));
  assert.ok(all.some(a=>a.type==='rewards'));
  view.scrollBy(10000);
  const forest=draw('album',{categoryId:'group-1'}).filter(a=>a.type==='detail');
  assert.ok(forest.length>3&&forest.every(a=>Number(a.animalId.split('-')[1])%4===1));
  assert.equal(forest[0].animalId,'animal-1');assert.ok(images.includes('full-1'));
  view.scrollBy(10000);draw('album',{categoryId:'group-1'});assert.ok(images.includes('shadow-97'));
});
test('图鉴详情只允许关闭，首次解锁可继续和回首页',()=>{
  const {draw,labels,images}=mounted();
  assert.deepEqual(draw('detail',{selectedId:'animal-99'}),[{type:'album'}]);
  assert.equal(images.at(-1),'shadow-99');assert.ok(labels.includes('100 · 小鸡'));
  assert.deepEqual(draw('win',{firstCatch:true}),[{type:'next'},{type:'home'}]);
  assert.ok(images.includes('full-0'));assert.ok(labels.includes('已加入动物图鉴'));
});
test('首页和补充对话框使用当前体力与倒计时，已满或今日用尽时没有领奖命中区',()=>{
  const {draw,labels}=mounted();
  assert.ok(draw('home').some(a=>a.type==='energy'));assert.ok(labels.includes('1:16 后恢复 1 点'));
  assert.ok(draw('energy').some(a=>a.scene==='energy'));
  for(const state of [{value:5},{adUsed:5},{enabled:false}]){
    const a=draw('energy',{economy:{...economy,energy:{...economy.energy,...state}}});
    assert.ok(!a.some(a=>a.scene==='energy'));
  }
});
test('四种局内道具在同一按钮按库存切换使用或自愿视频动作，禁用时没有广告热区',()=>{
  const {draw,labels}=mounted(),empty={undo:0,extra:0,grab:0,net:0};
  for(const tool of Object.keys(empty)){
    const enabled=t=>t===tool;
    const select=(inventory)=>draw('play',{inventory,toolEnabled:enabled}).filter(a=>a.type==='tool');
    assert.deepEqual(select(empty),[{type:'tool',tool,watch:true}]);
    assert.equal(labels.filter(t=>t==='看视频').length,4);
    assert.ok(!labels.some(t=>t.startsWith('获取')||t==='库存 0'));
    assert.deepEqual(select({...empty,[tool]:1}),[{type:'tool',tool}]);
    assert.ok(labels.includes('库存 1'));
  }
});
test('首页和挑战没有签到或背包入口；图鉴奖励仍按实际收藏付给玩家',()=>{
  const {draw,view,labels}=mounted();
  for(const screen of ['home','play','settings','rules','album']){
    assert.ok(draw(screen).every(a=>!['checkin','claim-signin','inventory'].includes(a.type)));
    assert.ok(labels.every(t=>!/签到|背包|森林乐园|动物捕捉器/.test(t)));
  }
  const rewards=draw('rewards');assert.ok(rewards.some(a=>a.id==='group-0-5'));assert.ok(!rewards.some(a=>a.id==='group-0-10'));
  assert.ok(view.scrollBy(10000));draw('rewards');assert.ok(labels.some(t=>t.includes('海洋动物')));
  const claimed=economy.milestones.map(m=>({...m,status:'claimed'}));
  assert.ok(!draw('rewards',{economy:{...economy,milestones:claimed}}).some(a=>a.type==='claim-milestone'));
});
test('救援界面隔离棋盘命中；广告不可用可放弃，广告提前关闭无完成按钮',()=>{
  const {draw,labels}=mounted();
  assert.deepEqual(draw('rescue'),[{type:'ad',scene:'revive'},{type:'rescue-exit',destination:'retry'},{type:'rescue-exit',destination:'home'}]);
  assert.deepEqual(draw('rescue',{economy:{...economy,rescue:{...economy.rescue,available:false}}}),[{type:'rescue-exit',destination:'retry'},{type:'rescue-exit',destination:'home'}]);
  const pending=draw('advert',{adReturn:'rescue',adScene:'revive',adState:'playing',adReady:false});
  assert.ok(labels.includes('捕捉进度'));assert.ok(labels.includes('还有机会！'));
  assert.deepEqual(pending,[{type:'sim-fail'},{type:'sim-close'}]);
  assert.ok(draw('advert',{adState:'playing',adReady:true}).some(a=>a.type==='sim-complete'));
  assert.deepEqual(draw('advert',{adState:'closed',adReady:false}),[{type:'close-ad'}]);
});
test('网效果逐次遮显已确认的源像素，可取消且不触碰实际网格',()=>{
  const net=new NetMotion(),grid=[-1,-1,1,-1];
  net.begin([0,1,3],4,1000);
  assert.deepEqual(net.pending(grid,1000),[-1,4,1,4]);
  assert.deepEqual(net.pending(grid,1086),[-1,-1,1,4]);
  assert.equal(net.resolvedAt,1255);
  assert.deepEqual(net.pending(grid,1400),grid);assert.ok(net.active(1400));
  assert.ok(!net.active(2300));assert.equal(net.pending(grid,2300),grid);
  net.reset();assert.ok(!net.active(1000));assert.deepEqual(grid,[-1,-1,1,-1]);
});
test('已使用救援且真实槽位均已清空时，只展示普通槽位',()=>{
  const {draw,labels,view}=mounted();
  draw('play',{economy:{...economy,rescue:{...economy.rescue,used:1}}});
  assert.equal(view.geometry.layout.rescueSlots.length,0);assert.ok(!labels.some(t=>t.includes('等待')));
});

test('微信首页双图标等大并列，局内和首页仅在独立设置弹窗内提供音频开关',()=>{
  const {draw,view,labels,images}=mounted();
  const home=draw('home');
  assert.equal(home.length,9);assert.ok(home.some(a=>a.type==='pet'));
  assert.ok(images.includes('assets/rc2/logo.webp')&&labels.includes('玩法')&&labels.includes('设置')&&!labels.includes('玩法说明'));
  const region=name=>view.regions.find(r=>r.action.type===name);
  const book=region('rules'),gear=region('settings'),energy=region('energy');
  assert.ok(energy.x+energy.w<book.x);assert.ok(book.w>=44&&book.h>=44);
  assert.equal(book.w,gear.w);assert.equal(book.h,gear.h);assert.equal(book.y,gear.y);assert.equal(gear.x-book.x-book.w,10);
  for(const base of ['home','play']){
    const baseActions=draw(base);
    assert.ok(baseActions.some(a=>a.type==='settings')&&baseActions.some(a=>a.type==='energy'));
    assert.ok(!baseActions.some(a=>a.type==='music'||a.type==='sound'));
    assert.deepEqual(draw('settings',{modalBase:base,music:false,sound:true}),[{type:'music'},{type:'sound'},{type:'haptics'},...(base==='play'?[{type:'home'}]:[]),{type:'back'}]);
    assert.ok(labels.includes('背景音乐')&&labels.includes('游戏音效'));
    const close=region('back');assert.equal(close.x+close.w/2,vp.width/2);
  }
});
