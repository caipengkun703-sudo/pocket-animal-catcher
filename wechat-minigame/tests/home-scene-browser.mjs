import {readOfficialEntries} from '../../scripts/v0300/stage2-content.mjs';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {readReleaseEntries} from '../build.mjs';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';
import {installClubProbe} from './game-club-host.mjs';

const before=process.argv.includes('--before');
const catalogSize=(await readOfficialEntries()).length;
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0290/home-scene'),report={environment:'Windows Chrome · 390×844 Canvas host · local WeChat API fixture',errors:[],touches:[],screens:[],movies:[]};
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
let h;
try{
  h=await openHost(browser,{output,report,practiceStatus:null,beforeGame:installClubProbe});
  const {page}=h;
  await h.label('开始捕捉');
  await page.waitForFunction(()=>testProbe.art.some(p=>p.includes('animal-')));
  await page.locator('img[alt="游戏圈"]').evaluate(im=>im.decode());
  await page.waitForTimeout(250);
  await page.screenshot({path:resolve(output,before?'before.png':'after.png')});
  if(!before){
    await h.label(`已捕捉 0/${catalogSize}`);
    assert((await page.evaluate(()=>testProbe.art)).includes('assets/animal-domestic-001-collection.png'));
    const assets=async()=>{const s=await h.saved();return [s?.player,s?.economy?.inventory,s?.economy?.energy?.value];};
    const initial=await assets();
    await h.movie('animal-interaction',async()=>{
      await page.waitForTimeout(1100);
      const title=await h.label('口袋动物捕捉'),progress=await h.label(`已捕捉 0/${catalogSize}`);
      const animal={x:title.x,y:(title.y+progress.y)/2+12};
      assert(animal);const tap=()=>page.touchscreen.tap(Math.round(animal.x),Math.round(animal.y));
      await tap();await page.waitForTimeout(180);
      await page.screenshot({path:resolve(output,'jump.png')});
      const messages=['今天也一起玩吧！','很高兴见到你！','你来啦！','再陪我一会儿吧。'];
      const bubble=async()=>(await h.labels()).find(x=>messages.includes(x.t))?.t;
      const first=await bubble();assert(first);
      await page.waitForTimeout(2600);assert.equal(await bubble(),undefined);
      await tap();await page.waitForTimeout(220);assert(await bubble());await page.waitForTimeout(1300);
      return {first,initialCollection:0};
    });
    assert.deepEqual(await assets(),initial);
    await h.tap('开始捕捉');await h.label('捕捉体验 · 小鸡');
    await h.close();h=null;
    const stages=await readReleaseEntries(),owned=stages.slice(0,3);
    const seed={version:1,active:null,stats:{completed:owned.map(s=>s.levelId),collected:owned.map(s=>s.animalId),inventory:{undo:2,extra:1,grab:0,net:0}}};
    h=await openHost(browser,{output,report,beforeGame:installClubProbe,seed});
    await h.label(`已捕捉 3/${catalogSize}`);await h.label('待挑战 · 第 004 关');
    const asset=()=>h.page.waitForFunction(()=>testProbe.art.find(p=>p.endsWith('-collection.png'))).then(handle=>handle.jsonValue());
    report.returningPlayer={progress:`3/${catalogSize}`,nextLevel:4,portraits:[]};
    for(let i=0;i<4;i++){
      const file=await asset();report.returningPlayer.portraits.push(file);
      assert(owned.some(stage=>file.endsWith('/'+stage.animalId+'-collection.png')));
      await h.tap('我的动物');await h.label(`已收集 3 / ${catalogSize} 种规划动物`);await h.tap('返回');
    }
    const hp=h.page;
    await hp.evaluate(()=>{
      let labels=testProbe.labels;window.homePaints=0;
      Object.defineProperty(testProbe,'labels',{get(){return labels;},set(v){labels=v;window.homePaints++;},configurable:true});
    });
    const paints=async()=>{const n=await hp.evaluate(()=>homePaints);await hp.waitForTimeout(350);return (await hp.evaluate(()=>homePaints))-n;};
    assert((await paints())>=3);
    await hp.evaluate(()=>testProbe.hide.forEach(fn=>fn()));assert.equal(await paints(),0);
    await hp.evaluate(()=>testProbe.show.forEach(fn=>fn()));assert((await paints())>=3);
    await h.tap('设置');await hp.waitForTimeout(450);assert.equal(await paints(),0);
    await h.tap('关闭');await h.tap('关卡选择');await hp.waitForTimeout(750);assert.equal(await paints(),0);
    report.lifecycle='动画在首页绘制，切后台、打开设置及进入关卡选择后停止，回到前台恢复。';
    assert.deepEqual(report.errors,[]);
  }
  report.browser=browser.version();
  await writeFile(resolve(output,before?'before.json':'interaction.json'),JSON.stringify(report,null,2));
}finally{if(h)await h.close();await browser.close();}
