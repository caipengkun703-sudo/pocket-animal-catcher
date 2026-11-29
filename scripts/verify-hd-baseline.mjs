import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const out=resolve('docs/acceptance-hd'),cases=JSON.parse(await readFile(out+'/sources/index.json'));
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
const page=await browser.newPage({viewport:{width:1640,height:1000}}),rows=[];
try{
 await page.goto(process.env.BASELINE_URL||'http://127.0.0.1:5203/editor/');
 await page.getByRole('tab',{name:'图片生成'}).click();
 await page.getByRole('button',{name:'普通图片转换',exact:true}).click();
 await mkdir(out+'/before',{recursive:true});
 await page.evaluate(()=>{
  const old=CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData=function(...args){
   const data=old.apply(this,args);
   if(this.imageSmoothingQuality==='high'&&data.width===22&&data.height===22){
    const rgb=new Set();let semi=0;const d=data.data;
    for(let i=0;i<d.length;i+=4)if(d[i+3]){rgb.add(d[i]*65536+d[i+1]*256+d[i+2]);if(d[i+3]<255)semi++;}
    window.preQuant={visibleRGB:rgb.size,semi};
   }
   return data;
  };
 });
 for(const sample of cases){
  await page.getByLabel('选择动物图片').setInputFiles(resolve(sample.file));
  await page.locator('.import-color code').first().waitFor();
  await page.getByLabel('图片目标画布尺寸').selectOption('22');
  await page.getByLabel('移除纯色背景').check();
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const data=await page.locator('.import-preview').evaluate(c=>c.toDataURL());
  await writeFile(out+'/before/'+sample.key+'.png',Buffer.from(data.split(',')[1],'base64'));
  const row={key:sample.key,palette:await page.locator('.import-color code').allTextContents(),effective:await page.locator('.image-count').innerText(),pre:await page.evaluate(()=>window.preQuant)};
  if(sample.key==='chick'){
   await page.locator('.import-grid').screenshot({path:out+'/before/chick-browser.png'});
   await page.getByLabel('移除纯色背景').uncheck();
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   row.alphaOnly={palette:await page.locator('.import-color code').allTextContents(),effective:await page.locator('.image-count').innerText(),pre:await page.evaluate(()=>window.preQuant)};
  }
  assert.equal(row.palette.length,6);rows.push(row);
 }
 await writeFile(out+'/before/report.json',JSON.stringify({browser:browser.version(),title:await page.title(),rows},null,2));
 console.log(rows[0]);
}finally{await browser.close();}
