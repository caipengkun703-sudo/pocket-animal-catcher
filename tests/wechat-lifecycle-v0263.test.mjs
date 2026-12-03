import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`
export {OperationsSession} from './wechat-minigame/src/operations-session';
export {SaveJournal,OPERATIONS_KEY} from './wechat-minigame/src/operations-save';
export {GameSession,SAVE_KEY} from './wechat-minigame/src/session';
export {GameAudio} from './wechat-minigame/src/player-audio';
export {PresentationClock} from './wechat-minigame/src/presentation-clock';`},bundle:true,format:'esm',platform:'node',write:false});
const {OperationsSession,GameSession,SAVE_KEY,SaveJournal,OPERATIONS_KEY:KEY,GameAudio,PresentationClock}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const entry=JSON.parse(readFileSync(new URL('../campaign/v0251/stage1/levels/001.json',import.meta.url)));
const ok=result=>assert.equal(result.ok,true,result.message);
class Memory {
  keys=new Map();
  get(key){const value=this.keys.get(key);if(value!==undefined&&typeof value!=='string')throw Error('错误类型');return value;}
  set(key,value){this.keys.set(key,value);}
  remove(key){this.keys.delete(key);}
}
function initial(){
  const storage=new Memory();
  new OperationsSession([entry],storage);
  return {storage,save:new SaveJournal(storage).read()};
}
const large=(save,label)=>({...save,legacyCollected:[label.repeat(360000)]});
const readNewest=storage=>new SaveJournal(storage).read();

test('存档 V2 主档和备用档各自独立读取，两个均损坏时保留原值',()=>{
  const {storage,save}=initial(),previous=KEY+'.previous';
  storage.set(KEY,JSON.stringify(JSON.parse(readFileSync(new URL('./fixtures/player-v0263-signin.json',import.meta.url),'utf8'))));storage.set(previous,12);
  const good=new OperationsSession([entry],storage);assert.equal(good.economy.signIn.count,8);assert.equal(good.stats.inventory.net,5);
  const primary=storage.get(KEY);storage.set(previous,primary);storage.set(KEY,{bad:true});
  const recovered=new OperationsSession([entry],storage);assert.equal(recovered.economy.signIn.count,8);
  ok(recovered.start(entry.levelId));
  storage.set(KEY,false);storage.set(previous,true);const blocked=new OperationsSession([entry],storage);
  assert.equal(blocked.start(entry.levelId).ok,false);
  assert.deepEqual([storage.keys.get(KEY),storage.keys.get(previous)],[false,true]);
  assert.equal(save.version,2);
});

test('旧 V1 存档有一个键类型损坏仍可迁移进行中的盘面及库存，原键保留',()=>{
  for(const damaged of [SAVE_KEY,SAVE_KEY+'.previous']){
    const storage=new Memory(),legacy=new GameSession([entry],storage);
    ok(legacy.start(entry.levelId));ok(legacy.tool('extra'));const raw=storage.get(SAVE_KEY);
    storage.set(damaged===SAVE_KEY?SAVE_KEY+'.previous':SAVE_KEY,raw);storage.set(damaged,false);
    const upgraded=new OperationsSession([entry],storage);ok(upgraded.resume());assert.deepEqual(upgraded.runtime,legacy.runtime);
    assert.equal(upgraded.stats.inventory.extra,2);assert.equal(storage.keys.get(damaged),false);
    const reopened=new OperationsSession([entry],storage);ok(reopened.resume());assert.equal(reopened.stats.inventory.extra,2);
  }
});

test('分块快照在三个分块、备份指针、主指针的任一写入失败后都能重新打开上一有效盘面',()=>{
  for(let failAt=1;failAt<=5;failAt++){
    const {storage,save}=initial(),writer=new SaveJournal(storage);writer.read();
    writer.write(large(save,'a'));writer.write(large(save,'b'));
    const keysBefore=new Set(storage.keys.keys()),set=storage.set.bind(storage);let n=0;
    storage.set=(key,value)=>{if(++n===failAt)throw Error('quota');set(key,value);};
    assert.throws(()=>writer.write(large(save,'c')),/quota/);
    assert.equal(readNewest(storage).legacyCollected[0],'b'.repeat(360000));
    assert.deepEqual(new Set(storage.keys.keys()),keysBefore);
    storage.set=set;writer.write(large(save,'c'));assert.equal(readNewest(storage).legacyCollected[0],'c'.repeat(360000));
  }
});

