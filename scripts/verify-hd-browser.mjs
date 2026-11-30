import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const baseline=resolve('docs/acceptance-hd'),out=resolve(process.env.HD_REPORT_DIR||baseline);
const cases=JSON.parse(await readFile(baseline+'/sources/index.json'));
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[],rows=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
const button=name=>page.getByRole('button',{name,exact:true});
const tab=name=>page.getByRole('tab',{name}).click();
const input=name=>page.getByLabel(name,{exact:true});
const pixelCanvas=()=>page.getByRole('img',{name:'高清还原结果',exact:true});
const ready=()=>pixelCanvas().waitFor();
async function capture(c,path){
 const data=await c.evaluate(c=>({png:c.toDataURL(),width:c.width,hex:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data]}));
 await writeFile(path,Buffer.from(data.png.split(',')[1],'base64'));return data;
}
const eventually=async(fn)=>{for(let i=0;i<100;i++){if(await fn())return;await new Promise(r=>setTimeout(r,40));}assert.fail('UI state did not settle');};
try{
 await mkdir(out+'/after',{recursive:true});await page.goto(process.env.EDITOR_URL||'http://127.0.0.1:5204/editor/');
 for(const sample of cases){
  await tab('图片生成');await input('选择动物图片').setInputFiles(resolve(sample.file));await ready();
  if(sample.key==='integer')await page.getByText('逐像素重建通过',{exact:false}).waitFor();
  const diagnostics=await page.locator('.hd-diagnosis').innerText();
  const palette=await page.locator('.hd-colors code').allTextContents();
  const grid=await page.locator('.hd-grid summary').innerText();
  const metrics=await page.locator('.hd-stats').innerText();
  const originalResult=await capture(pixelCanvas(),out+'/after/'+sample.key+'.png');assert.equal(originalResult.width,22);
  await page.locator('.hd-pair').screenshot({path:out+'/after/'+sample.key+'-browser.png'});
  await page.getByLabel('对比算法与尺寸').check();await ready();
  assert.equal(await page.locator('.hd-comparisons').first().locator('figure').count(),4);
  assert.equal(await page.locator('.hd-comparisons').last().locator('figure').count(),4);
  const old=await capture(page.getByRole('img',{name:'普通转换 · 默认参数对照',exact:true}),out+'/after/'+sample.key+'-ordinary.png');
  const before=await readFile(baseline+'/before/'+sample.key+'.png');
  // Compare actual decoded canvas RGBA, independently of PNG encoder metadata.
  const beforePixels=await page.evaluate(async b64=>{const blob=await(await fetch('data:image/png;base64,'+b64)).blob();const im=await createImageBitmap(blob);
   const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);im.close();return [...ctx.getImageData(0,0,c.width,c.height).data];
  },before.toString('base64'));
  assert.deepEqual(old.hex,beforePixels);
  if(sample.key==='chick'){
   await page.locator('.hd-comparisons').first().screenshot({path:out+'/after/chick-methods.png'});
   await page.locator('.hd-comparisons').last().screenshot({path:out+'/after/chick-sizes.png'});
   await page.getByLabel('对比算法与尺寸').uncheck();await ready();
   for(const n of [26,28,32,19,22]){
    await input('高清目标边长').fill(String(n));await eventually(async()=>await pixelCanvas().count()===1&&await pixelCanvas().evaluate(c=>c.width)===n);
   }
   for(const m of ['nearest','grid','vote']){await input('高清采样方式').selectOption(m);await ready();}
   await page.locator('.hd-grid summary').click();await page.getByLabel('显示网格').check();
   await input('水平偏移').fill('5');await input('垂直偏移').fill('3');await input('色块宽').fill('29');await input('色块高').fill('28');await ready();
   await page.locator('.hd-grid').screenshot({path:out+'/after/manual-grid.png'});await button('恢复自动定位').click();await page.getByLabel('显示网格').uncheck();
   await button('从原图吸取颜色 1').click();
   const c=input('高清原图取色与网格'),box=await c.boundingBox();
   const pos=await c.evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let y=10;y<c.height-10;y+=4)for(let x=10;x<c.width-10;x+=4){const i=(y*c.width+x)*4;
    if(d[i]>225&&d[i+1]<75&&d[i+2]>65&&d[i+2]<130&&d[i+3]>240)return [(x+.5)/c.width,(y+.5)/c.height];}throw Error('Source cheek missing');});
   await c.click({position:{x:pos[0]*box.width,y:pos[1]*box.height}});await ready();
   assert.ok(await input('锁定色槽 1').isChecked());
   for(let i=1;i<=6;i++)await input('锁定色槽 '+i).check();
   const locked=await page.locator('.hd-colors code').allTextContents();await button('重新提取未锁定颜色').click();await ready();assert.deepEqual(await page.locator('.hd-colors code').allTextContents(),locked);
   await input('替换高清颜色 2').fill('#112244');await ready();assert.equal((await page.locator('.hd-colors code').allTextContents())[1],'#112244');
   for(let i=1;i<=6;i++)await input('锁定色槽 '+i).uncheck();await button('重新提取未锁定颜色').click();
   await eventually(async()=>JSON.stringify(await page.locator('.hd-colors code').allTextContents())===JSON.stringify(palette));await ready();
   assert.deepEqual((await capture(pixelCanvas(),out+'/after/chick.png')).hex,originalResult.hex);
  }
  if(sample.key==='integer'){
   await page.locator('.hd-grid summary').click();await input('水平偏移').fill('1');await ready();
   assert.equal(await page.getByText('逐像素重建通过',{exact:false}).count(),0);await button('恢复自动定位').click();await ready();
  }
  await input('高清草稿名称').fill('验收 '+sample.key);await button('创建新关卡草稿').click();await tab('JSON 编辑');
  const level=JSON.parse(await input('关卡 JSON 源数据').inputValue());assert.equal(level.board.width,22);assert.equal(level.palette.length,6);
  const rgba=level.board.cells.flatMap(k=>k<0?[0,0,0,0]:[...Buffer.from(level.palette[k].slice(1),'hex'),255]);assert.deepEqual(rgba,originalResult.hex);
  const counts=level.palette.map((_,k)=>level.board.cells.filter(c=>c===k).length);
  rows.push({key:sample.key,source:sample.file,diagnostics,grid,metrics,palette,counts,rgbaSha256:createHash('sha256').update(Buffer.from(rgba)).digest('hex'),legacyComparisonMatchesBaseline:true});
 }
 const integer=rows.find(r=>r.key==='integer'),oracle=JSON.parse(await readFile(resolve('docs/acceptance-v0237.2/library-rgba-sha256.json')));
 assert.equal(integer.rgbaSha256,oracle['domestic/animal-domestic-001/small.png']);
 await tab('可视化画布');const canvas=page.getByRole('img',{name:'22乘22可编辑像素画布'});
 await tab('JSON 编辑');const before=JSON.parse(await input('关卡 JSON 源数据').inputValue());const blank=before.board.cells.indexOf(-1);
 await tab('可视化画布');const rect=await canvas.boundingBox();await canvas.click({position:{x:(blank%22+.5)*rect.width/22,y:(Math.floor(blank/22)+.5)*rect.height/22}});
 await tab('JSON 编辑');let changed=JSON.parse(await input('关卡 JSON 源数据').inputValue());assert.notDeepEqual(changed.board,before.board);await button('撤销').click();
 await tab('图片生成');await input('选择动物图片').setInputFiles(resolve(cases[0].file));await ready();
 await button('应用至当前草稿').click();await page.getByRole('dialog').getByRole('button',{name:'取消'}).click();await button('应用至当前草稿').click();await button('确认应用图片').click();await tab('JSON 编辑');
 changed=JSON.parse(await input('关卡 JSON 源数据').inputValue());assert.notDeepEqual(changed.board,before.board);await button('撤销').click();assert.deepEqual(JSON.parse(await input('关卡 JSON 源数据').inputValue()).board,before.board);
 assert.deepEqual(errors,[]);
 await writeFile(out+'/after/report.json',JSON.stringify({browser:browser.version(),rows,nativeIntegerOracle:true,allSixLockAndReextract:true,eyedropper:true,manualGrid:true,independentDraftRGBA:true,undoAfterPaintAndReplace:true,pageErrors:errors},null,2));
 console.log(rows.map(r=>({key:r.key,metrics:r.metrics})));
}finally{await browser.close();}
