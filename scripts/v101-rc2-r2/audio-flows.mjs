import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {installAudioProbe} from './audio-probe.mjs';
import {createAdService} from '../../packages/economy/ad-service.mjs';

const [dist,proofFile,output,mode='cross',candidate='candidate']=process.argv.slice(2);
const prefix=join(output,candidate+'-'+mode);
const report={environment:'Windows Chrome. Production game.js, local MP3 decoder with native media playing/ended and advancing playhead. Isolated WeChat API adapter; phone acoustics unmeasured.',
  mode,candidate,proofFile,errors:[],touches:[],cases:[],levels:[]};
await mkdir(output,{recursive:true});
const levels=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const proofs=JSON.parse(await readFile(proofFile)).rows;
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling']});
let h;
const wait=ms=>h.page.waitForTimeout(ms);
const sample=()=>h.page.evaluate(()=>audioQA.sample());
const log=()=>h.page.evaluate(()=>audioQA.events);
const music=p=>p.players.find(v=>v.bgm);
async function checkSound(name,ms=230){
  const a=await sample();await wait(ms);const b=await sample(),x=music(a),y=music(b);
  const running=!!x&&!!y&&y.time>x.time+.03&&b.activeMusic===1;
  return {name,running,from:x?.time,to:y?.time,id:y?.id,active:b.activeMusic,live:b.live,peak:b.peak,created:b.created};
}
async function seed(i,prefixCols=[],postRescue=null){
  const storage=new Map();const prior=levels.slice(0,i);
  storage.set('animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{
    completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),inventory:{undo:2,extra:2,grab:2,net:2}}}));
  const game=new OperationsSession(levels,storage,{catalogAnimals:levels});
  assert(game.start(levels[i].levelId).ok);
  for(const col of prefixCols)assert(game.pick(col).ok);
  if(postRescue){
    assert(game.rescuePending);
    const adapter={kind:'platform',async play({onState}){await onState('playing');return 'completed';}};
    const reward=await createAdService(game.adStore,adapter).show('revive',game.challenge);
    assert.equal(reward.status,'rewarded');
    for(const col of postRescue)assert(game.pick(col).ok);
    assert.equal(game.challenge.revives,1);
  }
  storage.set('animal-catcher.wechat.capture-practice.v1','completed');
  await h.page.evaluate(rows=>{localStorage.clear();for(const [k,v] of rows)localStorage.setItem(k,v);},[...storage]);
  await h.page.reload();await h.tap('继续上次挑战');await h.label('捕捉进度');await wait(580);
}
async function finish(i,lastOnly,from=0,expectVictoryAudio=true){
  const path=lastOnly?proofs[i].fullPath.slice(-1):proofs[i].fullPath.slice(from);
  // Actual production touches and solver path for every turn. Skip wall-clock
  // waiting only in the middle of long paths, never at the win/next boundary.
  for(let n=0;n<path.length;n++){
    const col=path[n];
    if(!lastOnly&&n>0)await h.page.evaluate(()=>{audioQA.skipTurn();particleFrames.length=0;});
    const oldSession=await h.session();const id=oldSession.runtime.queue[col][0].id;
    await h.pick(col,0,{delay:n<2||n===path.length-1?50:2});
    let ok=false;
    for(let k=0;k<4;k++){
      const active=await h.session();if(!active||active.runtime.queue[col][0]?.id!==id){ok=true;break;}
      await h.page.evaluate(()=>audioQA.skipTurn());await h.pick(col,0,{delay:20});
    }
    assert(ok,'Expected a legal signed move at level '+(i+1)+', step '+n);
  }
  await h.label(i===124?'全部关卡完成！':'捕捉成功！');
  const saved=await h.saved();assert(Object.hasOwn(saved.player.completed,levels[i].levelId));
  if(expectVictoryAudio)await h.page.waitForFunction(()=>audioQA.events.some(e=>e.event==='playing'&&e.path==='win.mp3'));
}
async function switchNext(i,late,fault){
  const winPath='win.mp3';
  if(late)await h.page.waitForFunction(()=>{const win=audioQA.sample().players.find(v=>v.path==='win.mp3');return !win||win.ended;},{},{timeout:6000});
  const before=await sample();const victory=before.players.find(p=>p.path===winPath);
  if(fault)await h.page.evaluate(()=>audioQA.stall());
  if(mode==='missing-end')await h.page.evaluate(()=>{
    testProbe.hide.forEach(f=>f());audioQA.begin.forEach(f=>f());testProbe.show.forEach(f=>f());
  });
  const mark=before.eventCount;
  await h.tap('下一关');await h.label('捕捉进度');const game=await h.session();assert.equal(game.levelId,levels[i+1].levelId);
  const record={from:i+1,to:i+2,late,clickedWhileWinPlaying:!!victory&&!victory.paused&&!victory.ended,winTime:victory?.time,challenge:game.id,
    bgm:await checkSound('after-next',late?260:200),eventsAfterClick:(await log()).slice(mark).filter(e=>e.event!=='source')};
  report.levels.push(record);return record;
}
async function postPick(i){
  const offset=(await sample()).eventCount;
  const path=proofs[i].fullPath.slice(0,12);
  for(const col of path){
    const first=(await h.session()).runtime.queue[col][0].id;
    for(let k=0;k<10;k++){
      await h.pick(col,0,{delay:230});
      if((await h.session()).runtime.queue[col][0]?.id!==first)break;
      assert(k<9,'legal pick was not accepted');
    }
  }
  await wait(1100);
  const e=(await log()).slice(offset).filter(a=>a.event==='playing');
  return {paths:[...new Set(e.map(x=>x.path))],events:e};
}
async function prefs(){
  async function panel(){await h.page.touchscreen.tap(365,90);await h.label('完成');}
  const states=[];
  for(const [toggle,expectMusic,expectSfx] of [['游戏音效',true,false],['背景音乐',false,false],['游戏音效',false,true],['背景音乐',true,true]]){
    await panel();await h.tap(toggle);await h.tap('完成');await wait(310);
    const off=(await sample()).eventCount;await panel();await h.tap('完成');await wait(300);
    const a=await checkSound(toggle);const sfx=(await log()).slice(off).filter(e=>e.event==='playing'&&e.path!=='home.mp3').length;
    assert.equal(a.running,expectMusic);assert.equal(sfx>0,expectSfx);
    states.push({expectMusic,expectSfx,bgm:a,sfx});
  }return states;
}
async function homeAndExit(){
  await h.page.touchscreen.tap(365,90);await h.tap('退出挑战');await h.tap('退出挑战');await h.label('开始捕捉');await wait(620);
  assert((await checkSound('exit-to-home')).running);await h.tap('开始捕捉');await h.label('捕捉进度');await wait(620);
  const result=await checkSound('re-enter');assert(result.running);return result;
}
try{
  h=await openHost(browser,{directory:resolve(dist),output,report,beforeGame:installAudioProbe});
  if(['pilot','stalled','missing-end','cross'].includes(mode)){
    await seed(0,proofs[0].fullPath.slice(0,-1));
    await h.page.waitForFunction(()=>audioQA.sample().players.some(p=>p.bgm&&p.time>.08),null,{timeout:8000});
    report.initial=await checkSound('initial');assert(report.initial.running);
    const count=mode==='cross'?10:1;
    for(let i=0;i<count;i++){
      const mark=(await log()).length;
      await finish(i,i===0);
      const ev=(await log()).slice(mark);
      if(!ev.some(e=>e.event==='playing'&&e.path==='win.mp3'))await wait(100);
      const winCount=(await log()).slice(mark).filter(e=>e.event==='playing'&&e.path==='win.mp3').length;
      assert.equal(winCount,1,'victory media starts per session '+(i+1));
      const row=await switchNext(i,i%2===1,mode==='stalled');row.winCount=winCount;
      if(mode==='pilot'||mode==='cross')assert(row.bgm.running,'BGM failed at '+(i+1));
    }
    report.afterNextEffects=await postPick(count);
    const paths=report.afterNextEffects.paths;
    const oldMissing=mode==='missing-end'&&candidate==='rc2-r1';
    if(oldMissing)assert.equal(paths.length,0);
    else{
      assert(paths.some(p=>/^(click|bond)\.mp3$/.test(p)));assert(paths.some(p=>/^(suck|hit)-/.test(p)));
      assert(paths.includes('full.mp3'),'ball completion audio did not play');
    }
    // Some saved turns have long overlapping shell exits. Wait until the
    // unchanged gameplay entry accepts the tool, as a player would.
    await wait(1600);
    const off=(await sample()).eventCount;
    for(let attempt=0;attempt<12;attempt++){
      await h.tap('增加槽位');await wait(350);
      if((await h.session()).runtime.slots.length===6)break;
    }
    report.toolEffect=(await log()).slice(off).filter(e=>e.event==='playing').map(e=>e.path);
    assert((await h.session()).runtime.slots.length===6);
    assert.equal(report.toolEffect.includes('open.mp3'),!oldMissing);
    report.finalAudio=await sample();
    if(mode==='stalled'||mode==='missing-end'){
      report.recovered=await checkSound('after-observation',400);
      assert.equal(report.recovered.running,candidate!=='rc2-r1');
      const mark=(await sample()).eventCount;
      await finish(1,false,12);await wait(260);
      report.nextVictoryStarts=(await log()).slice(mark).filter(e=>e.event==='playing'&&e.path==='win.mp3').length;
      assert.equal(report.nextVictoryStarts,oldMissing?0:1);
    }
    if(mode==='cross'){
      assert(report.levels.some(r=>r.clickedWhileWinPlaying));assert(report.levels.some(r=>r.late&&!r.clickedWhileWinPlaying));
      assert(report.finalAudio.peak<=7);report.settings=await prefs();
      await h.page.evaluate(()=>testProbe.hide.forEach(f=>f()));await wait(300);assert.equal((await sample()).activeMusic,0);
      await h.page.evaluate(()=>testProbe.show.forEach(f=>f()));await wait(500);
      report.afterShow=await checkSound('foreground');assert(report.afterShow.running);
      report.exitAndReturn=await homeAndExit();
    }
  }else if(mode==='failed-final'){
    await seed(0,[0,0,0,0,0],[2,3,0,1,0,0,0]);
    const round=await h.session();await h.pick(0);await h.label('重新挑战');
    const settled=(await h.saved()).settlements[round.id];
    assert.equal(settled.status,'lost');assert.equal(settled.revives,1);
    await h.tap('重新挑战');await h.label('捕捉进度');await wait(620);
    const retry=await h.session();assert.notEqual(retry.id,round.id);
    const bgm=await checkSound('final-failure-retry');assert(bgm.running);
    const offset=(await sample()).eventCount;
    await h.pick(proofs[0].fullPath[0],0,{delay:400});
    const sfx=(await log()).slice(offset).filter(e=>e.event==='playing'&&e.path!=='home.mp3').map(e=>e.path);
    assert(sfx.length);report.cases.push({status:settled.status,rescues:settled.revives,newChallenge:retry.id,bgm,sfx});
  }else if(mode==='settings-cross'){
    for(const [bgm,sfx] of [[true,false],[false,true],[false,false],[true,true]]){
      await seed(0,proofs[0].fullPath.slice(0,-1));await h.page.touchscreen.tap(365,90);await h.label('完成');
      const toggleMusic=()=>h.tap('背景音乐'),toggleEffects=()=>h.tap('游戏音效');
      if(!bgm||bgm&&sfx)await toggleMusic();
      if(!sfx||bgm&&sfx)await toggleEffects();
      if(bgm&&sfx){await toggleMusic();await toggleEffects();}
      await h.tap('完成');await wait(380);
      const offset=(await sample()).eventCount;
      await finish(0,true,0,sfx);await wait(90);
      const winStarts=(await log()).slice(offset).filter(e=>e.event==='playing'&&e.path==='win.mp3').length;
      assert.equal(winStarts,sfx?1:0);
      const transition=await switchNext(0,false,false);
      assert.equal(transition.bgm.running,bgm);
      const start=(await sample()).eventCount;
      await h.pick(proofs[1].fullPath[0],0,{delay:370});await wait(350);
      const sounds=(await log()).slice(start).filter(e=>e.event==='playing'&&e.path!=='home.mp3').map(e=>e.path);
      assert.equal(sounds.length>0,sfx);
      const keys=await h.page.evaluate(()=>['music','sound'].map(k=>localStorage.getItem('animal-catcher.wechat.preferences.'+k+'.v1')));
      assert.deepEqual(keys.map(k=>k!=='off'),[bgm,sfx]);
      report.cases.push({bgm,sfx,actualBgm:transition.bgm.running,winStarts,sounds,stored:keys});
    }
  }else if(mode==='menus'){
    await seed(0,proofs[0].fullPath.slice(0,-1));await finish(0,true);await h.tap('返回首页');await h.label('开始捕捉');await wait(650);
    await h.tap('开始捕捉');await h.label('捕捉进度');await wait(620);
    report.cases.push(await checkSound('win-home-reenter'));
    await seed(124,proofs[124].fullPath.slice(0,-1));await finish(124,true);await h.tap('返回首页');await h.label('开始捕捉');await wait(620);
    report.cases.push(await checkSound('level125-home'));
    await seed(0);
    for(let k=0;k<5;k++)await h.pick(0,0,{delay:700});
    await h.label('还有机会！');await h.tap('重新挑战');await h.label('捕捉进度');await wait(650);
    report.cases.push(await checkSound('failed-retry'));
    assert(report.cases.every(c=>c.running));
  }else throw Error('Unknown audio flow '+mode);
  assert.deepEqual(report.errors,[]);report.passed=true;
}catch(e){report.failure=String(e.stack??e);throw e;}
finally{
  if(h){
    report.current=await sample().catch(()=>null);report.lastLabels=await h.labels().then(xs=>xs.map(x=>x.t)).catch(()=>[]);
    await writeFile(prefix+'-events.json',JSON.stringify(await log().catch(()=>[])));
    await h.close();
  }
  await writeFile(prefix+'.json',JSON.stringify(report,null,2));await browser.close();
}
