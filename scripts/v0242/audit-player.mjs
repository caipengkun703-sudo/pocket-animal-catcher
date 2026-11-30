// Rebuild with the Rollup module list, then measure actual distribution files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,mkdir,writeFile,rm} from 'node:fs/promises';
import {join,relative,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {playerContentFiles} from '../v0243/player-content.mjs';
import {assetPath} from '../../packages/offline-content/layout.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const distribution=resolve(root,'player-dist');
const output=resolve(process.env.PLAYER_AUDIT_DIR||resolve(root,'docs/v0250'));
const temp=await mkdtemp(join(tmpdir(),'ac242-modules-'));
const moduleList=join(temp,'modules.json');
const previous=process.env.PLAYER_MODULE_REPORT;
try {
  process.env.PLAYER_MODULE_REPORT=moduleList;
  await build({configFile:resolve(root,'vite.player.config.ts'),logLevel:'error',build:{outDir:join(temp,'dist')}});
  const modules=JSON.parse(await readFile(moduleList,'utf8'));
  const forbidden=modules.filter(m=>/^(?:editor|admin|backend|tests|scripts)\/|packages\/(?:editor-model|difficulty)|game\/(?:expert-content|remote-provider|remote-campaign|simulated-adapter)/.test(m.module));
  assert.deepEqual(forbidden,[]);
  for(const m of modules.filter(m=>m.module.startsWith('packages/analysis/')))assert.deepEqual(m.exports,['canonical']);
  const canonicalModule=modules.find(m=>m.module==='packages/analysis/index.mjs');
  const originals=await playerContentFiles();
  const manifest=JSON.parse(new TextDecoder().decode(originals.get('content/releases/1/manifest.json'))).manifest;
  const illustrated=new Set(manifest.animals.map(a=>assetPath(a.assets.collection)));
  const silhouettes=new Set(manifest.animals.map(a=>assetPath(a.assets.silhouette)));
  const audioHtml=await readFile(resolve(root,'game/index.html'),'utf8');
  const originalBgm=Buffer.from(audioHtml.match(/data:audio\/mpeg;base64,([a-z0-9+/=]+)/i)[1],'base64');
  const categories={
    hosting:{files:0,bytes:0},runtime:{files:0,bytes:0},levels:{files:0,bytes:0},indexes:{files:0,bytes:0},collection:{files:0,bytes:0},
    silhouettes:{files:0,bytes:0},nativeArt:{files:0,bytes:0},audio:{files:0,bytes:0},
    editor:{files:0,bytes:0},history:{files:0,bytes:0},analysisTools:{files:0,bytes:0},admin:{files:0,bytes:0}
  };
  const files=[];
  function classify(path) {
    if(path==='index.html'||path==='player-sw.js'||/^assets\/[^/]+\.(?:js|css)$/.test(path))return 'runtime';
    if(path==='_headers')return 'hosting';
    if(path==='media/home.mp3')return 'audio';
    if (!originals.has(path)) throw Error('Unexpected distribution entry: '+path);
    if(path.startsWith('content/levels/'))return 'levels';
    if(illustrated.has(path))return 'collection';
    if(silhouettes.has(path))return 'silhouettes';
    if(path.endsWith('.png'))return 'nativeArt';
    return 'indexes';
  }
  async function visit(dir) {
    for(const f of await readdir(dir,{withFileTypes:true})){
      const path=join(dir,f.name);
      if(f.isDirectory()){await visit(path);continue;}
      assert.ok(f.isFile());
      const name=relative(distribution,path).replaceAll('\\','/');
      const data=await readFile(path);
      assert.ok(data.equals(await readFile(join(temp,'dist',name))),'Current build and audited rebuild differ: '+name);
      const type=classify(name);
      if(originals.has(name))assert.ok(data.equals(originals.get(name)),name);
      if(type==='audio')assert.ok(data.equals(originalBgm),'Music bytes differ');
      if(type==='levels'){
        const level=JSON.parse(data);
        for(const field of ['referenceSolution','proof','analysis','analysisSummary'])assert.ok(!(field in level),name+': '+field);
      }
      if(name.endsWith('.js'))assert.doesNotMatch(data.toString(),/solveLevel|validateSolution/);
      if(type==='runtime')assert.doesNotMatch(data.toString(),/\/api\/public|\/api\/admin|expert100-v2\/release\.json|data:audio\/mpeg;base64,/);
      categories[type].files++;categories[type].bytes+=data.length;
      files.push({name,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});
    }
  }
  await visit(distribution);
  files.sort((a,b)=>a.name.localeCompare(b.name,'en'));
  assert.equal(categories.levels.files,100);assert.equal(categories.collection.files,100);assert.equal(categories.silhouettes.files,100);
  assert.equal(categories.nativeArt.files,0);assert.equal(categories.indexes.files,2);assert.equal(categories.audio.files,1);
  const totalBytes=files.reduce((n,f)=>n+f.bytes,0);
  const report={timestamp:new Date().toISOString(),directory:'player-dist',totalBytes,totalFiles:files.length,
    categories,verifiedOriginalPngs:200,verifiedOriginalBoards:100,verifiedMusicSHA256:createHash('sha256').update(originalBgm).digest('hex'),
    mp3OriginalBase64Characters:originalBgm.toString('base64').length,analysisModuleUsedOnlyForCanonicalJson:canonicalModule??null,renderedModules:modules,files};
  await mkdir(output,{recursive:true});
  await writeFile(join(output,'player-resources.json'),JSON.stringify(report,null,2)+'\n');
  const labels={hosting:'静态托管响应头配置',runtime:'游戏界面、运行代码和离线启动壳',levels:'100 个正式关卡',indexes:'版本指针与公开资源清单',collection:'图鉴展示图',silhouettes:'图鉴剪影',nativeArt:'动物原生 S、M、L 三档素材',audio:'首页音乐（原始 MP3）',editor:'编辑器独立资源',history:'历史关卡与验收报告',analysisTools:'独立求解器、难度分析工作区及 Worker',admin:'管理后台与服务端资源'};
  const summary=['# 正式玩家包体积','',
    '对 player-dist 实际文件逐个计数、计算 SHA-256，并与独立构建比对。音乐、PNG 和关卡内容单独计量。','',
    '| 类别 | 文件数 | 字节 |','| --- | ---: | ---: |',
    ...Object.entries(categories).map(([k,v])=>'| '+labels[k]+' | '+v.files+' | '+v.bytes.toLocaleString('en-US')+' |'),
    '| **合计** | **'+files.length+'** | **'+totalBytes.toLocaleString('en-US')+'** |','',
    '100 个图案、队列和六色调色板逐项来自原版 R1。200 张图鉴展示图与剪影逐字节校验。300 张编辑器原生素材保存在完整工程。首次安装会校验并缓存关卡与所有动物素材。Service Worker 单独安装游戏页面、脚本、样式和音乐。浏览器 IndexedDB 的空间开销不计入这里的静态发行字节。','',
    '首页音乐直接解码原 HTML 的 Base64 取得 MP3 文件，保留原录音。点击、吸附和通关等音效使用运行时音频合成，代码计入首行。网页提示标出当前合法选取。动态绑定和捕捉网保留引擎的可行性判断。独立难度评分和分析 Worker 未进入玩家构建，分析模块中仅保留验证清单所需的 canonical JSON 函数。','',
    '[逐文件体积、摘要和构建模块](player-resources.json)',''];
  await writeFile(join(output,'player-resources.md'),summary.join('\n'));
  console.log(JSON.stringify({files:files.length,totalBytes,categories}));
}finally{
  if(previous===undefined)delete process.env.PLAYER_MODULE_REPORT;else process.env.PLAYER_MODULE_REPORT=previous;
  await rm(temp,{recursive:true,force:true});
}