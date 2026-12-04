import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,unlink,rmdir,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {readReleaseEntries} from '../build.mjs';
import {installCanvasHost} from './canvas-host.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)), dist=join(root,'wechat-minigame/dist');
const operations=process.argv.includes('--operations');
const docs=join(root,process.env.AC_QA_OUTPUT??(operations?'docs/v0262':'docs/v0261.1'),'audio');await mkdir(docs,{recursive:true});
const bytes=await readFile(join(dist,'game.js')), temp=await mkdtemp(join(tmpdir(),'animal-wx-audio-')), shell=join(temp,'index.html');
await writeFile(shell,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="'+pathToFileURL(dist+'/').href+'"><style>*{margin:0}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style><body><script src="game.js"></script>');
const browser=await chromium.launch({channel:'chrome'});
try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2,offline:true});
  const page=await context.newPage();page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(installCanvasHost,{prefix:'animal-catcher.wechat.player.v1',practiceStatus:'completed',packages:[]});
  await page.addInitScript(()=>{
    window.audioLog=[];window.players=[];
    window.interrupt={};
    wx.onShareAppMessage=fn=>{window.shareTitle=fn().title;};
    wx.onAudioInterruptionBegin=fn=>{interrupt.begin=fn;};
    wx.onAudioInterruptionEnd=fn=>{interrupt.end=fn;};
    // Instrument the real media element behind each native context including canplay/play/ended and pause.
    window.wx.createInnerAudioContext=()=>{
      const e=new Audio();players.push(e);let filename='',stopRevision=0;
      for(const kind of ['playing','pause','ended','error'])e.addEventListener(kind,()=>audioLog.push({kind,filename,time:Math.round(e.currentTime*1000),clock:Math.round(performance.now())}));
      const api={get paused(){return e.paused;},set src(v){filename=v;e.src=new URL(v,document.baseURI).href;},
        set loop(v){e.loop=v;},set volume(v){e.volume=v;},
        play(){const started=stopRevision;e.play().catch(err=>{
          // HTMLMediaElement reports a pending play() cancelled by our own hide/stop as AbortError.
          const cancelled=err.name==='AbortError'&&stopRevision!==started;
          audioLog.push({kind:cancelled?'cancelled-by-host':'rejected',filename,error:err.message});
        });},pause(){stopRevision++;e.pause();},
        stop(){stopRevision++;e.pause();e.currentTime=0;},seek(t){e.currentTime=t;},destroy(){stopRevision++;e.pause();e.removeAttribute('src');e.load();},
        onPlay(f){e.addEventListener('playing',f);},onPause(f){e.addEventListener('pause',f);},onCanplay(f){e.addEventListener('canplay',f);},
        onEnded(f){e.addEventListener('ended',f);},onError(f){e.addEventListener('error',f);}};
      return api;
    };
  });
  await page.goto(pathToFileURL(shell).href);
  const label=async(part)=>{await page.waitForFunction(q=>testProbe.labels.some(l=>l.t.includes(q)),part);
    const {x,y}=await page.evaluate(q=>testProbe.labels.filter(l=>l.t.includes(q)).at(-1),part);await page.touchscreen.tap(Math.round(x),Math.round(y));};
  await page.waitForFunction(()=>testProbe.labels.some(l=>l.t.includes('开始捕捉')));
  const simplified=await page.evaluate(()=>testProbe.labels.some(l=>l.t==='口袋动物捕捉'));
  const gear=battle=>page.touchscreen.tap(battle?367:356,battle?92:97);
  if(simplified)assert.equal(await page.evaluate(()=>window.shareTitle),'口袋动物捕捉');
  const home='assets/audio/home.mp3';
  await page.touchscreen.tap(6,6);
  const time=()=>page.evaluate(()=>players.find(p=>p.src.endsWith('/home.mp3')).currentTime);
  await page.waitForFunction(()=>players.some(p=>p.src.endsWith('/home.mp3')&&!p.paused&&p.currentTime>.1));
  const homeSeconds=await time();
  await label('开始捕捉');await page.waitForFunction(()=>testProbe.labels.some(l=>l.t.includes('捕捉槽位')));
  await page.waitForFunction(t=>players.some(p=>p.src.endsWith('/home.mp3')&&!p.paused&&p.currentTime>t+.1),homeSeconds);
  const battleSeconds=await time();
  const row=await page.evaluate(()=>{
    const queue=testProbe.labels.filter(l=>/^\d+$/.test(l.t)&&l.y>innerHeight*.55);
    const y=Math.min(...queue.map(l=>l.y));
    return [...new Map(queue.filter(l=>Math.abs(l.y-y)<2).map(l=>[l.x,l])).values()].sort((a,b)=>a.x-b.x).map(({x,y})=>({x:Math.round(x),y:Math.round(y)}));
  });
  assert.equal(row.length,4);const pick=col=>page.touchscreen.tap(row[col].x,row[col].y);await pick(2);
  await page.waitForFunction(()=>audioLog.some(e=>e.kind==='playing'&&/\/(hit|suck)-\d/.test(e.filename)));
  await page.waitForFunction(()=>audioLog.some(e=>e.kind==='playing'&&e.filename.endsWith('full.mp3')));
  await page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));await page.waitForFunction(()=>players.every(p=>p.paused));
  await page.evaluate(()=>testProbe.show.forEach(fn=>fn()));await page.waitForFunction(()=>!players.find(p=>p.src.endsWith('/home.mp3')).paused);
  if(operations){
    await page.evaluate(()=>interrupt.begin());await page.waitForFunction(()=>players.every(p=>p.paused));
    await page.evaluate(()=>{testProbe.hide.forEach(fn=>fn());interrupt.end();});
    assert.ok(await page.evaluate(()=>players.every(p=>p.paused)),'Background must still hold after an interrupt ends');
    await page.evaluate(()=>testProbe.show.forEach(fn=>fn()));
    await page.waitForFunction(()=>!players.find(p=>p.src.endsWith('/home.mp3')).paused);
  }
  if(simplified){
    await gear(true);await label('背景音乐：开');
    await page.waitForFunction(()=>players.filter(p=>p.src.endsWith('/home.mp3')).every(p=>p.paused));
    await page.evaluate(()=>{testProbe.hide.forEach(fn=>fn());testProbe.show.forEach(fn=>fn());});
    assert.ok(await page.evaluate(()=>players.filter(p=>p.src.endsWith('/home.mp3')).every(p=>p.paused)));
    await label('背景音乐：关');await label('关闭');
    await page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='捕捉槽位')&&!testProbe.labels.some(l=>l.t==='设置'));
    await page.waitForFunction(()=>players.some(p=>p.src.endsWith('/home.mp3')&&!p.paused));
  }
  // Capture both outcome sounds from actual first-stage decisions, including a genuine failed run.
  await label('重开');
  for(let i=0;i<5;i++)await pick(0);
  if(simplified){
    await gear(true);
    assert.ok(await page.evaluate(()=>!testProbe.labels.some(l=>l.t==='设置')),'Settling failure must take precedence');
  }
  await page.waitForFunction(()=>audioLog.some(e=>e.kind==='playing'&&e.filename.endsWith('/fail.mp3')));
  if(operations)await label('放弃挑战');
  await label('重新挑战');
  const [entry]=await readReleaseEntries();
  // Full presentation slots discard taps; advance the proof only after the actual
  // queue head changes. Keep the final tap adjacent to the settling-screen check.
  const head=column=>page.evaluate(column=>{
    const key='animal-catcher.wechat.player.v2';
    let data=JSON.parse(localStorage.getItem(key)||'null');
    if(data?.type==='wx-chunks')data=JSON.parse(Array.from({length:data.count},(_,i)=>localStorage.getItem(key+'.'+data.bank+'.'+i)).join(''));
    const economy=data?.economy,session=economy?.sessions[economy.activeSessionId];
    return session?.runtime.queue[column][0]?.id??null;
  },column);
  for(const column of entry.proof.path){
    if(!operations){await pick(column);continue;}
    const current=await head(column),deadline=Date.now()+10000;
    assert.notEqual(current,null);
    while(true){
      await pick(column);
      if(await head(column)!==current)break;
      assert(Date.now()<deadline,'Proof pick never became selectable');
      await page.waitForTimeout(60);
    }
  }
  if(simplified){
    assert.ok(await page.evaluate(()=>testProbe.labels.some(l=>l.t==='捕捉槽位')&&!testProbe.labels.some(l=>l.t==='新动物解锁！')));
    await gear(true);
    assert.ok(await page.evaluate(()=>!testProbe.labels.some(l=>l.t==='设置')),'Settling win must finish its flights');
  }
  await page.waitForFunction(()=>audioLog.some(e=>e.kind==='playing'&&e.filename.endsWith('/win.mp3')),null,{timeout:45000});
  await page.waitForFunction(()=>audioLog.some(e=>e.kind==='playing'&&e.filename.endsWith('/unlock.mp3')));
  const samples=await page.evaluate(()=>audioLog);
  await label('返回首页');if(simplified)await gear(false);
  const musicOn=simplified?'背景音乐：开':'音乐开',musicOff=simplified?'背景音乐：关':'音乐关';
  const soundOn=simplified?'游戏音效：开':'音效开',soundOff=simplified?'游戏音效：关':'音效关';
  await label(musicOn);await label(soundOn);
  await page.reload();await page.waitForFunction(()=>testProbe.labels.some(l=>l.t.includes('开始捕捉')));
  if(simplified)await gear(false);
  await page.waitForFunction(([a,b])=>testProbe.labels.some(l=>l.t.includes(a))&&testProbe.labels.some(l=>l.t.includes(b)),[musicOff,soundOff]);
  await page.touchscreen.tap(6,6);assert.equal(await page.evaluate(()=>players.filter(p=>!p.paused).length),0);
  await label(musicOff);await page.waitForFunction(()=>players.some(p=>p.src.endsWith('/home.mp3')&&!p.paused));
  assert.ok(await page.evaluate(t=>testProbe.labels.some(l=>l.t.includes(t)),soundOff));assert.deepEqual(errors,[]);
  assert.deepEqual(samples.filter(r=>r.kind==='error'||r.kind==='rejected'),[]);
  assert.equal(createHash('sha256').update(await readFile(join(dist,'game.js'))).digest('hex'),createHash('sha256').update(bytes).digest('hex'),'测试期间构建已变更，请重新执行');
  const metadata={verifiedAt:new Date().toISOString(),environment:'Windows Chrome with real local MP3 playback via WX API host adapter, offline. Physical device and speaker unverified.',browser:browser.version(),gameJsSha256:createHash('sha256').update(bytes).digest('hex'),
    settingsViaGear:simplified,settlementBlockedLateGearTouch:simplified,interruptionCallbacksViaDesktopHost:operations,homeSeconds,battleSeconds,sameMusicResource:home,pathsPlayed:[...new Set(samples.filter(x=>x.kind==='playing').map(x=>x.filename))],foregroundMusicResumed:true,firstStageProofMoves:entry.proof.path.length,fullLossAndWin:true,independentSettingsAfterReload:true,pageErrors:errors,mediaEvents:samples};
  await writeFile(join(docs,'player-playback.json'),JSON.stringify(metadata,null,2)+'\n');
  console.log(JSON.stringify({pathsPlayed:metadata.pathsPlayed,homeSeconds,battleSeconds,foregroundMusicResumed:true}));
}finally{await browser.close();await unlink(shell);await rmdir(temp);}
