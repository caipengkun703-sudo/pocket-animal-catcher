// Exercise the shipping binary through its Canvas controls. The WeChat native widget and
// foreground/background events are test doubles; visiting the real circle needs a phone.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {readReleaseEntries} from '../build.mjs';
import {openHost} from './operations-host.mjs';

function installClubProbe(){
  const state=window.clubProbe={created:0,visible:false,musicPlays:0,musicPauses:0,effectPlays:0,events:[]};
  wx.onAudioInterruptionBegin=f=>{state.interrupt=f;};
  state.playing={music:0,effects:0};
  const playMedia=HTMLMediaElement.prototype.play,observed=new WeakSet();
  HTMLMediaElement.prototype.play=function(){
    if(!observed.has(this)){
      observed.add(this);
      this.addEventListener('playing',()=>{state.playing[this.src.endsWith('/home.mp3')?'music':'effects']++;});
    }
    return playMedia.call(this);
  };
  const audio=wx.createInnerAudioContext.bind(wx);
  wx.createInnerAudioContext=()=>{
    const player=audio();let path='';
    const src=Object.getOwnPropertyDescriptor(player,'src').set;
    Object.defineProperty(player,'src',{set(value){path=value;src.call(player,value);}});
    const play=player.play,pause=player.pause;
    player.play=()=>{if(path.endsWith('home.mp3'))state.musicPlays++;else state.effectPlays++;play();};
    player.pause=()=>{if(path.endsWith('home.mp3'))state.musicPauses++;pause();};
    return player;
  };
  wx.createGameClubButton=options=>{
    state.created++;state.style=options.style;
    const icon=document.createElement('img');icon.src=options.image;
    icon.alt='游戏圈';icon.style.position='fixed';document.body.append(icon);
    const update=r=>Object.assign(icon.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    update(options.style);
    return {style:new Proxy(options.style,{set(obj,key,value){obj[key]=value;update(obj);return true;}}),onTap(f){state.tap=f;icon.onclick=f;},
      show(){state.visible=true;icon.hidden=false;state.events.push('show');},
      hide(){state.visible=false;icon.hidden=true;state.events.push('hide');},
      destroy(){state.visible=false;icon.remove();state.events.push('destroy');}};
  };
}
const output=resolve('docs/v0290'),report={environment:'Chromium Canvas host with native widget and lifecycle test doubles',touches:[],screens:[],errors:[],checks:[]};
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
let host;
try{
  const [first]=await readReleaseEntries();
  const seed={version:1,active:null,stats:{completed:[first.levelId],collected:[first.animalId],inventory:{undo:2,extra:1,net:0,grab:1}}};
  host=await openHost(browser,{beforeGame:installClubProbe,output,report,seed});
  const {page}=host;
  const shown=async(expected,name)=>{
    await page.waitForFunction(value=>clubProbe.visible===value,expected);
    assert.equal(await page.evaluate(()=>clubProbe.created),1);report.checks.push(name);
  };
  const headerTap=async(which)=>{
    const {left,top,width,height}=await page.evaluate(()=>({...clubProbe.style}));
    await page.touchscreen.tap(left+(width+10)*which+width/2,top+height/2);
  };
  const assets=async()=>{
    const save=await host.saved();assert(save?.player && save.economy);
    return {player:save.player,inventory:save.economy.inventory,energy:save.economy.energy.value,settlements:save.settlements};
  };
  await host.label('开始捕捉');
  await page.locator('img[alt="游戏圈"]').evaluate(img=>img.decode());
  const iconTop=await page.evaluate(()=>clubProbe.style.top);
  await page.screenshot({path:resolve(output,'home-toolbar.png'),clip:{x:0,y:Math.round(iconTop-10),width:390,height:86}});
  const playerBefore=await assets();
  assert(Object.hasOwn(playerBefore.player.completed,first.levelId));
  assert(Object.hasOwn(playerBefore.player.unlocked,first.animalId));
  assert.deepEqual(playerBefore.inventory,seed.stats.inventory);
  await shown(true,'首页仅创建一次');
  await headerTap(1);await host.tap('关闭');
  await page.waitForFunction(()=>clubProbe.playing.music>0);
  await page.locator('img[alt="游戏圈"]').tap({position:{x:22,y:61}});
  await page.evaluate(()=>{clubProbe.interrupt();testProbe.hide.forEach(f=>f());});await shown(false,'退后台隐藏入口');
  assert(await page.evaluate(()=>clubProbe.musicPauses>0));
  const paused=await page.evaluate(()=>clubProbe.musicPlays);
  const playedBefore=await page.evaluate(()=>({...clubProbe.playing}));
  await page.evaluate(()=>testProbe.show.forEach(f=>f()));await shown(true,'回到前台复用入口');
  await page.waitForFunction(n=>clubProbe.playing.music>n,playedBefore.music);
  assert(await page.evaluate(n=>clubProbe.musicPlays>n,paused));report.checks.push('前台恢复时重新请求原音乐');
  const effectsBefore=await page.evaluate(()=>clubProbe.effectPlays);
  await headerTap(1);await host.label('玩法说明');await shown(false,'书本可点击，弹窗隐藏原生按钮');
  await page.waitForFunction(n=>clubProbe.playing.effects>n,playedBefore.effects);
  assert(await page.evaluate(n=>clubProbe.effectPlays>n,effectsBefore));report.checks.push('操作按钮可再次播放音效');
  await host.tap('关闭');await shown(true,'关闭说明恢复入口');
  await headerTap(2);await host.label('设置');await shown(false,'设置可点击，弹窗隐藏原生按钮');
  await host.tap('背景音乐：开');await host.tap('关闭');await shown(true,'音乐关闭后返回首页');
  const plays=await page.evaluate(()=>clubProbe.musicPlays);
  await page.evaluate(()=>{testProbe.hide.forEach(f=>f());testProbe.show.forEach(f=>f());});
  await shown(true,'开关和前后台状态保持一致');
  assert.equal(await page.evaluate(()=>clubProbe.musicPlays),plays);
  await host.tap('关卡选择');await shown(false,'关卡选择隐藏入口');
  await host.tap('返回');await shown(true,'从关卡选择返回恢复入口');
  await host.tap('我的动物');await shown(false,'图鉴隐藏入口');
  await host.tap('返回');await shown(true,'从图鉴返回恢复入口');
  assert.deepEqual(await assets(),playerBefore);
  const oldLeft=await page.evaluate(()=>clubProbe.style.left);
  await page.setViewportSize({width:360,height:740});
  await page.waitForFunction(x=>clubProbe.style.left!==x,oldLeft);
  await headerTap(1);await host.label('玩法说明');await host.tap('重新体验捕捉');
  await host.label('捕捉体验 · 小鸡');await shown(false,'改变窗口后书本仍可用，体验关隐藏入口');
  assert.deepEqual(await assets(),playerBefore);
  report.checks.push('导入旧存档后的通关、收藏、道具和体力与进入游戏圈前一致');
  assert.deepEqual(report.errors,[]);
  report.browser=browser.version();
  report.mediaPlayingEvents=await page.evaluate(()=>clubProbe.playing);
  report.nativeCalls=await page.evaluate(()=>({created:clubProbe.created,visibility:clubProbe.events}));
  report.status='passed';await writeFile(resolve(output,'canvas-flow.json'),JSON.stringify(report,null,2)+'\n');
  console.log(report.checks.join('\n'));
}finally{if(host)await host.close();await browser.close();}
