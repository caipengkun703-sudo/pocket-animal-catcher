import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
const out=new URL('../../docs/difficulty-v2/editor-browser/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
const page=await browser.newPage({viewport:{width:1580,height:1040},reducedMotion:'reduce'});
page.setDefaultTimeout(45000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  await page.goto((process.env.EDITOR_ORIGIN??'http://127.0.0.1:5234')+'/editor/');
  await page.getByLabel('导入草稿或正式关卡').setInputFiles(fileURLToPath(new URL('../../campaign/expert100/levels/001.json',import.meta.url)));
  await page.getByRole('heading',{name:/小鸡/}).first().waitFor();
  await page.getByRole('tab',{name:'关卡分析',exact:true}).click();
  await button('V2 难度评估').click();const start=button('开始 V2 评估');
  assert.ok(await start.isDisabled());
  await page.getByRole('tab',{name:'可视化画布',exact:true}).click();
  await button('使用共享规则求解').click();
  await page.getByRole('tab',{name:'关卡分析',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='开始 V2 评估'&&!b.disabled));
  await page.getByLabel('V2 每种策略局数').selectOption('1000');
  await start.click();await button('取消 V2 评估').click();assert.ok(await button('导出 V2 报告').isDisabled());
  await page.getByLabel('V2 每种策略局数').selectOption('50');
  await start.click();await page.getByLabel('V2 评估结果').waitFor();
  await page.getByLabel('V2 评估结果').scrollIntoViewIfNeeded();
  await page.locator('section.v2-panel').screenshot({path:fileURLToPath(new URL('draft-assessment.png',out))});
  const [download]=await Promise.all([page.waitForEvent('download'),button('导出 V2 报告').click()]);
  const report=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.deepEqual(scoreV2(report.evidence),report.score);assert.equal(report.evidence.simulations.length,3);
  assert.ok([...report.evidence.simulations,report.evidence.lookahead].every(r=>r.runs===50));
  await writeFile(new URL('exported-report.json',out),JSON.stringify(report)+'\n');
  await page.getByLabel('V2 每种策略局数').selectOption('1000');await start.click();
  await page.getByRole('tab',{name:'可视化画布',exact:true}).click();
  const seed=page.getByLabel('生成种子',{exact:true});
  const v=Number(await seed.inputValue());await seed.fill(String((v+1)>>>0));await seed.press('Enter');await page.getByRole('tab',{name:'关卡分析',exact:true}).click();
  await page.waitForFunction(()=>{const btn=[...document.querySelectorAll('button')].find(b=>b.textContent==='开始 V2 评估');return btn?.disabled&&!document.querySelector('section.v2-panel progress')&&!document.querySelector('[aria-label="V2 评估结果"]')&&document.querySelector('section.v2-panel .notice.warning');});
  await sleep(350);assert.ok(await button('导出 V2 报告').isDisabled());assert.equal(await button('取消 V2 评估').count(),0);
  await button('V1 回放与分析').click();await page.getByLabel('分析模式').waitFor();
  assert.deepEqual(errors,[]);
  const record={browser:browser.version(),scope:'new isolated browser profile / standalone editor',
    imported:'campaign/expert100/levels/001.json',withoutProofDisabled:true,cancelled1000Run:true,
    completedRunsPerStrategy:50,revokedRunningJobOnSeedChange:true,oldReportCannotExport:true,v1ControlsAccessible:true,
    fingerprint:report.level.fingerprint,score:report.score.value,confidence:report.score.confidence,pageErrors:errors};
  await writeFile(new URL('verification.json',out),JSON.stringify(record,null,2)+'\n');
  console.log(JSON.stringify(record));
}finally{await browser.close();}
