import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,unlink,rmdir,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {servePlayer} from '../../scripts/v0242/serve-player.mjs';
import {installCanvasHost} from './canvas-host.mjs';
import {playerAudioFiles} from '../music.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const legacy=resolve(process.argv[2]||join(root,'../v0261/wechat-minigame/dist'));
const stock=resolve(process.argv[3]||join(root,'player-dist'));
const docs=join(root,'docs/v0261.1/audio');await mkdir(docs,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex');
const out={environment:'Windows Chrome desktop, real HTMLMediaElement and Web Audio; WX host shim, no physical speaker or WX device',errors:[]};
const server=await servePlayer({port:0,directory:stock});
const browser=await chromium.launch({channel:'chrome'});out.browser=browser.version();
const temp=await mkdtemp(join(tmpdir(),'animal-audio-repro-')),shell=join(temp,'index.html');
try {
  const web=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await web.newPage();page.setDefaultTimeout(10000);
  page.on('pageerror',e=>out.errors.push('web: '+e.message));
  await page.addInitScript(()=>{
    window.oscillatorCount=0;
    const start=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(...args){oscillatorCount++;return start.apply(this,args);};
  });
  await page.goto(server.origin+'/play/');
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});await page.locator('#replayTutorial').waitFor({state:'attached'});
  if(await skip.isVisible())await skip.tap();
  await page.locator('#frontLevels').tap();
  await page.waitForFunction(()=>{const e=document.getElementById('homeBgm');return !e.paused&&e.currentTime>.1;});
  const media=()=>page.evaluate(()=>[...document.querySelectorAll('audio')].map(p=>({path:new URL(p.currentSrc).pathname,paused:p.paused,t:p.currentTime,volume:p.volume})));
  const home=await media();
  await page.locator('[data-level-id]').first().tap();await page.locator('body.screen-game').waitFor();
  await page.waitForFunction(()=>document.getElementById('homeBgm').paused);
  const battle=await media();
  await page.locator('#queue > *').nth(2).tap();await page.waitForFunction(()=>oscillatorCount>2);
  out.web={home,battle,oscillatorsAfterOneLegalPick:await page.evaluate(()=>oscillatorCount),sourceSha256:hash(await readFile(join(stock,'media/home.mp3')))};
  await web.close();

  const old=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,offline:true});
  await writeFile(shell,'<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><base href="'+pathToFileURL(legacy+'/').href+'"><style>*{margin:0}canvas{width:100vw;height:100vh}</style><body><script src="game.js"></script>');
  const before=await old.newPage();
  await before.addInitScript(installCanvasHost,{prefix:'animal-catcher.wechat.player.v1',packages:[]});
  await before.addInitScript(()=>{window.audioProbe=[];window.Audio=new Proxy(Audio,{construct(ctor,args){const p=new ctor(...args);audioProbe.push(p);return p;}});});
  before.on('pageerror',e=>console.log('legacy-script',e.message)); before.on('console',m=>{if(m.type()==='error')console.log(m.text());});
  await before.goto(pathToFileURL(shell).href);
  await before.waitForFunction(()=>testProbe.labels.some(x=>x.t==='开始捕捉'||x.t==='跳过教学'));
  await before.touchscreen.tap(8,8);
  const afterFirst=await before.evaluate(()=>audioProbe.length);
  assert.equal(afterFirst,0,'V0.26.1 baseline behavior no longer reproduced');
  const tutorial=await before.evaluate(()=>testProbe.labels.find(l=>l.t==='跳过教学'));
  if(tutorial)await before.touchscreen.tap(Math.round(tutorial.x),Math.round(tutorial.y));
  await before.waitForFunction(()=>testProbe.labels.some(x=>x.t==='开始捕捉'));
  const start=await before.evaluate(()=>testProbe.labels.find(x=>x.t==='开始捕捉'));
  await before.touchscreen.tap(Math.round(start.x),Math.round(start.y));
  await before.waitForFunction(()=>audioProbe.some(p=>p.src.endsWith('battle.mp3')&&!p.paused&&p.currentTime>.05));
  out.baseline={gameJs:hash(await readFile(join(legacy,'game.js'))),innerContextsAfterFirstTouchOnNonButton:afterFirst,choices:await before.evaluate(()=>audioProbe.map(p=>({track:p.src.split('/').pop(),seconds:p.currentTime,paused:p.paused})))};
  await old.close();

  const assets=await playerAudioFiles(), decoded=[];
  const ctx=await browser.newContext();
  const probe=await ctx.newPage();
  for(const [name,data] of assets){
    const summary=await probe.evaluate(async b64=>{
      const a=await new OfflineAudioContext(1,1,44100).decodeAudioData(Uint8Array.from(atob(b64),s=>s.charCodeAt(0)).buffer);
      const samples=a.getChannelData(0);
      let total=0,peak=0;for(const v of samples){total+=v*v;peak=Math.max(peak,Math.abs(v));}
      return {seconds:a.duration,channels:a.numberOfChannels,peak,rms:Math.sqrt(total/samples.length)};
    },data.toString('base64'));
    assert.ok(summary.rms>.0001&&summary.seconds>0,name);
    decoded.push({name,bytes:data.length,sha256:hash(data),...summary});
  }
  assert.equal(decoded[0].sha256,out.web.sourceSha256);
  out.repair={assets:decoded,composedBattleIncluded:false,sourceFileCount:assets.size};
  assert.deepEqual(out.errors,[]);
  await writeFile(join(docs,'reference-and-decode.json'),JSON.stringify(out,null,2)+'\n');
  console.log(JSON.stringify({browser:out.browser,web:out.web,legacy:out.baseline,decoded:decoded.length}));
} finally {
  await browser.close();await server.close();
  await unlink(shell).catch(()=>{});await rmdir(temp);
}
