// Run against an isolated, seeded V0.24.1 test deployment. All edits are made through the UI.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';

if(!process.env.ADMIN_ORIGIN||!process.env.QA_ACCOUNTS_FILE)throw Error('Set ADMIN_ORIGIN and QA_ACCOUNTS_FILE to a disposable seeded deployment and its private accounts file.');
const origin=new URL(process.env.ADMIN_ORIGIN).origin,out=resolve(process.env.ADMIN_REPORT_DIR||'docs/v0241/admin');
const accounts=JSON.parse(await readFile(process.env.QA_ACCOUNTS_FILE,'utf8'));
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:process.env.BROWSER_CHANNEL||'chrome'});
await mkdir(out,{recursive:true});
const context=await browser.newContext({viewport:{width:1440,height:960},locale:'zh-CN',timezoneId:'Asia/Shanghai'});
const page=await context.newPage();
page.setDefaultTimeout(20000);
const evidence={started:new Date().toISOString(),origin,browser:browser.version(),platform:process.platform,checks:[],screenshots:[],pageErrors:[]};
const check=s=>evidence.checks.push(s);
page.on('pageerror',err=>evidence.pageErrors.push(err.name+': '+err.message.slice(0,180)));
const btn=(name,sc=page)=>sc.getByRole('button',{name,exact:true});
const dlg=()=>page.getByRole('dialog');
const close=async()=>{await btn('关闭面板',dlg()).click();await dlg().waitFor({state:'hidden'});};
const nav=async(name)=>{await page.getByRole('navigation',{name:'主导航'}).getByRole('link',{name,exact:true}).click();};
async function shot(name){
  const mask=[page.locator('.account-info strong, table[aria-label="发布历史"] tbody td:nth-child(4)')];
  await page.screenshot({path:resolve(out,name+'.png'),mask,maskColor:'#536757'});
  evidence.screenshots.push(name+'.png');
}
async function api(path,expected=200){
  const res=await context.request.get(origin+'/api/'+path);assert.equal(res.status(),expected,path);
  return (await res.json()).data;
}
const catalog=()=>api('admin/content');
const current=()=>api('public/current');
const manifest=async id=>(await api('public/releases/'+id)).manifest;
const jsonFile=(name,data)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
const checkedImage=async locator=>locator.evaluate(async img=>{
  if(!img.complete)await img.decode();return img.naturalWidth>0 && img.naturalHeight>0;
});
async function login(role){
  await page.getByLabel('管理员账号').fill(accounts[role].username);
  await page.getByLabel('密码',{exact:true}).fill(accounts[role].password);
  await btn('登录后台').click();
}
const levelRow=id=>page.getByRole('table',{name:'正式关卡表'}).getByRole('row').filter({hasText:id}).first();
async function findLevel(id){await page.getByLabel('搜索关卡').fill(id);await levelRow(id).waitFor();}
async function detail(id){await findLevel(id);await btn('详情',levelRow(id)).click();await dlg().getByLabel('查看版本').waitFor();}
async function afterMutation(name,selector=''){
  const r=await page.waitForResponse(res=>res.url().endsWith('/api/admin/'+name)&&res.request().method()==='POST');
  assert.equal(r.status(),200, name+' '+r.status());if(selector)await page.getByText(selector,{exact:true}).waitFor();await dlg().waitFor({state:'hidden'});return (await r.json()).data;
}
async function confirmMutation(endpoint,label){
  const p=afterMutation(endpoint);await btn(label,dlg()).click();return p;
}
async function entryFromUI(id){
  await detail(id);
  const download=page.waitForEvent('download');
  await btn('导出此版本 JSON',dlg()).click();
  const file=await download;
  const stream=await file.createReadStream();const buffers=[];for await(const part of stream)buffers.push(part);
  const entry=JSON.parse(Buffer.concat(buffers));assert.equal(entry.levelId,id);assert.ok(entry.proof.path.length);
  await close();return entry;
}
async function uploadEntries(payloads,mode='ok'){
  await btn('导入关卡').click();await dlg().getByLabel('关卡 JSON 文件').setInputFiles(payloads);
  await dlg().getByText(/待导入 \d+ 关/).waitFor();
  if(mode==='ok')return confirmMutation('levels/import','校验并导入');
  const p=page.waitForResponse(r=>r.url().endsWith('/api/admin/levels/import')&&r.request().method()==='POST');
  await btn('校验并导入',dlg()).click();const response=await p;
  assert.equal(response.status(),422);await dlg().getByRole('alert').waitFor();
  const msg=await dlg().getByRole('alert').innerText();await close();return msg;
}
async function setEnabled(row){
  await findLevel(row.levelId);await btn(row.enabled?'停用':'启用',levelRow(row.levelId)).click();
  await confirmMutation('levels/configure',row.enabled?'确认停用':'确认启用');
}
async function animalDetail(a){await btn('查看'+a.name+'资料').click();await dlg().getByLabel('资料版本').waitFor();}
async function setAnimalEnabled(animal,enabled){
  await animalDetail(animal);await dlg().getByLabel('启用动物').setChecked(enabled);await confirmMutation('animals/edit','保存资料');
}
let phase='初始化';
try{
  await page.goto(origin+'/#/levels');await login('admin');
  await page.getByRole('heading',{name:'正式关卡目录'}).waitFor();
  const content=await catalog(), initial=await current(),before=await manifest(initial.releaseId);
  assert.equal(content.levels.length,100);assert.equal(content.animals.length,100);
  const a=content.levels.find(l=>l.levelId===before.levels[0].levelId),b=content.levels.find(l=>l.levelId===before.levels[1].levelId),c=before.levels[2];
  assert.ok(a.enabled&&b.enabled,'Use seeded enabled content for this acceptance test');
  const animal=content.animals.find(x=>x.animalId===a.animalId), category=content.categories.find(x=>x.categoryId===animal.categoryId);
  evidence.startingRelease={releaseId:initial.releaseId,sha256:initial.sha256,levels:before.levels.length};
  await shot('levels');
  phase='筛选与像素';
  await page.getByLabel('动物分类').selectOption(category.categoryId);
  await page.getByLabel('难度').selectOption(a.rating||'未评级');
  await page.getByLabel('发布状态').selectOption(a.version===a.publishedVersion?'已发布':'待更新');
  await findLevel(a.levelId);assert.equal(await page.getByRole('table',{name:'正式关卡表'}).getByRole('row').count(),2);
  const actualPixels=await levelRow(a.levelId).locator('canvas').evaluate(canvas=>{
    const d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    return {w:canvas.width,h:canvas.height,colors:[...Array(d.length/4)].map((_,i)=>d[i*4+3]?'#'+Array.from(d.slice(i*4,i*4+3),v=>v.toString(16).padStart(2,'0')).join(''):null)};
  });
  assert.equal(actualPixels.w,a.thumbnailPixels.width);assert.equal(actualPixels.h,a.thumbnailPixels.height);
  assert.deepEqual(actualPixels.colors,a.thumbnailPixels.cells.map(i=>i<0?null:a.thumbnailPixels.palette[i].toLowerCase()));
  check('100关、100动物；名称/ID、分类、难度和状态组合筛选；缩略图逐像素等于服务端关卡画布');
  for(const label of ['动物分类','难度','发布状态'])await page.getByLabel(label).selectOption('');
  phase='关卡导入与版本';
  const first=await entryFromUI(a.levelId),second=await entryFromUI(b.levelId);check('从私有历史版本导出的 JSON 含稳定 ID、原画布、捕捉球队列和对应证明');
  const testFirst={...first,name:first.name+' · 验收'},testSecond={...second,name:second.name+' · 验收'};
  const invalid=structuredClone(testFirst);invalid.proof.fingerprint='0'.repeat(64);
  const rejected=await uploadEntries([jsonFile('batch.json',[testSecond,invalid])],'invalid');
  assert.ok(rejected.includes(first.levelId));assert.equal((await catalog()).revision,content.revision);
  assert.deepEqual(await current(),initial);check('批量文件中的过期证明返回422及具体关卡ID，原子回滚首条，新旧发布指针均一致');
  await uploadEntries([jsonFile('one.json',testFirst)]);
  await uploadEntries([jsonFile('batch-a.json',first),jsonFile('batch-b.json',testSecond)]);
  await detail(a.levelId);const selection=dlg().getByLabel('查看版本');
  assert.ok(await selection.locator('option').count()>=3);
  await dlg().getByLabel('比较基准').selectOption(String(a.version+1));await dlg().locator('.diff').getByText(/目录名称/).waitFor();
  await shot('versions');
  await selection.selectOption(String(a.version));await btn('恢复此版本',dlg()).click();await confirmMutation('levels/restore','确认恢复 V'+a.version);
  const versions=(await api('admin/levels/'+a.levelId)).versions;
  assert.ok(versions.length>=4);assert.ok(versions.find(v=>v.version===a.version));
  check('单个、两个文件批量导入，工作版本递增，历史版本差异及恢复为新版本均已验证');
  // Restore the other imported name using a real historical copy too.
  await detail(b.levelId);await dlg().getByLabel('查看版本').selectOption(String(b.version));await btn('恢复此版本',dlg()).click();await confirmMutation('levels/restore','确认恢复 V'+b.version);
  await findLevel(a.levelId);await btn('排序',levelRow(a.levelId)).click();await dlg().getByLabel('目标位置').fill('3');await confirmMutation('levels/order','保存顺序');
  await setEnabled(b);check('通过对话框排序和停用，当前正式版本维持开局指针');
  phase='动物资料与上传';
  await nav('动物资料');await btn(category.name).click();await page.getByLabel('搜索动物').fill(String(animal.displayNumber).padStart(3,'0'));
  await animalDetail(animal);assert.ok(await checkedImage(dlg().getByAltText(animal.name+' 图鉴图片',{exact:true})));
  await dlg().getByLabel('动物介绍').fill(animal.description+' · 验收');await confirmMutation('animals/edit','保存资料');await animalDetail(animal);
  const badFile={name:'damaged.png',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10,0])};
  await dlg().getByLabel('选择 PNG').setInputFiles(badFile);
  const badResponse=page.waitForResponse(r=>r.url().endsWith('/api/admin/animals/upload')&&r.request().method()==='POST');
  await btn('确认上传图鉴图片',dlg()).click();assert.equal((await badResponse).status(),422);await dlg().getByRole('alert').waitFor();
  const target=dlg().getByAltText(animal.name+' 图鉴图片',{exact:true});
  const bitmap=await target.evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);return c.toDataURL('image/png').split(',')[1];});
  const bytes=Buffer.from(bitmap,'base64'),sha=createHash('sha256').update(bytes).digest('hex');
  await dlg().getByLabel('选择 PNG').setInputFiles({name:'reencoded.png',mimeType:'image/png',buffer:bytes});
  await dlg().getByText('reencoded.png',{exact:false}).waitFor();await confirmMutation('animals/upload','确认上传图鉴图片');
  const nextAnimal=(await catalog()).animals.find(v=>v.animalId===animal.animalId);assert.equal(nextAnimal.assets.collection,sha);assert.ok(nextAnimal.version>animal.version);
  await animalDetail(animal);await dlg().getByLabel('资料版本').selectOption(String(animal.version));assert.ok((await dlg().getByAltText(animal.name+' 图鉴图片',{exact:true}).getAttribute('src')).endsWith(animal.assets.collection));
  await shot('animal-history');await close();await page.getByLabel('搜索动物').fill('');await btn('全部动物').click();await shot('animals');
  check('按图鉴编号和分类筛选，关联关卡、介绍编辑、损坏PNG拦截、同画面重编码图鉴上传、历史素材回看');
  await setAnimalEnabled(animal,false);await nav('发布管理');
  await btn('发布前预览').click();await dlg().getByRole('alert').waitFor();assert.ok((await dlg().getByRole('alert').innerText()).includes(a.levelId));await close();
  assert.deepEqual(await current(),initial);check('启用关卡引用停用动物时门禁拦截预览，线上指针不变');
  await nav('动物资料');await page.getByLabel('搜索动物').fill(animal.name);await setAnimalEnabled(animal,true);
  phase='整版发布与回滚';
  await nav('发布管理');await btn('发布前预览').click();await dlg().getByText('服务端校验通过').waitFor();
  await dlg().getByLabel('发布说明').fill('V0.24.1 隔离验收 · 排序、上下架与动物资料');await shot('preview');
  await confirmMutation('releases/publish','确认正式发布');
  const released=await current();assert.notEqual(released.releaseId,initial.releaseId);
  const next=await manifest(released.releaseId);assert.ok(!next.levels.find(v=>v.levelId===b.levelId));assert.ok(next.levels.findIndex(v=>v.levelId===a.levelId)>next.levels.findIndex(v=>v.levelId===c.levelId));
  assert.equal(next.animals.find(v=>v.animalId===animal.animalId).assets.collection,sha);
  const pub=await api('public/releases/'+released.releaseId+'/levels/'+a.levelId+'/'+next.levels.find(v=>v.levelId===a.levelId).version);
  assert.deepEqual(Object.keys(pub).sort(),['levelId','version','level','sha256'].sort());
  assert.deepEqual(pub.level.board,first.level.board);assert.ok(!JSON.stringify(pub).includes('"proof"'));
  assert.ok(!JSON.stringify(next).match(/"publishedBy"|"proof"|"adminId"|"analysisSummary"/));
  const rr=id=>page.getByRole('table',{name:'发布历史'}).getByRole('row').filter({has:page.getByText('R'+id,{exact:true})});
  await shot('releases');await btn('查看清单',rr(released.releaseId)).click();await dlg().getByText('动物目录版本',{exact:false}).waitFor();await shot('manifest');await close();
  await btn('回滚至此版',rr(initial.releaseId)).click();await confirmMutation('releases/rollback','确认回滚 R'+initial.releaseId);
  assert.deepEqual(await current(),initial);assert.deepEqual(await manifest(initial.releaseId),before);assert.equal((await manifest(released.releaseId)).releaseId,released.releaseId);
  check('生产入口实际发布及回滚；新版本排序、禁用状态、图鉴摘要正确，回滚后原清单逐字段一致且历史发布保留');
  check('公开关卡与清单仅含公开字段；导出数据原画布不变');
  // Leave a usable working catalogue for other acceptance sessions, without touching the active release.
  await nav('关卡管理');await setEnabled({...b,enabled:false});await findLevel(a.levelId);await btn('排序',levelRow(a.levelId)).click();await dlg().getByLabel('目标位置').fill(String(a.sortOrder));await confirmMutation('levels/order','保存顺序');
  await nav('动物资料');await page.getByLabel('搜索动物').fill(animal.name);await animalDetail(animal);
  await dlg().getByLabel('动物介绍').fill(animal.description);await confirmMutation('animals/edit','保存资料');
  if(sha!==animal.assets.collection){
    await animalDetail(animal);const oldImage=await context.request.get(origin+'/api/admin/assets/'+animal.assets.collection);
    await dlg().getByLabel('选择 PNG').setInputFiles({name:'original.png',mimeType:'image/png',buffer:await oldImage.body()});
    await dlg().getByText('original.png',{exact:false}).waitFor();await confirmMutation('animals/upload','确认上传图鉴图片');
  }
  phase='权限与最终状态';
  await btn('退出登录').click();await page.getByLabel('管理员账号').waitFor();await api('admin/content',401);await login('viewer');
  await nav('关卡管理');await page.getByRole('heading',{name:'正式关卡目录'}).waitFor();assert.equal(await btn('导入关卡').count(),0);assert.equal(await btn('停用').count(),0);
  await api('admin/levels/'+a.levelId,403);
  const me=await api('auth/me'), denied=await context.request.post(origin+'/api/admin/releases/publish',{headers:{'X-CSRF-Token':me.csrfToken},data:{revision:0,note:'viewer-check'}});
  assert.equal(denied.status(),403);await btn('退出登录').click();
  assert.deepEqual(await current(),initial);assert.deepEqual(evidence.pageErrors,[]);
  check('匿名读取后台返回401，只读账号不显示写操作，直接访问证明或发布返回403');
  evidence.published={releaseId:released.releaseId,levels:next.levels.length,animals:next.animals.length,assetSha256:sha};
  evidence.restored={releaseId:initial.releaseId,originalManifestIdentical:true,workingLevelOrderAndActivationRestored:true};
  evidence.finished=new Date().toISOString();await writeFile(resolve(out,'result.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log('Passed browser checks:',evidence.checks.length,'screenshots:',evidence.screenshots.length);
}catch(e){
  console.error('Browser check phase:',phase);
  throw e;
}finally{await browser.close();}
