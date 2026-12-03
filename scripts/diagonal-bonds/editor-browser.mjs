import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {context,replayPath} from '../../packages/analysis/index.mjs';
import {DIAGONAL_BOND_POLICY,canActivateDiagonal} from '../../packages/visible-bonds/index.mjs';
import {readDiagonalEntries} from './release-entries.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const out=join(root,process.env.AC_QA_OUTPUT ?? 'docs/v0262.1/diagonal','editor');
const entry=(await readDiagonalEntries()).find(e=>e.sortOrder===5);
await mkdir(out,{recursive:true});
const cache=await mkdtemp(join(tmpdir(),'animal-diagonal-editor-'));
const server=await createServer({root,cacheDir:cache,logLevel:'error',server:{host:'127.0.0.1',port:0}});
let browser,page;
try {
  await server.listen();
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome',headless:true});
  page=await browser.newPage({viewport:{width:1600,height:1000},acceptDownloads:true});
  page.setDefaultTimeout(20000);
  const errors=[],workers=[],checks=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('worker',w=>workers.push(new URL(w.url()).pathname));
  const button=name=>page.getByRole('button',{name,exact:true});
  const tab=name=>page.getByRole('tab',{name,exact:true}).click();
  const upload=level=>page.getByLabel('导入草稿或正式关卡').setInputFiles({name:'005.level.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(level))});
  async function current(){await tab('JSON 编辑');return JSON.parse(await page.getByLabel('关卡 JSON 源数据').inputValue());}
  const queue=()=>tab('捕捉球队列');
  const ball=id=>page.locator('.qe-ball[data-ball-id="'+id+'"]');
  const shot=name=>page.screenshot({path:join(out,name+'.png')});
  await page.goto(server.resolvedUrls.local[0]+'editor/');
  await upload(entry.level);
  await page.getByRole('heading',{name:/黑熊/}).first().waitFor();
  const imported=await current();assert.equal(imported.rules.bondPolicy,DIAGONAL_BOND_POLICY);
  assert.deepEqual(imported.queue,entry.level.queue);
  await queue();
  for(const [col,lane] of imported.queue.entries())for(const [row,b] of lane.entries()){
    if(!b.bond)continue;
    const c=imported.queue.findIndex(l=>l.some(o=>o.id===b.bond));
    const r=imported.queue[c].findIndex(o=>o.id===b.bond);
    assert.match(await ball(b.id).innerText(),canActivateDiagonal({column:col,row},{column:c,row:r})?/开局激活/:/待激活/);
  }
  const x=imported.queue.findIndex((l,i)=>i<3 && !l[0].bond && !imported.queue[i+1][0].bond && !imported.queue[i+1][1].bond);
  assert.ok(x>=0);
  const [a,b,c]=[imported.queue[x][0].id,imported.queue[x+1][0].id,imported.queue[x+1][1].id];
  await page.getByLabel('绑定编辑模式（暂停拖拽）').check();
  await ball(a).click();await ball(b).click();
  await page.getByRole('alert').filter({hasText:'斜对角'}).first().waitFor();
  await shot('01-horizontal-rejected');
  assert.deepEqual(await current(),imported);
  checks.push('rejected visible first-row horizontal pair without changing draft');
  await queue();await page.getByLabel('绑定编辑模式（暂停拖拽）').check();
  await ball(a).click();await ball(c).click();
  assert.match(await ball(a).innerText(),/开局激活/);assert.match(await ball(c).innerText(),/开局激活/);
  await shot('02-created-diagonal');
  const legal=await current();
  assert.equal(legal.queue[x][0].bond,c);assert.equal(legal.queue[x+1][1].bond,a);
  await button('撤销').click();
  assert.deepEqual((await current()).queue,imported.queue);
  checks.push('created reciprocal active diagonal and restored original queue with undo');
  const illegal=structuredClone(entry.level);illegal.queue[x][0].bond=b;illegal.queue[x+1][0].bond=a;
  await upload(illegal);await page.getByRole('alert').filter({hasText:'斜对角'}).first().waitFor();
  assert.deepEqual((await current()).queue,imported.queue);
  assert.equal(await button('导出关卡').isDisabled(),true);
  checks.push('malformed import rejected, unsolved export disabled');
  await page.locator('.budget-field input').fill('50000');await button('使用共享规则求解').click();
  await page.getByText('已找到可重放的通关路径',{exact:true}).waitFor({timeout:90000});
  const download=page.waitForEvent('download');await button('导出关卡').click();
  const exported=JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.deepEqual(exported.queue,imported.queue);assert.equal(exported.rules.bondPolicy,DIAGONAL_BOND_POLICY);
  const proof=page.locator('.check-result');
  await proof.locator('summary').click();
  const path=(await proof.locator('.solution-path').innerText()).split('·').map(s=>Number(s.trim())-1);
  const ctx=context(exported);assert.ok(ctx.rules.validateSolution(ctx.initial,path).valid);
  checks.push('solver Worker solved current draft; exported level replays under diagonal rules');
  await tab('关卡分析');await button('载入当前通关证明').click();
  await page.getByLabel('回放完整队列').waitFor();
  await page.locator('details:has(.analysis-json) summary').click();
  const frame=async()=>JSON.parse(await page.getByLabel('当前引擎状态 JSON').innerText());
  const baseline=replayPath(exported,path);
  assert.deepEqual((await frame()).state,baseline.frames[0].state);
  await button('下一步').click();assert.deepEqual((await frame()).state,baseline.frames[1].state);
  await button('跳至通关').click();const final=await frame();
  assert.equal(final.status,'win');assert.deepEqual(final.state,baseline.frames.at(-1).state);
  await shot('03-worker-win');
  assert.deepEqual(errors,[]);assert.ok(workers.some(w=>w.includes('solver.worker')));assert.ok(workers.some(w=>w.includes('analysis.worker')));
  checks.push('analysis Worker agrees at start, first move and win');
  await writeFile(join(out,'report.json'),JSON.stringify({browser:browser.version(),viewport:page.viewportSize(),levelId:entry.levelId,
    sourceFingerprint:entry.proof.fingerprint,policy:imported.rules.bondPolicy,checks,workers,proofPath:path,errors},null,2));
  console.log('PASS Chrome editor: '+checks.join('; '));
}catch(error){
  if(page){console.error((await page.locator('body').innerText()).slice(-4000));await page.screenshot({path:join(cache,'failure.png')});}
  throw error;
}finally{await browser?.close();await server.close();await rm(cache,{recursive:true,force:true});}
