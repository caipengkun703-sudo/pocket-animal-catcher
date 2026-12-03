import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';

const url=process.env.EDITOR_URL||'http://127.0.0.1:5203/editor/';
const out=resolve('docs/acceptance-v0237.3'),root=resolve('assets/animal-library');
await mkdir(out,{recursive:true});
const manifest=JSON.parse(await readFile(join(root,'manifest.json')));
const save=(name,data)=>writeFile(join(out,name),JSON.stringify(data,null,2)+'\n');
const hash=data=>createHash('sha256').update(data).digest('hex');
const originals=JSON.parse(execFileSync(process.env.PYTHON||'python',['-c',[
 'from PIL import Image','from pathlib import Path','import base64,json',
 "r=Path('assets/animal-library'); files=json.loads((r/'manifest.json').read_text('utf-8'))['animals']",
 "print(json.dumps({a['files'][v]:base64.b64encode(Image.open(r/a['files'][v]).convert('RGBA').tobytes()).decode() for a in files for v in ('small','medium','large')}))"
].join('\n')],{maxBuffer:8*1024*1024}));
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
const page=await browser.newPage({viewport:{width:1480,height:980},deviceScaleFactor:1});
page.setDefaultTimeout(12000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const btn=(name)=>page.getByRole('button',{name,exact:true}),click=(name)=>btn(name).click(),tab=name=>page.getByRole('tab',{name}).click();
const levelJson=async()=>{await tab('JSON 编辑');return JSON.parse(await page.getByLabel('关卡 JSON 源数据').inputValue());};
const snap=(name)=>page.screenshot({path:join(out,name+'.png')});
const cases=[],files=[],sizes={small:['S',22],medium:['M',26],large:['L',28]};
async function library(){await click('动物素材库');await page.locator('.art-data').waitFor();}
async function pick(a,spec){
 await click(manifest.categories.find(c=>c.categoryId===a.categoryId).name);
 await page.getByLabel('搜索动物名称或图鉴编号').fill('#'+String(a.displayNumber).padStart(3,'0'));
 await click('选择 '+a.name);
 const [letter,n]=sizes[spec];await click(letter+' '+n+'×'+n);
 await page.locator('.art-data').waitFor();assert.equal(await page.locator('.art-detail h2').innerText(),a.name);
 assert.equal(await page.locator('.art-data dd').nth(0).innerText(),n+' × '+n);
}
async function readWorking(){
 return page.evaluate(()=>new Promise((ok,no)=>{
  const req=indexedDB.open('animal-catcher-operations-v1');
  req.onerror=()=>no(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction(['workspace','published']),w=tx.objectStore('workspace').get('current'),p=tx.objectStore('published').get('current');tx.oncomplete=()=>{db.close();ok({w:w.result,p:p.result??null});};};
 }));
}
try{
 await page.goto(url);await library();
 assert.equal(await page.locator('.art-card').count(),100);
 await page.getByLabel('搜索动物名称或图鉴编号').fill('小猪');assert.equal(await page.locator('.art-card').count(),1);
 await page.getByLabel('搜索动物名称或图鉴编号').fill('');await click('选择 小猪');await page.locator('.art-data').waitFor();await snap('library');
 const ids=new Set();
 for(const a of manifest.animals){
  assert.ok(!ids.has(a.animalId));ids.add(a.animalId);
  const species=[];
  for(const key of ['small','medium','large','collection','silhouette']){
   const path=a.files[key],res=await page.request.get(new URL('/assets/animal-library/'+path,url).href);
   assert.ok(res.ok(),path);const bytes=await res.body();assert.equal(hash(bytes),hash(await readFile(join(root,path))),path);
   files.push({animalId:a.animalId,path,bytes:bytes.length,sha256:hash(bytes)});
  }
  for(const [spec,[letter,n]] of Object.entries(sizes)){
   if(cases.length)await library();
   await pick(a,spec);
   const meta=JSON.parse(await readFile(join(root,a.files.metadata))).variants[spec];
   assert.equal(Number(await page.locator('.art-data dd').nth(1).innerText()),meta.effectivePixels);
   assert.equal(await page.locator('.art-data dd').nth(2).innerText(),meta.minDeltaE00.toFixed(2));
   if(a.displayNumber%25===1&&spec==='medium')await snap('category-'+a.categoryId);
   const create=a.displayNumber%25===1;
   if(create)await click('创建关卡草稿');else{await click('应用至当前草稿');await click('确认应用图片');}
   await page.getByText('关联动物 · '+a.animalId,{exact:true}).waitFor();
   const {board,palette,id}=await levelJson();assert.deepEqual([board.width,board.height,board.cells.length],[n,n,n*n]);assert.equal(palette.length,6);
   const source=Buffer.from(originals[a.files[spec]],'base64');
   assert.equal(source.length,n*n*4);
   const counts=Array(6).fill(0);let differences=0,maskDifferences=0;
   board.cells.forEach((k,i)=>{
    assert.ok(Number.isInteger(k)&&k>=-1&&k<=5);
    const rgb=k<0?null:Buffer.from(palette[k].slice(1),'hex'),off=i*4,visible=source[off+3]!==0;
    if((k>=0)!==visible)maskDifferences++;
    if(k<0?visible:source[off+3]!==255||!source.subarray(off,off+3).equals(rgb))differences++;
    if(k>=0)counts[k]++;
   });
   assert.equal(differences,0,a.name+letter);assert.equal(maskDifferences,0);assert.ok(counts.every(Boolean));
   cases.push({animalId:a.animalId,name:a.name,number:a.displayNumber,category:a.categoryId,spec,width:n,height:n,action:create?'create':'confirmed-replace',draftId:id,visible:n*n-board.cells.filter(k=>k<0).length,transparent:board.cells.filter(k=>k<0).length,palette,counts,minDeltaE00:meta.minDeltaE00,differences,maskDifferences});
   species.push(letter);
  }
  if(a.displayNumber%10===0)console.log('Verified',cases.length,'browser draft imports');
 }
 assert.equal(cases.length,300);assert.equal(files.length,500);assert.equal(new Set(files.map(f=>f.path)).size,500);
 await save('lossless-imports.json',{browser:browser.version(),cases:cases.length,totalCells:cases.reduce((s,c)=>s+c.width*c.height,0),effective:cases.reduce((s,c)=>s+c.visible,0),differences:cases.reduce((s,c)=>s+c.differences,0),oracle:'Pillow RGBA at every coordinate vs actual editor JSON',results:cases});
 await save('production-assets.json',{visited:files.length,files});
 const pig=manifest.animals.find(a=>a.name==='小猪'),cow=manifest.animals.find(a=>a.name==='奶牛');
 await library();await pick(pig,'small');await click('创建关卡草稿');const first=await levelJson();
 await library();await pick(cow,'medium');await click('应用至当前草稿');await snap('confirm-replace');await page.getByRole('dialog').getByRole('button',{name:'取消'}).click();
 await click('关卡制作');assert.deepEqual(await levelJson(),first);
 await library();await pick(cow,'medium');await click('应用至当前草稿');await click('确认应用图片');assert.equal((await levelJson()).board.width,26);
 await click('撤销');assert.deepEqual((await levelJson()).board,first.board);await page.getByText('关联动物 · '+pig.animalId,{exact:true}).waitFor();
 await click('重做');await page.getByText('关联动物 · '+cow.animalId,{exact:true}).waitFor();await click('撤销');await click('保存');
 await page.reload();assert.deepEqual((await levelJson()).board,first.board);await page.getByText('关联动物 · '+pig.animalId,{exact:true}).waitFor();
 await tab('可视化画布');const canvas=page.getByRole('img',{name:'22乘22可编辑像素画布'});
 const idx=first.board.cells.indexOf(-1),box=await canvas.boundingBox();
 await canvas.click({position:{x:(idx%22+.5)*box.width/22,y:(Math.floor(idx/22)+.5)*box.height/22}});
 assert.notDeepEqual((await levelJson()).board,first.board);await click('撤销');
 await click('使用原规则生成捕捉球');await page.getByText('正式协议通过',{exact:true}).waitFor();
 const generated=await levelJson();assert.ok(generated.queue.flat().length>1);
 await tab('捕捉球队列');await page.locator('.qe-ball').first().click();await click('↓ 下移');assert.notDeepEqual((await levelJson()).queue,generated.queue);await click('撤销');
 await tab('捕捉球队列');await page.getByLabel('绑定编辑模式',{exact:false}).check();
 const balls=page.locator('.qe-ball');await balls.first().click();await page.getByRole('button',{name:/捕捉球 .*第 2 列第 1 排/}).click();
 const bound=await levelJson();assert.ok(bound.queue.flat().some(x=>x.bond));await click('撤销');
 await click('使用共享规则求解');await page.getByText('已找到可重放的通关路径',{exact:true}).waitFor();
 const solve=await page.locator('.check-result').innerText();await tab('关卡分析');await click('载入当前通关证明');await page.locator('.analysis-kpis').waitFor({timeout:90000});
 await page.locator('.analysis-progress').waitFor({state:'hidden',timeout:90000});const analysis=await page.locator('.analysis-kpis').innerText();
 await library();await pick(pig,'small');await click('应用图鉴图片与剪影');await page.getByText(pig.name+'的图鉴图片和剪影已保存至工作目录。',{exact:true}).waitFor();
 const atlas=await readWorking(),record=atlas.w.animals.find(a=>a.animalId===pig.animalId);
 assert.equal(atlas.w.entries.length,0);assert.ok(!atlas.p?.entries?.length);
 for(const [key,id] of [['collection',record.image],['silhouette',record.silhouette.assetId]]){
  assert.equal(hash(Buffer.from(atlas.w.assets[id].dataUrl.split(',')[1],'base64')),hash(await readFile(join(root,pig.files[key]))));
 }
 await click('应用图鉴图片与剪影');await page.getByRole('dialog',{name:'确认操作'}).getByRole('button',{name:'取消'}).click();await page.waitForFunction(()=>!document.querySelector('.art-atlas button').disabled);
 assert.deepEqual((await readWorking()).w,atlas.w);
 await click('应用图鉴图片与剪影');await page.getByRole('dialog',{name:'确认操作'}).getByRole('button',{name:'确定'}).click();await page.getByText(pig.name+'的图鉴图片和剪影已保存至工作目录。',{exact:true}).waitFor();
 await snap('atlas');
 await click('正式关卡管理');await click('从草稿创建正式关卡');await page.locator('.ops-row').first().waitFor();
 const entries=(await readWorking()).w.entries;assert.equal(entries.length,1);assert.equal(entries[0].animalId,pig.animalId);assert.equal(entries[0].enabled,false);
 await library();await pick(pig,'small');assert.match(await page.locator('.art-link-status').innerText(),/工作目录 1 \/ 已发布目录 0/);
 await page.getByLabel('仅看尚未制作正式关卡').check();assert.equal(await page.locator('.art-card').count(),0);
 await page.getByLabel('搜索动物名称或图鉴编号').fill('');await page.getByRole('navigation',{name:'素材分类'}).getByRole('button',{name:'全部',exact:true}).click();assert.equal(await page.locator('.art-card').count(),99);
 await click('正式关卡管理');await page.getByRole('button',{name:/动物资料库 ·/}).click();await click('编辑动物 '+pig.name);
 for(const [alt,key] of [['完整图鉴图片','collection'],['动物剪影','silhouette']]){
  const src=await page.locator('.ops-art').getByAltText(alt).getAttribute('src');
  assert.equal(hash(Buffer.from(src.split(',')[1],'base64')),hash(await readFile(join(root,pig.files[key]))));
 }
 await library();await pick(pig,'large');
 const route='**/'+pig.files.medium;let injected=false;
 await page.route(route,r=>{if(!injected&&r.request().resourceType()==='fetch'){injected=true;return r.fulfill({status:503,body:'temporary test failure'});}return r.continue();});
 await click('M 26×26');await page.getByRole('alert').filter({hasText:'503'}).waitFor();
 assert.ok(await btn('创建关卡草稿').isDisabled());await page.unroute(route);await click('重试');await page.locator('.art-data').waitFor();
 assert.equal(await page.locator('.art-data dd').first().innerText(),'26 × 26');
 assert.ok(!(await readWorking()).p?.entries?.length);assert.deepEqual(errors,[]);
 await save('workflow.json',{browser:browser.version(),base:url,uniqueAnimals:ids.size,browserImports:cases.length,created:cases.filter(c=>c.action==='create').length,confirmedReplacements:cases.filter(c=>c.action!=='create').length,zeroEntryBeforeManualPromotion:true,atlasExactBytes:true,animalManagementDisplaysExactPair:true,retryAfterAssetFailure:true,atlasOverwriteCancelAndAccept:true,undoRedoAssociation:true,associationAfterReload:true,edited:true,balls:generated.queue.flat().length,bondedBalls:bound.queue.flat().filter(b=>b.bond).length,solve,analysis,manuallyStagedEntry:entries[0].levelId,published:0,unmadeAfterStaging:99,pageErrors:errors});
 console.log('PASS: 500 assets, 300 lossless UI imports, atlas, draft history, workflows and no publication.');
}finally{await browser.close();}
