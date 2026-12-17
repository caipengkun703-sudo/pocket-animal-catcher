import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {context,simulateTrial,replayPath} from '../packages/analysis/index.mjs';
import {videoAnalytics} from '../wechat-minigame/src/ad-analytics.mjs';
const {outputFiles}=await build({entryPoints:['wechat-minigame/src/capture-practice.ts'],bundle:true,format:'esm',write:false});
const {CapturePractice,practiceCard,practiceFlag}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const level=practiceCard.level,ctx=context(level);
test('捕捉体验独立协议数据与共享引擎证明',()=>{
  assert.equal(level.id,'Tutorial-00');assert.deepEqual([level.board.width,level.board.height,ctx.total],[15,15,155]);
  assert.equal(new Set(level.board.cells.filter(c=>c>=0)).size,6);assert.equal(level.palette.length,6);
  assert.deepEqual([level.queue[0][0].c,level.queue[0][0].n],[2,11]);
  assert(level.queue.flat().every(b=>b.bond===undefined));assert.deepEqual(level.rules.bondMilestones,[]);
  const run=simulateTrial(ctx,'random',28);assert.equal(run.status,'win');assert.equal(replayPath(level,run.path).frames.at(-1).remainingPixels,0);
});
function setup(store=new Map()){
  let tick=1000,id=0;const events=[];
  const s=new CapturePractice(store,(...args)=>events.push(args),()=>'practice-'+ ++id,()=>tick);
  return {s,store,events,tick:ms=>{tick+=ms;}};
}
test('首次推荐、任意合法操作、逐步提示、计时和完成重启与正式资产隔离',()=>{
  const {s,store,events,tick}=setup();assert(s.shouldOffer(false));assert(!s.shouldOffer(true));s.start('first');
  assert.equal(s.recommended,0);assert.equal(s.pick(0,1).ok,false);assert.equal(s.step,0);
  const p=simulateTrial(ctx,'random',28).path;
  for(const col of p){tick(3100);assert(s.pick(col,0).ok);}
  assert.equal(s.game.outcome,'win');assert(s.confirmCompletion());assert.equal(s.step,4);s.formalEntered();
  assert.deepEqual(events.map(x=>x[0]),['practice_enter','practice_complete','practice_first_level']);
  assert.equal(events[1][1].elapsedMs,3100*p.length);assert.equal(store.size,1);assert.equal(store.get(practiceFlag),'completed');
  assert(!setup(store).s.shouldOffer(false));s.start('book');assert(s.skip());assert.equal(store.get(practiceFlag),'completed');
});
test('跳过与重试独立记录，写入失败可重试且不丢旧数据',()=>{
  const storage=new Map([['formal','saved']]);let fail=true;
  const {s,events}=setup({get:k=>storage.get(k),set:(k,v)=>{if(fail)throw Error('full');storage.set(k,v);}});
  s.start('first');s.retry();assert.notEqual(events[0][2].id,events[2][2].id);assert(!s.skip());
  fail=false;assert(s.skip());assert.equal(storage.get('formal'),'saved');assert.equal(storage.get(practiceFlag),'skipped');
  assert.deepEqual(events.map(x=>x[0]),['practice_enter','practice_retry','practice_enter','practice_skip']);
});
test('试玩事件通过正式匿名导出，失败与正式关卡失败保持独立',async()=>{
  const store=new Map();let i=0;const analytics=videoAnalytics(store,false,()=>'a'+ ++i,'0.28.1');
  const modes=['enter','complete','fail','retry','skip','first_level'];
  for(const mode of modes)assert(analytics.event('practice_'+mode,{origin:'book',elapsedMs:35000},{id:'p1',levelId:'Tutorial-00',version:1}));
  const out=await analytics.exportData('json');assert.deepEqual(out.events.map(e=>e.type),modes.map(x=>'practice_'+x));
});
test('混音配置和实测素材一致，吸附与完成音分离，混合峰值留有余量',async()=>{
  const get=async name=>JSON.parse(await readFile(new URL('../wechat-minigame/music/'+name,import.meta.url)));
  const [profile,report]=await Promise.all([get('mix-profile.json'),get('leveled-cues/manifest.json')]);
  assert.equal(Object.keys(report).length,17);
  for(const [name,r] of Object.entries(report)){assert(r.after.activeDb>r.before.activeDb);assert(r.after.peakDbTP<=(name==='full'?profile.normalization.completionCeilingDbTP:profile.normalization.ceilingDbTP));assert.equal(r.after.samples,r.before.samples);}
  assert(profile.music<.24);assert(profile.eventVolume.full>profile.eventVolume.suck);assert(profile.effectPeakBudget+profile.music<1);
  assert(report.full.after.activeDb>report['suck-1'].after.activeDb);
});
