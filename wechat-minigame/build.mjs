import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'vite';
import {canonical} from '../packages/analysis/index.mjs';
import {assertLevel} from '../packages/level-format/index.js';
import {verifyProof} from '../packages/operations/model.mjs';
import {playerRulesPlugin} from '../scripts/v0250/web-rules.mjs';

const project = fileURLToPath(new URL('./',import.meta.url));
const root = resolve(project,'..');
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const digest = data => createHash('sha256').update(data).digest('hex');
const format = value => JSON.stringify(value,null,2)+'\n';

/** Proofs and the difficulty search only run in the build process. */
export async function prepareContent() {
  const source = join(root,'campaign/v0251/stage1');
  const {selected} = await readJson(join(source,'selection.json'));
  const gallery = join(root,'assets/cartoon-gallery');
  const {animals} = await readJson(join(gallery,'catalog.json'));
  const entries = [];
  const images = new Map();
  for (let order=1; order<=3; order++) {
    const n = String(order).padStart(3,'0');
    const entry = await readJson(join(source,'levels',n+'.json'));
    const choice = selected.find(row => row.n===order);
    const art = animals.find(row => row.animalId===entry.animalId);
    assert.ok(art && choice,'Missing stage or gallery mapping: '+n);
    const level = assertLevel(entry.level);
    assert.equal(level.order,order);
    assert.equal(entry.sortOrder,order);
    assert.equal(entry.levelId,level.id);
    assert.equal(level.referenceSolution,undefined);
    const fingerprint = digest(canonical(level));
    assert.equal(fingerprint,choice.fingerprint);
    assert.equal(fingerprint,entry.proof.fingerprint);
    await verifyProof(entry);
    const stage = {levelId:entry.levelId,version:entry.version,fingerprint,animalId:art.animalId,
      name:art.name,category:art.category,caption:art.caption,displayNumber:art.displayNumber,level};
    for (const role of ['collection','silhouette']) {
      const path = 'assets/'+art.animalId+'-'+role+'.png';
      const png = await readFile(join(gallery,art.animalId,role+'.png'));
      assert.ok(png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
      assert.equal(png.readUInt32BE(16),512);
      assert.equal(png.readUInt32BE(20),512);
      images.set(path,png);
      stage[role]=path;
    }
    entries.push(stage);
  }
  assert.equal(images.size,6);
  return {entries,images};
}

async function textIfPresent(file) {
  try { return await readFile(file,'utf8'); }
  catch(error) { if(error.code==='ENOENT')return null; throw error; }
}

export function makeProjectConfig(template,appid) {
  if(appid==null)return {...template};
  // The format check catches paste errors. Ownership is checked by DevTools.
  const value=appid.trim();
  if(!/^wx[0-9a-f]{16}$/.test(value))throw Error('请在 appid.local.txt 中填写已注册小游戏的 AppID，或移除该本地文件后在开发者工具导入时填写。');
  return {...template,appid:value};
}

// Replace only build-owned files. Developer Tools can keep its private project settings.
async function emit(file,bytes) {
  await mkdir(dirname(file),{recursive:true});
  const tmp=file+'.'+process.pid+'.tmp';
  try {
    await writeFile(tmp,bytes);
    await rename(tmp,file);
  }finally{await rm(tmp,{force:true});}
}

export async function buildWechat({prepareOnly=false}={}) {
  const {entries,images} = await prepareContent();
  await emit(join(project,'generated/catalog.json'),JSON.stringify(entries)+'\n');
  if(prepareOnly)return;
  const out = join(project,'dist');
  const template = await readJson(join(project,'templates/project.config.json'));
  const configured = await textIfPresent(join(project,'appid.local.txt'));
  let appid = configured;
  if(appid===null){
    // Keep a valid AppID already configured by the user in the import directory.
    const prior=await textIfPresent(join(out,'project.config.json'));
    const existing=prior ? JSON.parse(prior).appid : null;
    if(typeof existing==='string' && /^wx[0-9a-f]{16}$/.test(existing))appid=existing;
  }
  const config = makeProjectConfig(template,appid);
  const require = createRequire(import.meta.url);
  const check = spawnSync(process.execPath,[require.resolve('typescript/bin/tsc'),'-p',join(project,'tsconfig.json')],{cwd:root,stdio:'inherit'});
  if(check.status!==0)throw Error('小游戏 TypeScript 检查未通过');
  const compiled = await build({
    configFile:false,root:project,publicDir:false,logLevel:'warn',plugins:[playerRulesPlugin()],
    build:{target:'es2018',write:false,sourcemap:false,minify:'esbuild',
      lib:{entry:join(project,'src/main.ts'),formats:['iife'],name:'AnimalCatcher'},
      rollupOptions:{output:{inlineDynamicImports:true}}},
  });
  const output = [compiled].flat().flatMap(result=>result.output);
  assert.equal(output.length,1,'小游戏必须产出单个原生 JS 入口');
  const chunk=output[0];
  assert.equal(chunk.type,'chunk');
  assert.equal(chunk.imports.length+chunk.dynamicImports.length,0);
  // A new DOM, editor, backend or developer-only dependency must fail the build.
  const modules=Object.keys(chunk.modules).map(id=>relative(root,id).replaceAll('\\','/'));
  for(const id of modules){
    assert.ok(!/(?:^|\/)(?:analysis|solver|admin|backend|editor|tests|scripts)(?:\/|$)/.test(id),'非玩家模块：'+id);
  }
  const files = new Map(images);
  files.set('game.json',await readFile(join(project,'templates/game.json')));
  files.set('project.config.json',Buffer.from(format(config)));
  files.set('game.js',Buffer.from(chunk.code));
  const bytes=[...files.values()].reduce((sum,value)=>sum+value.length,0);
  assert.ok(bytes<4*1024*1024,'前三关主包超过工程的 4 MiB 预算');
  for(const [file,data] of files)await emit(join(out,file),data);
  console.log('微信小游戏目录 '+out);
  console.log('V0.26.0 · 3 关 · 6 张原样 PNG · '+files.size+' 个构建文件 · '+bytes+' 字节');
  console.log(config.appid?'已采用本地配置的 AppID。':'项目未设置 AppID，请在微信开发者工具中填写自己的小游戏 AppID。');
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  await buildWechat({prepareOnly:process.argv.includes('--prepare')});
}
