import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const entry=fileURLToPath(new URL('../wechat-minigame/src/audio.ts',import.meta.url));
const output=await build({entryPoints:[entry],bundle:true,write:false,format:'esm',platform:'node'});
const {GameAudio}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'));

function platform() {
  const voices=[];
  const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
  const context={currentTime:0,state:'running',destination:{},
    createGain:()=>({gain:param,connect(){},disconnect(){}}),
    createOscillator(){
      const voice={frequency:param,connect(){},disconnect(){},start(){},
        stop(time){if(time===undefined)this.onended();}};
      voices.push(voice);
      return voice;
    },
    suspend(){this.state='suspended';return Promise.resolve();},
    resume(){this.state='running';return Promise.resolve();}
  };
  return {voices,context,createWebAudioContext(){return context;}};
}

test('微信音效：同时吸附只播放一个提示音，完成和通关仍有独立音效',()=>{
  const wx=platform(), audio=new GameAudio(wx);
  for(let i=0;i<5;i++)audio.play('capture');
  assert.equal(wx.voices.length,1);
  wx.context.currentTime=.14;audio.play('capture');assert.equal(wx.voices.length,2);
  audio.play('full');assert.equal(wx.voices.length,4);
  audio.play('win');assert.equal(wx.voices.length,8);
});

test('微信音效：进入后台或静音时停止音效，恢复后支持新的触摸反馈',()=>{
  const wx=platform(), audio=new GameAudio(wx);
  audio.play('tap');audio.hide();audio.play('win');assert.equal(wx.voices.length,1);
  audio.show();audio.play('tap');assert.equal(wx.voices.length,2);
  audio.setEnabled(false);audio.play('capture');assert.equal(wx.voices.length,2);
  audio.setEnabled(true);audio.play('unlock');assert.equal(wx.voices.length,5);
});

test('微信音效：宿主没有原生音频或拒绝启动时可以继续游戏操作',()=>{
  for(const host of [{},{createWebAudioContext(){throw Error('Audio unavailable');}}]){
    const audio=new GameAudio(host);
    assert.doesNotThrow(()=>{audio.play('tap');audio.hide();audio.show();audio.play('lose');});
  }
});