test('主指针已经持久化后宿主报告异常，已完成的道具广告仅发一次',async()=>{
  const {storage}=initial(),s=new OperationsSession([entry],storage),set=storage.set.bind(storage);
  storage.set=(k,v)=>{set(k,v);if(k===KEY)throw Error('已写入后报告故障');};
  const dispatch=action=>s.adStore.dispatch({id:'net-receipt',...action});
  await dispatch({type:'ad-begin',scene:'net',provider:'platform'});
  await dispatch({type:'ad-state',state:'playing'});await dispatch({type:'ad-state',state:'completed'});
  await dispatch({type:'ad-claim'});storage.set=set;
  const restored=new OperationsSession([entry],storage);
  assert.equal(restored.stats.inventory.net,4);
  assert.equal((await restored.adStore.dispatch({type:'ad-claim',id:'net-receipt'})).result.alreadyClaimed,true);
  assert.equal(restored.stats.inventory.net,4);
});

test('三代分块轮转后仅保留最近两个完整版本，转小档后释放过期分块',()=>{
  const {storage,save}=initial(),writer=new SaveJournal(storage);writer.read();
  for(const l of 'abcde')writer.write(large(save,l));
  const chunks=()=>[...storage.keys.keys()].filter(k=>k.startsWith(KEY+'.')&&k!==KEY+'.previous');
  assert.equal(chunks().length,6);
  const verified=new SaveJournal(storage);assert.equal(verified.read().legacyCollected[0][0],'e');
  const primary=JSON.parse(storage.get(KEY));storage.remove(KEY+'.'+primary.bank+'.0');
  assert.equal(new SaveJournal(storage).read().legacyCollected[0][0],'d');
  storage.set(KEY+'.'+primary.bank+'.0',JSON.stringify(large(save,'e')).slice(0,160000));
  writer.write(save);assert.equal(chunks().length,3);writer.write(save);assert.equal(chunks().length,0);
});

test('超出可恢复分块上限的写入在改动存储前明确拒绝',()=>{
  const {storage,save}=initial(),writer=new SaveJournal(storage);writer.read();
  const before=[...storage.keys.entries()];
  assert.throws(()=>writer.write({...save,legacyCollected:['x'.repeat(160000*80)]}),/容量/);
  assert.deepEqual([...storage.keys.entries()],before);
});

test('广告、后台交叉暂停期间展示时间保持原帧，重复回调与恢复顺序不产生时间跳跃',()=>{
  let time=10;const clock=new PresentationClock(()=>time);
  clock.pause('advert');time+=500;clock.pause('advert');clock.pause('background');
  time+=100;clock.resume('advert');assert.equal(clock.now(),10);assert.equal(clock.paused,true);
  clock.resume('advert');time+=500;clock.resume('background');assert.equal(clock.now(),10);
  time+=22;assert.equal(clock.now(),32);
  clock.pause('background');time+=80;clock.resume('background');assert.equal(clock.now(),32);
});

test('广告及系统中断各自保持音乐暂停，释放闲置音效不影响仍在播放的音乐',()=>{
  const contexts=[],events={};let time=0;
  const audio=new GameAudio({
    setInnerAudioOption(){throw Error('旧宿主不支持全局音频选项');},
    createInnerAudioContext:()=>{
    const p={paused:true,plays:0,destroys:0,
      play(){this.plays++;this.paused=false;this.started?.();},pause(){this.paused=true;this.pausedCallback?.();},
      stop(){this.paused=true;this.stopped?.();},destroy(){this.destroys++;this.paused=true;},
      onPlay(fn){this.started=fn;},onPause(fn){this.pausedCallback=fn;},onStop(fn){this.stopped=fn;},onEnded(fn){this.ended=fn;}};
    contexts.push(p);return p;
  },onAudioInterruptionBegin:fn=>{events.begin=fn;},onAudioInterruptionEnd:fn=>{events.end=fn;}},()=>time);
  audio.unlock();audio.play('capture');audio.play('hit');assert.equal(contexts.length,2);
  const [music,effect]=contexts;audio.trim();assert.equal(effect.destroys,0);
  effect.ended();audio.trim();assert.equal(effect.destroys,1);assert.equal(music.destroys,0);
  audio.setAdvertActive(true);events.begin();audio.setAdvertActive(false);assert.equal(music.paused,true);
  audio.hide();events.end();assert.equal(music.paused,true);audio.show();assert.equal(music.paused,false);
  time+=200;audio.setEnabled(false);audio.play('full');assert.equal(contexts.length,2);
  audio.setMusicEnabled(false);audio.hide();audio.show();assert.equal(music.paused,true);
});
