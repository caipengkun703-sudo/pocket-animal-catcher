import {chromium} from 'playwright-core';
import {png,excessColors} from '../tests/fixtures/native-png.mjs';
import {mkdir, readFile, writeFile,copyFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('assets/animal-library'),out=resolve(process.env.NATIVE_REPORT_DIR||'docs/acceptance-v0237.2');
const names=['小猪','奶牛','赤狐','大熊猫','狮子','长颈鹿','小丑鱼','海豚'];
const {animals}=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
const pig=animals.find(a=>a.name===names[0]),pigPath=join(root,pig.files.small);
const before=process.argv.includes('--baseline');
const url=process.env.EDITOR_URL||('http://127.0.0.1:'+(before?'5198':'5202')+'/editor/');
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1640,height:1000},deviceScaleFactor:1});
page.setDefaultTimeout(12000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const click=(name)=>page.getByRole('button',{name,exact:true}).click();
const tab=(name)=>page.getByRole('tab',{name}).click();
const upload=(path)=>page.getByLabel('选择动物图片').setInputFiles(path);
const json=async()=>{await tab('JSON 编辑');return JSON.parse(await page.getByLabel('关卡 JSON 源数据').inputValue());};
const save=(name,data)=>writeFile(join(out,name),JSON.stringify(data,null,2)+'\n');
const variant=async()=>{await click('新建');await page.getByLabel('新草稿尺寸').selectOption('28');await click('创建草稿');await tab('图片生成');};
await mkdir(out,{recursive:true});
try {
 await page.goto(url);await variant();
 if(before){
  // Observe bytes returned by the legacy canvas just before its alpha/quantization step.
  await page.evaluate(()=>{
   const original=CanvasRenderingContext2D.prototype.getImageData;
   window.pixelSamples=[];
   CanvasRenderingContext2D.prototype.getImageData=function(...args){
    const result=original.apply(this,args);
    if(this.imageSmoothingQuality==='high'){
     const colors=new Set();let semi=0,opaque=0;
     for(let i=0;i<result.data.length;i+=4){
      const [r,g,b,a]=result.data.subarray(i,i+4);
      if(a){colors.add((r*256+g)*256+b);if(a===255)opaque++;else semi++;}
     }
     window.pixelSamples.push({size:this.canvas.width,colors:colors.size,opaque,semi});
    }
    return result;
   };
  });
  await upload(pigPath);await page.locator('.image-count').waitFor();
  const trace={version:await page.title(),source:pig.files.small,actual:await page.locator('.image-count').innerText(),palette:await page.locator('.import-color code').allTextContents()};
  await page.locator('.import-grid').screenshot({path:join(out,'before.png')});
  await page.getByLabel('移除纯色背景').uncheck();
  await page.waitForFunction(()=>window.pixelSamples.length>=2);
  trace.backgroundOff=await page.locator('.image-count').innerText();
  await page.getByLabel('图片目标画布尺寸').selectOption('22');
  await page.waitForFunction(()=>document.querySelector('.image-count')?.textContent?.includes('484'));
  trace.matchedSize=await page.locator('.image-count').innerText();
  trace.matchedPalette=await page.locator('.import-color code').allTextContents();
  trace.preQuantization=await page.evaluate(()=>window.pixelSamples);
  await save('baseline-browser.json',trace);console.log(trace);
 }else{
  const cases=[];
  for(const name of names){
   const a=animals.find(item=>item.name===name);
   for(const spec of ['small','medium','large']){
    await tab('图片生成');await upload(join(root,a.files[spec]));
    await page.getByText('无损校验通过',{exact:true}).waitFor();
    const metrics=await page.locator('.native-metrics').innerText();
    assert.match(metrics,/差异 0 像素/);
    if(!cases.length){
     for(const z of ['1','4','8','16']){
      await page.getByLabel('预览倍率').selectOption(z);
      const canvas=page.getByLabel('草稿还原像素');
      const raster=await canvas.evaluate(c=>[c.width,c.getBoundingClientRect().width,getComputedStyle(c).imageRendering,c.getContext('2d').imageSmoothingEnabled]);
      assert.deepEqual(raster,[22,22*Number(z),'pixelated',false]);
     }
     await page.getByLabel('预览倍率').selectOption('8');
     await page.locator('.native-panel').screenshot({path:join(out,'after.png')});
     await page.getByLabel('手动调整输出尺寸').check();
     await page.getByLabel('最近邻输出边长').fill('28');
     await page.getByText('最近邻缩放预览',{exact:false}).waitFor();
     assert.doesNotMatch(await page.locator('.native-metrics').innerText(),/差异 0 像素/);
     await page.getByLabel('手动调整输出尺寸').uncheck();
    }
    await page.getByLabel('图片新草稿名称').fill(name+'-'+spec);
    await click('创建新关卡草稿');
    const level=await json(),prefix=a.animalId+'-'+spec;
    const path=join(out,'pixels',prefix);await mkdir(path,{recursive:true});
    await copyFile(join(root,a.files[spec]),join(path,'original.png'));
    await writeFile(join(path,'draft-board.json'),JSON.stringify({board:level.board,palette:level.palette}));
    cases.push({animalId:a.animalId,name,spec,libraryPath:a.files[spec],prefix,metrics});
   }
  }
  await save('browser-cases.json',{browser:browser.version(),url,cases});
  await tab('图片生成');await upload(pigPath);await page.getByText('无损校验通过',{exact:true}).waitFor();
  await click('应用至当前草稿');await click('确认应用图片');
  const applied=await json();
  assert.equal(applied.board.width,22);
  await click('撤销');assert.equal((await json()).board.width,28);
  await click('重做');assert.deepEqual((await json()).board,applied.board);
  await tab('可视化画布');
  const canvas=page.getByRole('img',{name:'22乘22可编辑像素画布'});
  const index=applied.board.cells.findIndex(v=>v===-1);
  await canvas.scrollIntoViewIfNeeded();
  const rect=await canvas.boundingBox();
  await canvas.click({position:{x:(index%22+.5)*rect.width/22,y:(Math.floor(index/22)+.5)*rect.height/22}});
  assert.notDeepEqual((await json()).board,applied.board);
  await click('撤销');assert.deepEqual((await json()).board,applied.board);
  await click('保存');await page.reload();assert.deepEqual((await json()).board,applied.board);
  await click('使用原规则生成捕捉球');await page.getByText('正式协议通过',{exact:true}).waitFor();
  await click('使用共享规则求解');await page.locator('.check-result').waitFor({timeout:60000});
  const solve=await page.locator('.check-result').innerText();
  await tab('捕捉球队列');
  const queue=await json();assert.ok(queue.queue.flat().length);
  await tab('关卡分析');
  await click('载入当前通关证明');
  await page.locator('.analysis-kpis').waitFor({timeout:90000});
  await page.locator('.analysis-progress').waitFor({state:'hidden',timeout:90000});
  const analysis=await page.locator('.analysis-kpis').innerText();
  assert.match(analysis,/通关步数\s+43/);await page.locator('.analysis-kpis').screenshot({path:join(out,'analysis.png')});
  await tab('捕捉球队列');await page.locator('.qe-ball').first().click();await click('↓ 下移');
  const reordered=await json();assert.notDeepEqual(reordered.queue,queue.queue);
  assert.deepEqual(reordered.queue.flat().map(b=>b.id).sort(),queue.queue.flat().map(b=>b.id).sort());
  await tab('关卡分析');
  assert.equal(await page.getByRole('button',{name:'载入当前通关证明'}).isDisabled(),true);
  await tab('图片生成');await upload(pigPath);await click('普通图片转换');
  await page.locator('.image-count').waitFor();const ordinary=await page.locator('.image-count').innerText();
  await click('原生像素画无损导入');await page.getByText('无损校验通过',{exact:true}).waitFor();
  await tab('捕捉球队列');await click('撤销');assert.deepEqual((await json()).queue,queue.queue);
  await click('使用共享规则求解');await page.getByText('已找到可重放的通关路径',{exact:true}).waitFor();
  const replacement=join(root,animals.find(a=>a.name==='奶牛').files.medium);
  await tab('图片生成');await upload(replacement);await click('应用至当前草稿');
  await page.getByRole('dialog').getByRole('button',{name:'取消',exact:true}).click();
  assert.deepEqual((await json()).queue,queue.queue);
  await tab('图片生成');await upload(replacement);await click('应用至当前草稿');await click('确认应用图片');
  const replaced=await json();assert.equal(replaced.board.width,26);assert.equal(replaced.queue.flat().length,0);
  assert.equal(await page.locator('.check-result').count(),0);
  await tab('图片生成');
  const rejected=[];
  for(const [label,buffer,message] of [
   ['半透明',png({raw:[0,255,255,255,128]}),'半透明像素'],
   ['超过六色',excessColors(),'有效颜色超过六种'],
  ]){
   await upload({name:label+'.png',mimeType:'image/png',buffer});
   await page.getByRole('alert').filter({hasText:message}).waitFor();
   assert.equal(await page.getByRole('button',{name:'创建新关卡草稿'}).count(),0);rejected.push(label);
  }
  await upload({name:'white.png',mimeType:'image/png',buffer:png()});
  await page.getByText('无损校验通过',{exact:true}).waitFor();
  assert.match(await page.locator('.native-panel').innerText(),/不透明 1 · 透明 0/);
  await upload({name:'low-delta.png',mimeType:'image/png',buffer:png({type:0,width:2,height:2,raw:[0,1,2,0,2,1]})});
  await page.getByText(/低于建议值 20/).waitFor();
  assert.equal(await page.getByRole('button',{name:'创建新关卡草稿'}).isEnabled(),true);
  await page.goto(new URL('/game/',url).href);
  await page.getByRole('button',{name:'每日签到'}).waitFor();
  const home=await page.locator('body').innerText();
  assert.match(home,/已收集 0 \/ 100/);assert.match(home,/新关卡准备中/);assert.match(home,/体力 5 \/ 5/);
  await click('道具背包');const inventory=await page.locator('body').innerText();
  for(const tool of ['撤销','增加槽位','随手拿','捕捉网'])assert.ok(inventory.includes(tool+' × 3'));
  await click('关闭');await click('每日签到');await click('领取今日签到');await page.reload();await click('每日签到');
  const signed=await page.locator('body').innerText();assert.match(signed,/累计签到 1 天/);
  await save('game-smoke.json',{browser:browser.version(),home,inventory:inventory.slice(inventory.lastIndexOf('道具背包')),afterRefresh:signed.slice(signed.indexOf('七日累计签到'))});
  assert.deepEqual(errors,[]);
  await save('workflow-browser.json',{browser:browser.version(),cases:cases.length,afterRefresh:applied.board.width,editedAndUndone:true,applyUndoRedo:true,balls:queue.queue.flat().length,solve,analysis,queueReordered:true,proofInvalidated:true,cancelPreservedQueue:true,replacedSolvedQueue:replaced.queue,ordinary,rejected,whiteBodyPreserved:true,lowContrastWarning:true,errors});
  console.log('Real browser import cases:',cases.length,'queue balls:',queue.queue.flat().length,solve);
 }
}finally{await browser.close();}
