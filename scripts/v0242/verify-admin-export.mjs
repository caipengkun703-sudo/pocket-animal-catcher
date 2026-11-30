// Read-only content acceptance on a real local management deployment. Only login/logout updates sessions.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {unzipSync} from 'fflate';
import {baselineContentFiles} from './baseline-content.mjs';

const origin=new URL(process.env.ADMIN_ORIGIN || 'http://127.0.0.1:8080').origin;
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))throw Error('需指定本地验收后台');
if(!process.env.QA_ACCOUNTS_FILE)throw Error('请设置 QA_ACCOUNTS_FILE 指向私有测试账号。');
const {admin}=JSON.parse(await readFile(process.env.QA_ACCOUNTS_FILE,'utf8'));
const target=resolve(process.env.EXPORT_REPORT_DIR || 'docs/v0242/resources');
await mkdir(target,{recursive:true});
const ids=(process.env.EXPORT_RELEASE_IDS || '1').split(',').map(Number);
assert.ok(ids.length && ids.every(n=>Number.isSafeInteger(n)&&n>0));
const baseline=await baselineContentFiles();
const hash=value=>createHash('sha256').update(value).digest('hex');
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:process.env.BROWSER_CHANNEL||'chrome'});
const context=await browser.newContext({viewport:{width:1440,height:960},locale:'zh-CN',acceptDownloads:true});
const page=await context.newPage();
const result={start:new Date().toISOString(),origin,browser:browser.version(),releases:[],errors:[]};
page.on('pageerror',e=>result.errors.push(e.message));
try{
  await page.goto(origin);
  await page.getByLabel('管理员账号').fill(admin.username);
  await page.getByLabel('密码',{exact:true}).fill(admin.password);
  await page.getByRole('button',{name:'登录后台',exact:true}).click();
  await page.getByRole('navigation',{name:'主导航'}).getByRole('link',{name:'发布管理',exact:true}).click();
  const fetchData=async path=>{
    const response=await context.request.get(origin+'/api/public/'+path);
    assert.equal(response.status(),200,path);return (await response.json()).data;
  };
  const original=await fetchData('current');
  for(const id of ids) {
    const row=page.getByRole('table',{name:'发布历史'}).getByRole('row').filter({has:page.getByText('R'+id,{exact:true})});
    await row.getByRole('button',{name:'查看清单'}).click();
    const dialog=page.getByRole('dialog');
    const dl=page.waitForEvent('download',{timeout:120000});
    await dialog.getByRole('button',{name:'导出游戏资源包 ZIP'}).click();
    const download=await dl;
    assert.equal(await download.failure(),null);
    assert.equal(download.suggestedFilename(),'animal-catcher-content-R'+id+'.zip');
    const zip=await readFile(await download.path());
    const files=unzipSync(zip);
    const getJson=path=>JSON.parse(Buffer.from(files[path]).toString('utf8'));
    const snapshot=await fetchData('releases/'+id), {manifest}=snapshot;
    assert.deepEqual(getJson('content/current.json'),{releaseId:id,sha256:snapshot.sha256});
    assert.deepEqual(getJson('content/releases/'+id+'/manifest.json'),snapshot);
    const expected=new Set(['content/current.json','content/releases/'+id+'/manifest.json']);
    for(const e of manifest.levels){
      const key='content/levels/'+e.sha256+'.json';
      expected.add(key);assert.equal(hash(files[key]),e.sha256);
      const data=getJson(key);assert.equal(data.id,e.levelId);
      assert.ok(!('proof' in data)&& !('referenceSolution' in data)&& !('analysisSummary' in data));
    }
    for(const a of manifest.assets){
      const key='content/assets/'+a.sha256+'.png';
      expected.add(key);assert.equal(hash(files[key]),a.sha256);assert.equal(files[key].length,a.bytes);
    }
    assert.deepEqual(Object.keys(files).sort(),[...expected].sort());
    if(id===1){
      assert.equal(baseline.size,expected.size);
      for(const [name,bytes] of baseline)assert.deepEqual(files[name],bytes,name);
      await writeFile(resolve(target,download.suggestedFilename()),zip);
      await dialog.getByText(/已导出 R1 游戏资源包/).waitFor();
      await page.screenshot({path:resolve(target,'admin-export.png'),mask:[page.locator('.account-info strong, table[aria-label="发布历史"] tbody td:nth-child(4)')]});
    }
    result.releases.push({releaseId:id,levels:manifest.levels.length,animals:manifest.animals.length,images:manifest.assets.length,
      entries:expected.size,manifestSHA256:snapshot.sha256,zipSHA256:hash(zip),zipBytes:zip.length,memberHashesVerified:true,
      identicalToBuildInputs:id===1?true:null});
    await dialog.getByRole('button',{name:'关闭面板'}).click();
  }
  assert.deepEqual(await fetchData('current'),original);
  assert.deepEqual(result.errors,[]);
  result.activeBeforeAndAfter=original;
  result.passed=true;result.finished=new Date().toISOString();
  await writeFile(resolve(target,'admin-export.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
}finally{await browser.close();}
