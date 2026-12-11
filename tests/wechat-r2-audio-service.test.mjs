import test from 'node:test';
import assert from 'node:assert/strict';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';

const {GameAudio}=await importTypeScript('wechat-minigame/src/player-audio.ts');

// Expose native event delivery separately from requests. The platform may deliver
// callbacks after destroy, lose interruption-end, or keep a stalled stream "playing".
function fixture() {
  const players=[],clk={ms:0},native={};
  const host={
    onAudioInterruptionBegin(fn){native.begin=fn;},
    onAudioInterruptionEnd(fn){native.end=fn;},
    createInnerAudioContext(){
      const p={
        src:'',paused:true,plays:0,stops:0,destroyed:false,currentTime:0,
        onPlay(fn){this.played=fn;},onEnded(fn){this.ended=fn;},onCanplay(fn){this.ready=fn;},
        onStop(fn){this.stopped=fn;},onError(fn){this.failed=fn;},onPause(fn){this.pausedEvent=fn;},
        play(){assert(!p.destroyed);p.plays++;p.paused=false;p.played?.();},
        stop(){assert(!p.destroyed);p.stops++;p.paused=true;p.stopped?.();},
        pause(){assert(!p.destroyed);p.paused=true;p.pausedEvent?.();},
        destroy(){assert(!p.destroyed);p.destroyed=true;p.paused=true;},
      };
      players.push(p);
      return p;
    },
  };
  const audio=new GameAudio(host,()=>clk.ms);
  return {audio,native,clk,players,live:()=>players.filter(p=>!p.destroyed)};
}

test('R2 · 已返回的原生覆盖层缺少 interruption-end，真正前台触摸恢复下一关音乐与五种反馈',()=>{
  for(const overlay of ['background','advert']){
    const {audio,native,clk,players}=fixture();
    audio.unlock();audio.play('win');const bg=players[0];
    native.begin();
    if(overlay==='background'){audio.hide();audio.show();}
    else {audio.setAdvertActive(true);audio.unlock();assert(bg.paused);audio.setAdvertActive(false);}
    assert(bg.paused);
    clk.ms=800;audio.unlock();audio.beginChallenge();
    assert.equal(bg.paused,false);
    for(const [cue,match] of [['tap',/click/],['capture',/suck/],['full',/full/],['tool',/open/],['win',/win/]]){
      clk.ms+=250;audio.play(cue);const last=players.at(-1);assert.match(last.src,match);assert(!last.paused);last.ended();
    }
    audio.hide();
  }
});

test('R2 · 仍在前台的系统打断与尚在播放的广告均不能被进入下一关绕过',()=>{
  const {audio,native,players}=fixture();
  audio.unlock();const bg=players[0];native.begin();
  audio.unlock();audio.beginChallenge();audio.play('capture');assert(bg.paused);assert.equal(players.length,1);
  audio.setAdvertActive(true);native.end();audio.unlock();audio.beginChallenge();
  audio.play('full');assert(bg.paused);assert.equal(players.length,1);
  audio.setAdvertActive(false);assert(!bg.paused);audio.hide();
});

test('R2 · 快点下一关保留导航音，前一局通关及吸附回调不能停止或重播新一局的声部',()=>{
  const {audio,clk,players,live}=fixture();audio.unlock();const bg=players[0];
  audio.play('capture');const oldCapture=players.at(-1);
  audio.play('win');const victory=players.at(-1);
  audio.play('click');const navigation=players.at(-1);
  audio.beginChallenge();
  assert(oldCapture.destroyed&&victory.destroyed);assert(!navigation.destroyed&&!bg.destroyed);
  clk.ms+=1;audio.play('tap');const selected=players.at(-1);assert(!selected.paused);
  audio.play('capture');const suction=players.at(-1);assert(!suction.paused);
  for(const old of [oldCapture,victory]){
    old.ready();old.ended();old.stopped();old.played();old.failed({errCode:'old context'});
    assert.equal(old.plays,1);
  }
  assert(!bg.paused&&!selected.paused&&!suction.paused);assert.equal(live().filter(p=>p.loop).length,1);audio.hide();
});

test('R2 · 进入挑战后的有界检查仅重建计时停滞的背景音乐，不动已经在播放的新关音效',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {audio,players,clk,live}=fixture();audio.unlock();
  const stalled=players[0];stalled.currentTime=7;audio.play('win');
  audio.beginChallenge();audio.play('tool');const tool=players.at(-1);
  clk.ms=320;t.mock.timers.tick(320);assert.equal(stalled.destroyed,false);
  clk.ms+=680;t.mock.timers.tick(680);assert(stalled.destroyed);
  const replacement=live().find(p=>p.loop);assert(replacement);assert.equal(replacement.startTime,7);
  replacement.currentTime=7.4;
  clk.ms+=1100;t.mock.timers.tick(1100);
  stalled.ended();stalled.ready();assert.equal(replacement.plays,1);
  assert.equal(tool.plays,1);assert(!tool.paused&&!tool.destroyed);assert.equal(live().filter(p=>p.loop).length,1);audio.hide();
});

test('R2 · 十次正常切关共用一条健康背景音乐，每次只触发一次通关声',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {audio,players,clk,live}=fixture();audio.unlock();const bg=players[0];
  for(let level=1;level<=10;level++){
    clk.ms+=1000;audio.play('win');const v=players.at(-1);assert(v.src.endsWith('/win.mp3'));
    if(level%2)v.ended();
    audio.beginChallenge();bg.currentTime+=.5;t.mock.timers.tick(320);
    assert.equal(live().filter(p=>p.loop).length,1);assert(live().length<=7);
  }
  const victories=players.filter(p=>p.src.endsWith('/win.mp3'));
  assert.equal(victories.length,10);assert(victories.every(p=>p.plays===1&&p.destroyed));
  assert.equal(bg.plays,1);assert(!bg.destroyed);audio.hide();
});

test('R2 · 四种独立声音偏好经过中断、切关均保留',()=>{
  for(const music of [true,false])for(const effects of [true,false]){
    const {audio,native,players}=fixture();
    audio.setMusicEnabled(music);audio.setEnabled(effects);audio.unlock();
    native.begin();audio.hide();audio.show();audio.unlock();audio.beginChallenge();audio.play('full');
    assert.equal(audio.musicEnabled,music);assert.equal(audio.enabled,effects);
    assert.equal(players.some(p=>p.loop&&!p.paused),music);
    assert.equal(players.some(p=>p.src.endsWith('/full.mp3')&&!p.paused),effects);
    audio.hide();
  }
});
