import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {musicFiles} from '../wechat-minigame/music.mjs';

async function compiled(file){
  const {outputFiles}=await build({entryPoints:['wechat-minigame/src/'+file+'.ts'],format:'esm',platform:'node',bundle:true,write:false});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
}
const {WechatTutorial}=await compiled('tutorial'),{GameAudio}=await compiled('audio');
function lessonScreen(){
  const completed=[],result={skipped:false,closed:false},labels=[];
  const c={save(){},restore(){},translate(){},scale(){},fillText(value){labels.push(value);},
    measureText(value){return {width:value.length*15};},fillRect(){},beginPath(){},moveTo(){},lineTo(){},arcTo(){},closePath(){},arc(){},fill(){},stroke(){}};
  const tutorial=new WechatTutorial(c,{progress:()=>({completed,skipped:result.skipped}),complete:id=>completed.push(id),
    skip(){result.skipped=true;},close(){result.closed=true;}});
  const viewport={width:360,height:640,top:0,bottom:0,left:0,right:0};
  let now=1200;
  const draw=()=>{labels.length=0;tutorial.draw(viewport,++now);};
  const tap=(x,y,required)=>{const actual=tutorial.hit(x,y);assert.equal(actual,required);tutorial.handle(actual,++now);draw();};
  const pick=(c,row=0)=>tap(54+c*84,640-114+row*39,'pick:'+c+':'+row);
  return {tutorial,draw,tap,pick,labels,completed,result};
}
test('微信教学 Canvas 的真实触区可依次完成五课、失败重试与绑定救援演练',()=>{
  const {tutorial,draw,tap,pick,labels,completed,result}=lessonScreen();
  tutorial.open();draw();
  pick(0);pick(1);tap(250,610,'next');
  pick(0);pick(1);tap(250,610,'next');
  for(const col of [0,1,2,0,1])pick(col);
  assert.ok(labels.includes('再试一次'));tap(180,610,'retry');for(const col of [3,0,1,2,0,1])pick(col);tap(250,610,'next');
  for(const col of [0,1,2,3])pick(col);tap(250,610,'next');
  for(const col of [0,0,1,2])pick(col);tap(180,610,'rescue');
  assert.ok(labels.includes('救援区'));tap(180,610,'grab');pick(3,1);pick(3);tap(250,610,'next');
  assert.deepEqual(completed,['T01','T02','T03','T04','T05']);assert.deepEqual(result,{skipped:false,closed:true});
});
test('从教学目录重玩或跳过不会访问玩家库存和关卡存储',()=>{
  const {tutorial,draw,tap,completed,result}=lessonScreen();tutorial.open('picker');draw();
  tap(100,85,'start:T01');tap(300,27,'skip');assert.deepEqual(completed,[]);assert.deepEqual(result,{skipped:true,closed:true});
});
test('微信音乐和音效开关独立，首页与局内切换销毁旧轨，隐藏与关闭均暂停',()=>{
  const players=[],audio=new GameAudio({createInnerAudioContext(){const p={calls:[],play(){this.calls.push('play');},
    pause(){this.calls.push('pause');},destroy(){this.calls.push('destroy');}};players.push(p);return p;}});
  audio.setScene('home');audio.show();assert.equal(players.length,0);
  audio.unlock();assert.equal(players[0].src,'assets/audio/home.mp3');assert.equal(players[0].loop,true);
  audio.unlock();audio.setEnabled(false);assert.deepEqual(players[0].calls,['play']);
  audio.setScene('battle');assert.deepEqual(players[0].calls,['play','destroy']);assert.equal(players[1].src,'assets/audio/battle.mp3');
  audio.hide();audio.setEnabled(true);audio.show();audio.setMusicEnabled(false);audio.hide();audio.show();
  assert.deepEqual(players[1].calls,['play','pause','play','pause']);audio.setMusicEnabled(true);
  assert.deepEqual(players[1].calls,['play','pause','play','pause','play']);assert.equal(players.length,2);
});
test('两首音乐来自本地真实 MP3，原版首页音轨和战斗循环分别打包',async()=>{
  const music=await musicFiles();assert.equal(music.size,2);
  const home=music.get('assets/audio/home.mp3'),battle=music.get('assets/audio/battle.mp3');
  for(const item of [home,battle]){assert.equal(item.subarray(0,3).toString(),'ID3');assert.ok(item.length>32000);}
  assert.equal(home.equals(battle),false);
});
