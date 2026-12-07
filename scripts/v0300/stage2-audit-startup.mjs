import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {cpus} from 'node:os';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const [previousDirectory,currentDirectory='wechat-minigame/dist']=process.argv.slice(2);
assert(previousDirectory,'Pass the previously built official 100-level WeChat directory');
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0300-stage2/audit');
await mkdir(output,{recursive:true});
function measureInHost(){
  const started=performance.now(),old=wx.createCanvas.bind(wx);
  const marks=window.homeTiming={firstButtonMs:null,firstAnimalMs:null,homeFrames:[],requested:new Set()};
  const image=wx.createImage.bind(wx);
  wx.createImage=(...args)=>{
    const img=image(...args);
    img.addEventListener('load',()=>marks.requested.add(img.dataset.asset));
    return img;
  };
  wx.createCanvas=(...args)=>{
    const canvas=old(...args),ctx=canvas.getContext('2d');
    const label=ctx.fillText.bind(ctx),draw=ctx.drawImage.bind(ctx);
    ctx.fillText=(s,...rest)=>{
      if(s==='开始捕捉'){const elapsed=performance.now()-started;marks.firstButtonMs??=elapsed;marks.homeFrames.push(elapsed);}
      return label(s,...rest);
    };
    ctx.drawImage=(img,...rest)=>{
      if(img.dataset?.asset?.includes('collection'))marks.firstAnimalMs??=performance.now()-started;
      return draw(img,...rest);
    };
    return canvas;
  };
}
const smoke=process.env.ZOO_AUDIT_SMOKE==='1';
const protocol={size:{width:390,height:844},iterations:smoke?2:8,conditions:'Offline installed local files; fresh browser context per run. Cold/warm device launch and first network download are not measured. Script evaluation→first real Canvas button and animal draw; 1.25s static-home sampling.'};
const browser=await chromium.launch({channel:'chrome'}),all=[];
try{
  for(let n=0;n<protocol.iterations;n++)for(const [phase,dir] of (n%2?[['final',currentDirectory],['baseline',previousDirectory]]:[['baseline',previousDirectory],['final',currentDirectory]])){
    const report={errors:[],screens:[],touches:[]};
    const host=await openHost(browser,{size:protocol.size,report,directory:dir,beforeGame:measureInHost,output});
    try{
      await host.label('开始捕捉');
      await host.page.waitForFunction(()=>window.homeTiming.firstAnimalMs!==null);
      await host.page.waitForTimeout(1250);
      const sample=await host.page.evaluate(()=>{
        const {firstButtonMs,firstAnimalMs,requested,homeFrames}=window.homeTiming;
        const deltas=homeFrames.slice(1).map((t,i)=>t-homeFrames[i]).sort((a,b)=>a-b);
        return {firstButtonMs,firstAnimalMs,images:[...requested].sort(),requestedArtPackages:testProbe.loaded,
          homeDraws:homeFrames.length,p95DrawIntervalMs:deltas[Math.ceil(.95*deltas.length)-1]};
      });
      assert(Number.isFinite(sample.firstButtonMs) && Number.isFinite(sample.firstAnimalMs));
      assert.equal(sample.requestedArtPackages.length,0,'Unexpected gallery package at first-time home');
      assert.deepEqual(report.errors,[]);
      all.push({phase,run:n+1,gameSha256:report.binary.sha256,...sample});
    }finally{await host.close();}
  }
}finally{await browser.close();}
const median=arr=>{const values=[...arr].sort((a,b)=>a-b),middle=values.length/2;return (values[middle-1]+values[middle])/2;};
const results=Object.fromEntries(['baseline','final'].map(phase=>{
  const rows=all.filter(r=>r.phase===phase),med=k=>Math.round(median(rows.map(r=>r[k]))*10)/10;
  return [phase,{runs:rows.length,medianButtonMs:med('firstButtonMs'),medianAnimalMs:med('firstAnimalMs'),
    medianP95HomeDrawIntervalMs:med('p95DrawIntervalMs'),imagesRequested:rows[0].images,
    loadedGalleryPackages:Math.max(...rows.map(r=>r.requestedArtPackages.length))}];
}));
const summary={protocol,platform:process.platform,cpu:cpus()[0].model,browser:browser.version(),results,runs:all};
if(!smoke)await writeFile(join(output,'startup-comparison.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(results));
