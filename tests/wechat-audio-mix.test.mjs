import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
const mix=JSON.parse(await readFile(new URL('../wechat-minigame/music/mix-profile.json',import.meta.url)));
const {outputFiles}=await build({entryPoints:['wechat-minigame/src/player-audio.ts'],bundle:true,format:'esm',write:false});
const {GameAudio}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
function setup(){
  const voices=[];let now=0;
  const game=new GameAudio({createInnerAudioContext(){
    const p={paused:true,plays:0,volume:0,play(){this.paused=false;this.plays++;},
      pause(){this.paused=true;},stop(){this.pause();},destroy(){this.pause();this.destroyed=true;}};
    voices.push(p);return p;
  }},()=>now);
  game.unlock();return {voices,game,advance(ms){now+=ms;}};
}
test('点击与选球复用同音源但独立增益，五条同帧捕捉轨迹共享发声，完成提示保留',()=>{
  const {voices,game,advance}=setup();assert.equal(voices[0].volume,mix.music);
  game.play('click');assert.equal(voices.at(-1).volume,.65);
  advance(60);game.play('tap');assert.equal(voices.at(-1).volume,.85);
  advance(200);for(let i=0;i<5;i++)game.play('capture');
  assert.equal(voices.filter(v=>v.src.includes('/suck-')).length,1);
  game.play('full');assert(voices.at(-1).src.endsWith('/full.mp3'));
  for(const event of ['bond','capture','open','full','win','unlock','lose']){
    advance(140);game.play(event);
    const effects=voices.slice(1).filter(v=>!v.destroyed&&!v.paused);
    const amplitude=effects.reduce((v,p)=>v+p.volume*10**((p.src.endsWith('/full.mp3')?mix.normalization.completionCeilingDbTP:mix.normalization.ceilingDbTP)/20),0);
    assert(amplitude<=mix.effectPeakBudget+1e-8);assert(effects.length<=6);
  }
});
test('广告、静音设置和前后台引用同一播放状态，恢复遵守独立开关',()=>{
  const {voices,game}=setup(), music=voices[0];
  game.play('capture');game.setAdvertActive(true);assert(voices.every(v=>v.paused));
  const count=voices.length;game.play('capture');assert.equal(voices.length,count);
  game.hide();game.setAdvertActive(false);assert(music.paused);game.show();assert(!music.paused);
  game.setMusicEnabled(false);game.setAdvertActive(true);game.setAdvertActive(false);assert(music.paused);
  game.play('full');assert(voices.some(v=>v.src.endsWith('/full.mp3')&&!v.paused));
  game.setEnabled(false);game.setMusicEnabled(true);assert(!music.paused);assert(voices.slice(1).every(v=>v.paused));
});
