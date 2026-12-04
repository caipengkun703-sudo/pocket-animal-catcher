import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {playerAudioFiles} from '../wechat-minigame/music.mjs';
const {outputFiles}=await build({entryPoints:['wechat-minigame/src/player-audio.ts'],bundle:true,format:'esm',write:false});
const {GameAudio}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

function nativeSession(){
  const session={players:[],clock:0};
  session.host={
    setInnerAudioOption(o){session.options=o;},
    onAudioInterruptionBegin(f){session.interrupt=f;},onAudioInterruptionEnd(f){session.resume=f;},
    createInnerAudioContext(){
      const p={plays:0,pauses:0,stops:0,destroys:0,paused:true,
        play(){this.plays++;},pause(){this.pauses++;this.paused=true;this.Pause?.();},
        stop(){this.stops++;this.paused=true;this.Stop?.();},seek(position){this.lastSeek=position;},
        destroy(){this.destroys++;},onPlay(f){this.Play=()=>{this.paused=false;f();};},
        onCanplay(f){this.Ready=f;},onError(f){this.Error=f;},onPause(f){this.Pause=f;},
        onStop(f){this.Stop=f;},onEnded(f){this.Ended=()=>{this.paused=true;f();};}};
      session.players.push(p);return p;
    }
  };
  session.audio=new GameAudio(session.host,()=>session.clock);
  return session;
}
test('玩家首页与战斗循环同一份正式网页原曲；首次触摸和加载回调运行，快点不重新播放',async()=>{
  const {audio,players,options}=nativeSession();assert.equal(options.obeyMuteSwitch,false);assert.equal(players.length,0);
  audio.unlock();const bg=players[0];assert.equal(bg.src,'assets/audio/home.mp3');assert.equal(bg.loop,true);
  audio.unlock();assert.equal(bg.plays,1);bg.Ready();assert.equal(bg.plays,2);
  bg.Play();audio.setScene('battle');audio.unlock();audio.setScene('home');assert.equal(bg.plays,2);assert.equal(bg.destroys,0);assert.equal(players.length,1);
  const original=await readFile(new URL('../game/index.html',import.meta.url),'utf8');
  const resource=Buffer.from(original.match(/id="homeBgm"[^>]*base64,([^"]+)/)[1],'base64');
  const assets=await playerAudioFiles();assert.deepEqual(assets.get(bg.src),resource);assert.ok(!assets.has('assets/audio/battle.mp3'));
  assert.equal([...assets.keys()].filter(p=>p.includes('/sfx/')).length,17);
});
test('未收到播放回调的请求可在下一次触摸重试；关闭音乐与微信中断不复播',()=>{
  const s=nativeSession(),a=s.audio;a.unlock();const bg=s.players[0];s.clock=900;a.unlock();assert.equal(bg.plays,2);
  bg.Play();s.interrupt();assert.equal(bg.pauses,1);a.hide();s.resume();assert.equal(bg.plays,2);
  a.show();assert.equal(bg.plays,3);bg.Play();a.setMusicEnabled(false);a.hide();a.show();a.unlock();assert.equal(bg.plays,3);
  a.setMusicEnabled(true);assert.equal(bg.plays,4);
});
test('正式微信运行对没有振荡器的宿主播放17种本地音效变体，16毫秒内的五条吸附轨迹共用一次音效',()=>{
  const s=nativeSession(),a=s.audio;a.unlock();a.play('capture');s.clock=16;for(let i=0;i<5;i++)a.play('hit');
  assert.equal(s.players.length,2);assert.match(s.players[1].src,/sfx\/suck-[123]\.mp3/);assert.equal(s.players[1].plays,1);
  s.clock=141;a.play('hit');assert.equal(s.players.length,3);assert.match(s.players[2].src,/hit-[123]\.mp3/);
  a.setEnabled(false);assert.equal(s.players[1].stops,1);assert.equal(s.players[2].stops,1);
  a.play('win');assert.equal(s.players.length,3);assert.equal(s.players[0].pauses,0);
});
test('复用已播完的原生音效，池上限6路，保留结算音效，后台立即停响',()=>{
  const s=nativeSession(),a=s.audio;a.unlock();a.play('tap');const click=s.players[1];click.Play();click.Ended();
  s.clock=100;a.play('click');assert.equal(click.lastSeek,0);assert.equal(click.plays,2);
  for(const cue of ['open','capture','full','warning','danger','win','unlock','lose']){s.clock+=200;a.play(cue);}
  assert.ok(s.players.filter(p=>!p.destroys).length<=7);assert.ok(s.players.some(p=>p.src.endsWith('/fail.mp3')));
  a.hide();const count=s.players.length;a.play('capture');assert.equal(s.players.length,count);
});
test('应用内音频实现不可用或初始化抛错时仍可继续选球与切换页面',()=>{
  for(const host of [{},{createInnerAudioContext(){throw Error('audio device unavailable');}}]){
    const a=new GameAudio(host);
    assert.doesNotThrow(()=>{a.unlock();a.play('click');a.setScene('battle');a.hide();a.show();});
  }
});


test('真机音频诊断须主动启用，只保存最近80个宿主回调，无持久化或联网写入',()=>{
  const s=nativeSession();
  try{
    assert.equal(globalThis.__animalCatcherAudioTrace,undefined);
    s.host.getStorageSync=key=>key==='animal-catcher.wechat.diagnostics.audio.v1'?'on':'';
    const audio=new GameAudio(s.host,()=>s.clock);audio.unlock();
    s.players[0].Ready();s.players[0].Play();
    assert.ok(globalThis.__animalCatcherAudioTrace.some(e=>e.event==='onPlay'&&e.file==='home.mp3'));
    for(let i=0;i<50;i++){s.clock+=100;audio.hide();audio.show();}
    assert.equal(globalThis.__animalCatcherAudioTrace.length,80);
  }finally{delete globalThis.__animalCatcherAudioTrace;}
});

test('游戏圈返回缺少 interruption-end 时重建音乐与音效，旧播放器回调不影响新实例',()=>{
  const s=nativeSession(),a=s.audio;
  a.unlock();const old=s.players[0];old.Play();old.currentTime=12.5;
  a.play('tap');const click=s.players[1];click.Play();
  a.leaveForGameClub();s.interrupt();a.hide();
  const count=s.players.length;a.play('full');assert.equal(s.players.length,count);
  a.show();const resumed=s.players.at(-1);
  assert.notEqual(resumed,old);assert.equal(old.destroys,1);assert.equal(click.destroys,1);
  assert.equal(resumed.startTime,12.5);assert.equal(resumed.plays,1);
  resumed.Play();old.Ready();old.Pause();old.Error({errCode:1});old.Play();
  s.clock=1000;a.unlock();assert.equal(resumed.plays,1);a.play('click');
  assert.equal(s.players.at(-1).src,'assets/audio/sfx/click.mp3');assert.equal(s.players.at(-1).plays,1);
  s.interrupt();const before=s.players.length;a.unlock();a.play('full');assert.equal(s.players.length,before);
  s.resume();assert.equal(resumed.plays,2);
});
test('游戏圈原生页未触发 hide/show 时首次真实触摸可恢复，迟到中断也可恢复',()=>{
  for(const lifecycle of ['none','late-begin','early-end']){
    const s=nativeSession(),a=s.audio;a.leaveForGameClub();s.interrupt();
    if(lifecycle==='late-begin'){a.hide();a.show();s.interrupt();}
    if(lifecycle==='early-end'){s.resume();a.hide();a.show();}
    a.unlock();a.play('tap');
    assert(s.players.some(p=>p.src.endsWith('home.mp3')&&p.plays>0));
    assert(s.players.some(p=>p.src.endsWith('click.mp3')&&p.plays>0));
  }
});
test('返回游戏圈入口后遵守两个声音开关及广告暂停，重复前台不会重建播放器',()=>{
  const s=nativeSession(),a=s.audio;a.setMusicEnabled(false);a.setEnabled(false);
  a.leaveForGameClub();a.hide();a.show();a.unlock();a.play('tap');assert.equal(s.players.length,0);
  a.setAdvertActive(true);a.setMusicEnabled(true);a.setEnabled(true);a.leaveForGameClub();a.hide();a.show();
  a.unlock();a.play('full');assert.equal(s.players.length,0);
  a.setAdvertActive(false);const bg=s.players[0];bg.Play();a.show();a.show();
  assert.equal(s.players.length,1);assert.equal(bg.plays,1);
});

test('游戏圈点击晚于前台通知时没有新触屏也不会暂停音乐或拦截音效',()=>{
  const s=nativeSession(),a=s.audio;a.unlock();const bg=s.players[0];bg.Play();
  a.hide();a.show(true);bg.Play();const pauses=bg.pauses;
  a.leaveForGameClub();
  assert.equal(bg.pauses,pauses);s.clock+=200;a.play('tap');assert.equal(s.players.at(-1).plays,1);a.hide();
});
test('返回后原生播放器第一声 play 无效时自动重试，无需点屏',async()=>{
  const s=nativeSession(),a=s.audio;a.unlock();a.leaveForGameClub();s.interrupt();a.hide();a.show();
  const recovered=s.players.at(-1);recovered.currentTime=0;
  assert.equal(recovered.plays,1);
  await new Promise(resolve=>setTimeout(resolve,450));
  assert(recovered.plays>=2);assert(a.clubAudioReport().some(e=>e.event==='resume-check'));
  a.hide();
});
test('前台先到、中断通知迟到且没有 end 时自动恢复两种声音',async()=>{
  const s=nativeSession(),a=s.audio;a.unlock();a.leaveForGameClub();a.hide();a.show();s.interrupt();
  const before=s.players.length;
  await new Promise(resolve=>setTimeout(resolve,850));
  assert(s.players.length>before);assert.equal(s.players.at(-1).plays,1);
  a.play('full');assert(s.players.at(-1).src.endsWith('/full.mp3'));a.hide();
});

test('原生首页按钮未上报 tap，平台只发送前后台且中断结束缺失时可自动恢复',async()=>{
  const s=nativeSession(),a=s.audio;s.interrupt();a.hide(true);a.show(true);
  await new Promise(resolve=>setTimeout(resolve,850));
  assert.equal(s.players[0].plays,1);a.play('full');assert(s.players.at(-1).src.endsWith('/full.mp3'));
  assert(a.clubAudioReport().some(x=>x.event==='show'));a.hide();
});
