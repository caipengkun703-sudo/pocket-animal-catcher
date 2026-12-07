import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();const address='http://127.0.0.1:'+server.httpServer.address().port;
const difficulty=process.argv.includes('--difficulty-v2');
const full=process.argv.includes('--stage2');
const out=full?'docs/v0300-stage2/browser/':difficulty?'docs/v0300-stage1/difficulty-v2/web/':'docs/v0300-stage1/';
const levels=difficulty?'campaign/v0300/difficulty-v2/selected/':'campaign/v0300/stage1/levels/';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'}),report={browser:browser.version(),native:[],game:[]};
try{
  const editor=await browser.newPage({viewport:{width:1440,height:1000}});
  await editor.goto(address+'/editor/');
  const click=name=>editor.getByRole('button',{name,exact:true}).click();
  const tab=name=>editor.getByRole('tab',{name}).click();
  await click('新建');await click('创建草稿');
  const rows=full?JSON.parse(await readFile('campaign/v0300/stage2/roster.json','utf8')).animals:
    JSON.parse(await readFile('campaign/v0300/stage1/roster.json','utf8')).samples;
  for(const {animalId,width,height,name,sample} of rows){
    const source=full?(sample?'campaign/v0300/difficulty-v2/selected/':'campaign/v0300/stage2/levels/'):levels;
    const art=full&&!sample?'assets/zoo-stage2/':'assets/zoo-stage1/';
    const level=JSON.parse(await readFile(source+animalId+'.json','utf8')).level;
    await tab('图片生成');
    await editor.getByLabel('选择动物图片').setInputFiles(resolve(art+animalId+'/level.png'));
    await editor.getByText('无损校验通过',{exact:true}).waitFor();
    assert.match(await editor.locator('.native-metrics').innerText(),/差异 0 像素/);
    await click('创建新关卡草稿');
    const dimensions=await editor.locator('.canvas-dimensions').innerText();assert(dimensions.includes(width+' × '+height));
    await tab('JSON 编辑');
    const draft=JSON.parse(await editor.getByLabel('关卡 JSON 源数据').inputValue());
    assert.equal(draft.board.width,width);assert.equal(draft.board.height,height);
    assert.deepEqual(draft.board.cells.map(k=>draft.palette[k]?.toLowerCase()??''),level.board.cells.map(k=>level.palette[k]?.toLowerCase()??''));
    report.native.push({animalId,width,height,rgbaDifferences:0});
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(l=>sessionStorage.setItem('animal-catcher-editor-preview',JSON.stringify(l)),level);
    await page.goto(address+'/game/?preview=1');await page.locator('#frontStart').click();
    await page.locator('#board .pixel').first().waitFor();
    const geometry=await page.evaluate(()=>{
      const cell=document.querySelector('#board .pixel').getBoundingClientRect();
      const board=document.querySelector('#board').getBoundingClientRect();
      return {width:board.width,height:board.height,cellWidth:cell.width,cellHeight:cell.height,count:document.querySelectorAll('#board .pixel').length,
        viewport:innerHeight,queueBottom:document.querySelector('#queue').getBoundingClientRect().bottom};
    });
    assert.equal(geometry.count,width*height);assert(Math.abs(geometry.cellWidth-geometry.cellHeight)<.12,JSON.stringify(geometry));
    assert(geometry.queueBottom<=geometry.viewport+1);assert.deepEqual(errors,[]);
    report.game.push({animalId,name,...geometry});if(width!==height&&(!full||['animal-zoo-002','animal-zoo-022','animal-zoo-018'].includes(animalId)))await page.screenshot({path:out+'web-'+animalId+'.png'});
    await page.close();
  }
}finally{await browser.close();await server.close();await writeFile(out+'web-editor.json',JSON.stringify(report,null,2));}
console.table(report.game);
