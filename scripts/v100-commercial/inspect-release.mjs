// Read-only desktop audit of the actual packaged client. Never invokes a real advertisement.
import { openHost } from '../../wechat-minigame/tests/operations-host.mjs';
import { chromium } from 'playwright-core';
import { writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import assert from 'node:assert/strict';
const [out, directory='wechat-minigame/dist']=process.argv.slice(2);
const root=resolve(directory), report={host:'Offline Windows Chrome running the production game.js. First home, clean storage, 390 × 844, no user gesture. Unique local files requested or handed to a native API. Not on-device transfer, GPU time or cold install bytes.',errors:[],touches:[],screens:[]};
function probe(){
  const p=window.audit={audio:[],nativeImages:[],clipboard:0,images:[]};
  wx.setClipboardData=()=>{p.clipboard++;};
  const image=wx.createImage.bind(wx),audio=wx.createInnerAudioContext.bind(wx);
  wx.createImage=()=>{const img=image();img.addEventListener('load',()=>p.images.push(img.dataset.asset));return img;};
  wx.createInnerAudioContext=()=>{const obj=audio();return new Proxy(obj,{set(t,k,v){if(k==='src')p.audio.push(v);return Reflect.set(t,k,v,t);}});};
  wx.createGameClubButton=opts=>{if(opts.image)p.nativeImages.push(opts.image);return {style:{...opts.style},show(){},hide(){},destroy(){},onTap(){},offTap(){}};};
}
const b=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try {
 const h=await openHost(b,{directory,output:out,report,beforeGame:probe,practiceStatus:null});
 try{
  await h.label('开始捕捉');await h.page.waitForTimeout(1700);
  const r=await h.page.evaluate(()=>({reads:testProbe.localReads,loaded:testProbe.loaded,images:audit.images,audio:audit.audio,nativeImages:audit.nativeImages,errors:testProbe.imageErrors,timing:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.startsWith('file:'))}));
  const toKey=v=>{if(typeof v!=='string'||!v||v.startsWith('data:')||v==='decoded-webp')return null;const f=v.startsWith('file:')?fileURLToPath(v):resolve(documentRoot(),v);const k=relative(root,f);return k.startsWith('..'+sep)||isAbsolute(k)?null:k.replaceAll('\\','/');};
  function documentRoot(){return root;}
  assert.deepEqual(r.errors,[]); const assets=new Set(['game.json','game.js',...[...r.reads,...r.images,...r.audio,...r.nativeImages,...r.timing].map(toKey).filter(Boolean)]);
  report.files={}; for(const k of [...assets].sort())report.files[k]=(await stat(resolve(root,k))).size;
  report.bytes=Object.values(report.files).reduce((a,b)=>a+b,0);report.packageRequests=r.loaded;report.nativeImages=r.nativeImages;report.audio=r.audio;
  await h.tap('设置');await h.label('微信小游戏 V1.0.0');report.settings=(await h.labels()).map(l=>l.t);
  assert.ok(report.settings.every(t=>!/RC2|Stage[0-9]|测试版|开发版|导出测试记录|模拟广告/i.test(t)));
  assert.equal(await h.page.evaluate(()=>audit.clipboard),0);assert.deepEqual(report.errors,[]);
  await h.shot('production-settings'); report.passed=true;
  await writeFile(resolve(out,'startup-settings.json'),JSON.stringify(report,null,2));console.log(assets.size,report.bytes,report.settings.join(' / '));
 }finally{await h.close();}
}finally{await b.close();}
