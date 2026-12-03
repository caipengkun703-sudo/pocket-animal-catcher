// Paired, alternating measurements. Each pair shares a browser process; each game gets a fresh context.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve,join} from 'node:path';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {installPerformanceHost} from './performance-host.mjs';

const [oldBuild,newBuild]=process.argv.slice(2);
assert(oldBuild&&newBuild);
const temp=await mkdtemp(join(tmpdir(),'wx-crossover-')),out=resolve('docs/v0263/performance');
await mkdir(out,{recursive:true});
const builds={};
const sha=buf=>createHash('sha256').update(buf).digest('hex');
for(const [name,path] of [['before',oldBuild],['after',newBuild]]){
  const dir=resolve(path),base=pathToFileURL(dir+'/').href,src=pathToFileURL(join(dir,'game.js')).href;
  const script=await readFile(join(dir,'game.js'),'utf8');
  const style='<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><base href="'+base+'"><style>*{margin:0}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style>';
  const file=join(temp,name+'.html'),preloaded=join(temp,name+'-isolated.html');
  await writeFile(file,'<!doctype html>'+style+'<body><script>performance.mark("before-script")</script><script src="'+src+'"></script><script>performance.mark("after-script")</script>');
  await writeFile(preloaded,'<!doctype html>'+style+'<body>');
  builds[name]={file,preloaded,script,src,sha256:sha(script),packs:JSON.parse(await readFile(join(dir,'game.json'))).subpackages.map(s=>s.name)};
}
const result={version:'1',started:new Date().toISOString(),environment:{viewport:[390,844],dpr:2,offline:true,cpuThrottle:'none',physicalPhone:false},
  builds:Object.fromEntries(Object.entries(builds).map(([name,b])=>[name,b.sha256])),pairs:[],screens:{},errors:[]};
async function context(browser,b){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,offline:true});
  await installPerformanceHost(ctx,b.packs);const page=await ctx.newPage();
  page.on('pageerror',e=>result.errors.push(e.message));
  return {ctx,page};
}
async function run(browser,name,index){
  const b=builds[name];let {ctx,page}=await context(browser,b);
  await page.goto(pathToFileURL(b.file).href);
  await page.waitForFunction(()=>perfProbe.firstArt!==null,null,{polling:8});
  const nav=await page.evaluate(source=>{
    const s=performance.getEntriesByName('before-script')[0].startTime,end=performance.getEntriesByName('after-script')[0].startTime;
    const request=performance.getEntriesByName(source,'resource')[0];
    return {toScriptTag:s,toHome:perfProbe.homeReady,tagToHome:perfProbe.homeReady-s,tagToReturn:end-s,
      scriptStart:request?.startTime??null,scriptDuration:request?.duration??null,
      responseEnd:request?.responseEnd??null,responseEndToHome:request?perfProbe.homeReady-request.responseEnd:null,
      toFirstArt:perfProbe.firstArt,images:perfProbe.images};
  },b.src);
  if(index===0){
    const pos=await page.evaluate(()=>perfProbe.labels.get('开始捕捉'));await page.touchscreen.tap(Math.round(pos.x),Math.round(pos.y));
    await page.waitForFunction(()=>perfProbe.labels.has('捕捉槽位'),null,{polling:5});
    const image=await page.locator('canvas').screenshot();
    await writeFile(join(out,name+'-first-battle.png'),image);
    result.screens[name]=sha(image);
  }
  await ctx.close();
  ({ctx,page}=await context(browser,b));await page.goto(pathToFileURL(b.preloaded).href);
  // Both scripts are preloaded as text; exclude data transport, filesystem reads, host bootstrap and CDP call latency.
  const isolated=await page.evaluate(source=>{
    const tag=document.createElement('script');tag.textContent=source;
    const start=performance.now();document.body.appendChild(tag);const end=performance.now();
    return {parseAndInitMs:end-start,parseToHomeMs:perfProbe.homeReady-start,
      storageReads:perfProbe.reads,storageReadMs:perfProbe.readMs,images:perfProbe.images,audios:perfProbe.audios};
  },b.script);
  assert(isolated.parseToHomeMs>=0&&isolated.images===1);
  await ctx.close();
  return {nav,isolated};
}
try{
  for(let i=0;i<12;i++){
    const browser=await chromium.launch({channel:'chrome',headless:true});result.environment.browser=browser.version();
    try{
      const order=i%2?['after','before']:['before','after'],pair={index:i+1,order};
      for(const key of order)pair[key]=await run(browser,key,i);
      result.pairs.push(pair);
    }finally{await browser.close();}
  }
  assert.deepEqual(result.errors,[]);result.passed=true;
}finally{
  await rm(temp,{recursive:true,force:true});result.ended=new Date().toISOString();
  await writeFile(join(out,'startup-crossover.json'),JSON.stringify(result,null,2)+'\n');
}
console.log('Paired startups:',result.pairs.length,'stage raster checksums:',result.screens);
