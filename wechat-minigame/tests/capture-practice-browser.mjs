import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {openHost} from './operations-host.mjs';
import {readReleaseEntries} from '../build.mjs';

const out=resolve(process.env.AC_QA_OUTPUT??'docs/v0281/release','practice-browser');await mkdir(out,{recursive:true});
const {outputFiles}=await build({stdin:{contents:"export {fitPage} from './wechat-minigame/src/layout.ts';export {webBattleLayout} from './wechat-minigame/src/web-layout.ts'",resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
const {fitPage,webBattleLayout}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
const report={environment:'Production game.js in Windows Chrome with local WeChat API host, scripted touches; audio captured from decoded HTML media',browser:browser.version(),touches:[],errors:[],screens:[]};
const catalog=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json'));
const title=n=>'第 '+n+' 关 · '+catalog[n-1].name;
const marker='animal-catcher.wechat.capture-practice.v1';
const totals=s=>({player:s.player,settlements:s.settlements,energy:s.economy.energy.value,tools:s.economy.inventory,ads:s.economy.ads,active:s.economy.activeSessionId});
const newHost=async seed=>openHost(browser,{output:out,report,seed,practiceStatus:null});
const h=await newHost();
const size={width:390,height:844,left:0,right:0,top:69,bottom:18},f=fitPage(size);
const g=webBattleLayout(360*f.scale,f.h*f.scale,5,0);
const ball=async col=>{const b=g.queue[col][0];await h.page.touchscreen.tap(Math.round(f.x+b.x+b.w/2),Math.round(f.y+b.y+b.h/2));};
async function inspectRules(host){
  await host.tap('玩法');await host.label('玩法说明');
  assert(!(await host.labels()).some(l=>l.t==='重新体验捕捉'));
  const close=await host.label('关闭');
  assert(Math.abs(close.x-size.width/2)<1);
  await host.page.touchscreen.tap(Math.round(close.x-52),Math.round(close.y));
  await host.label('玩法说明');await host.tap('关闭');
}
async function observeRecording(){
  // RC2 paints the queue from a 6-by-4 sphere atlas. Count the actual displayed tiles.
  const surface=document.querySelector('canvas').getContext('2d'),draw=surface.drawImage,label=surface.fillText;
  surface.fillText=function(text,...args){
    if(text==='捕捉进度')window.practiceQueueCount=0;
    return label.call(this,text,...args);
  };
  surface.drawImage=function(image,...args){
    if(args.length===8 && args[2]===args[3] && image.width===6*args[2] && image.height===4*args[3])window.practiceQueueCount++;
    return draw.call(this,image,...args);
  };
  const ctx=new AudioContext(),sink=ctx.createMediaStreamDestination(),Native=window.Audio;
  const cues=window.playedCues=[];
  window.Audio=class extends Native{constructor(...args){super(...args);const node=ctx.createMediaElementSource(this);
    node.connect(sink);node.connect(ctx.destination);
    this.addEventListener('playing',()=>cues.push({file:this.src.split('/').at(-1),volume:this.volume,ms:Math.round(performance.now())}));}};
  const stream=document.querySelector('canvas').captureStream(30);
  stream.addTrack(sink.stream.getAudioTracks()[0]);
  const chunks=[],rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus'});
  rec.ondataavailable=e=>chunks.push(e.data);
  window.finishCapture=()=>new Promise(resolve=>{rec.onstop=async()=>{const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));};rec.stop();});
  await ctx.resume();rec.start(250);
}
try{
  await h.label('开始捕捉');const initial=totals(await h.saved());
  await h.page.evaluate(observeRecording);await h.tap('开始捕捉');await h.label('捕捉体验 · 小鸡');await h.page.waitForTimeout(650);
  await h.shot('first-guide');
  const labels=await h.labels();for(const name of ['体力','道具','撤回','库存','等待','救援','视频','签到','背包'])
    assert(!labels.some(l=>l.t.includes(name)));
  const route=JSON.parse(await readFile('campaign/v121-chick/trial/proof.json','utf8')).path;
  const {queue,rules}=JSON.parse(await readFile('wechat-minigame/content/Tutorial-00.json','utf8'));
  const remaining=queue.map(q=>q.length);
  assert.equal(route.length,16);
  const began=Date.now(),guide=[];
  for(let i=0;i<route.length;i++){
    const visible=remaining.reduce((sum,n)=>sum+Math.min(n,rules.visibleRows),0);
    await h.page.waitForFunction(expected=>window.practiceQueueCount===expected,visible);
    assert(remaining[route[i]]-- > 0);
    guide.push((await h.labels()).map(l=>l.t).find(s=>s.includes('捕捉同色')||s.includes('每一列的底部')||s.includes('连点')||s.includes('五个槽位')||s.includes('轮到你')));
    await ball(route[i]);await h.page.waitForTimeout(i===2?90:650);
  }
  await h.label('捕捉成功！');await h.label('开始正式挑战');await h.shot('success');
  report.scriptedDurationMs=Date.now()-began;report.guide=guide;assert.equal(new Set(guide).size,5);
  assert.equal(await h.page.evaluate(k=>localStorage.getItem(k),marker),'completed');
  assert.deepEqual(totals(await h.saved()),initial);
  await h.tap('开始正式挑战');await h.label(title(1));
  report.audioCues=await h.page.evaluate(()=>playedCues);
  const audioNames=report.audioCues.map(e=>e.file);
  assert(audioNames.includes('home.mp3')&&audioNames.includes('win.mp3')&&audioNames.includes('click.mp3')&&audioNames.includes('full.mp3')&&audioNames.some(f=>f.startsWith('suck-')));
  const movie=Buffer.from(await h.page.evaluate(()=>finishCapture()),'base64');
  const mp4=spawnSync('ffmpeg',['-loglevel','error','-y','-i','pipe:0','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',resolve(out,'first-capture.mp4')],{input:movie});
  assert.equal(mp4.status,0,mp4.stderr.toString());
  const measure=spawnSync('ffmpeg',['-hide_banner','-nostats','-i',resolve(out,'first-capture.mp4'),'-vn','-af','ebur128=peak=true','-f','null','-'],{encoding:'utf8'});
  assert.equal(measure.status,0);const summary=measure.stderr.split('Summary:').at(-1);
  report.recordingLUFS=Number(summary.match(/I:\s*([-\d.]+) LUFS/)[1]);report.recordingDbTP=Number(summary.match(/Peak:\s*([-\d.]+) dBFS/)[1]);
  assert(report.recordingLUFS>-70&&report.recordingDbTP<0);
  await h.page.reload();await h.label('继续上次挑战');
  await inspectRules(h);await h.label('继续上次挑战');
  assert.equal(await h.page.evaluate(k=>localStorage.getItem(k),marker),'completed');
  const skip=await newHost();try{await skip.tap('开始捕捉');await skip.page.waitForTimeout(650);await skip.tap('跳过试玩');await skip.label(title(1));
    await skip.page.reload();await skip.tap('继续上次挑战');await skip.label(title(1));
    assert.equal(await skip.page.evaluate(k=>localStorage.getItem(k),marker),'skipped');
  }finally{await skip.close();}
  const stages=await readReleaseEntries();
  const old=await newHost({version:1,active:null,stats:{completed:[stages[0].levelId],collected:[stages[0].animalId],inventory:{undo:2,extra:1,net:0,grab:1}}});
  try{await old.tap('开始捕捉');await old.label(title(2));assert.equal(await old.page.evaluate(k=>localStorage.getItem(k),marker),null);}
  finally{await old.close();}
  assert.deepEqual(report.errors,[]);report.passed=true;await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(report.scriptedDurationMs,report.recordingLUFS,report.recordingDbTP);
}finally{await h.close();await browser.close();}
