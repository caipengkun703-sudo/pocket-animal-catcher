// Exercise the real editor in a fresh (non-persistent) profile; never publish.
import {adoptVisibleBonds,hasBondRules,assertPublicationBonds} from '../../../packages/visible-bonds/authoring.mjs';
import {replayPath} from '../../../packages/analysis/index.mjs';
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const browser=await chromium.launch({channel:'chrome'});
const path='samples/v1210/', report={browser:browser.version(),files:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1480,height:980}});
 page.setDefaultTimeout(45000);
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('dialog',dialog=>dialog.accept());
 const get=f=>JSON.parse(readFileSync(path+f,'utf8'));
 const tab=name=>page.getByRole('tab',{name}).click();
 const open=async()=>{await tab('JSON 编辑');return JSON.parse(await page.getByLabel('关卡 JSON 源数据').inputValue())};
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/editor/');
 await page.getByRole('button',{name:'新建',exact:true}).click();
 await page.getByRole('button',{name:'创建草稿',exact:true}).click();
 for(const art of get('qa/art.json')){
   const {id,width,height}=art;
   await tab('图片生成');
   await page.getByLabel('选择动物图片').setInputFiles(resolve(path+'art/'+id+'.png'));
   await page.getByText('无损校验通过',{exact:true}).waitFor();
   assert.match(await page.locator('.native-metrics').innerText(),/差异 0 像素/);
   await page.getByRole('button',{name:'创建新关卡草稿',exact:true}).click();
   const native=await open();
   assert.equal(native.board.width,width);assert.equal(native.board.height,height);
   const rgb=native.board.cells.map(k=>native.palette[k]?.toUpperCase()??'.');
   assert.deepEqual(rgb,Array.from(get('art/'+id+'.json').rows.join(''),v=>art.palette[v]??'.'));
   const row={id,width,height,rgbaDifferences:0};report.files.push(row);
   console.log(id,'PNG OK')
   if(process.argv.includes('--png-only'))continue;
   const file='data/new/'+id+'.json',level=get(file);
   const source=page.getByLabel('导入草稿或正式关卡');
   await source.setInputFiles(resolve(path+file));
   await page.getByText('已导入为新的独立草稿，重复编号已避让。',{exact:true}).first().waitFor();
   const imported=await open();
   assertPublicationBonds(level);
   const draft=adoptVisibleBonds(level);
   if(!level.rules.bondPolicy) assert.equal(hasBondRules(level),false);
   const proof=get('data/new/'+id+'.proof.json');
   const importedFrames=replayPath(imported,proof.path).frames;
   assert.equal(importedFrames.at(-1).status,'win');
   assert.equal(importedFrames.at(-1).remainingPixels,0);
   const original=replayPath(level,proof.path).frames;
   assert.deepEqual(importedFrames.map(f=>[f.column,f.remainingPixels,f.selected,f.status]),original.map(f=>[f.column,f.remainingPixels,f.selected,f.status]));
   Object.assign(row,{editorDefaultPolicy:!level.rules.bondPolicy,policy:imported.rules.bondPolicy,steps:proof.path.length,traceEquivalent:true});
   for(const k of ['name','board','palette','queue','rules','generation'])assert.deepEqual(imported[k],draft[k],id+' '+k);
   Object.assign(row,{file,importedAs:imported.id,order:imported.order,queueMatch:true,boardMatch:true,rulesMatchAfterDraftImport:true});
   console.log(id,'JSON OK');
 }
 assert.deepEqual(report.errors,[]);
 report.passed=true;
}finally{
 await browser.close();await server.close();
 writeFileSync(path+'qa/editor'+(process.argv.includes('--png-only')?'-native':'')+'.json',JSON.stringify(report,null,2)+'\n')
}
