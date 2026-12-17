import {retiredHomeFiles,rc2Textures,galleryFile,convertedGallery} from './rc2-assets.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdir,readFile,rename,rm,rmdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build,transformWithEsbuild} from 'vite';
import {canonical} from '../packages/analysis/index.mjs';
import {assertLevel} from '../packages/visible-bonds/protocol.mjs';
import {verifyProof} from '../packages/operations/model.mjs';
import {playerRulesPlugin} from '../scripts/v0250/web-rules.mjs';
import {productionAdUnits} from './production-ads.mjs';
import {packPng} from './pack-png.mjs';
import {packGalleryPng} from './pack-gallery.mjs';
import {packStage,openStage} from './packed-level.mjs';
import {playerAudioFiles} from './music.mjs';
import {readZooRelease} from '../scripts/v0300/stage2-content.mjs';
import {prepareZooContent} from './zoo-content.mjs';
import {readDiagonalEntries} from '../scripts/diagonal-bonds/release-entries.mjs';

const project = fileURLToPath(new URL('./',import.meta.url));
const root = resolve(project,'..');
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const digest = data => createHash('sha256').update(data).digest('hex');
const format = value => JSON.stringify(value,null,2)+'\n';

/** V0.26.0 compatibility fixture. Its original PNG checks remain part of the regression suite. */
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

export const releaseSource = order => order<=3 ? 'V0.26.0 / V0.25.1 stage1' : 'V0.26.2.1 / visible-diagonal-v1';
export function artPackage(order,animalId){
  if(order<=3)return 'assets';
  const match=/^animal-(domestic|forest|grassland|ocean|zoo)-(\d{3})$/.exec(animalId);
  assert(match&&+match[2]>0&&+match[2]<=25,'Unmapped gallery animal '+animalId);
  const category=['domestic','forest','grassland','ocean','zoo'].indexOf(match[1]);
  const part=1+2*category+Number(+match[2]>12);
  return 'gallery'+String(part).padStart(2,'0');
}

/** Pick the shipped boards; never ship paths, candidate data or editor analysis. */
export const readReleaseEntries=readDiagonalEntries;

export async function prepareReleaseContent(){
  const gallery=join(root,'assets/cartoon-gallery');
  const {animals}=await readJson(join(gallery,'catalog.json'));
  const byAnimal=new Map(animals.map(a=>[a.animalId,a]));
  const entries=[],images=new Map();
  const source=await readReleaseEntries();
  assert.equal(new Set(source.map(e=>e.levelId)).size,100);
  assert.equal(new Set(source.map(e=>e.animalId)).size,100);
  for(const [index,entry] of source.entries()){
    const order=index+1,level=assertLevel(entry.level);
    assert.equal(order,entry.sortOrder);assert.equal(order,level.order);
    assert.equal(level.id,entry.levelId);
    assert.equal(level.referenceSolution,undefined);
    const fingerprint=digest(canonical(level));
    assert.equal(fingerprint,entry.proof.fingerprint);
    assert.ok(await verifyProof(entry));
    const art=byAnimal.get(entry.animalId);
    assert.ok(art,'Unknown gallery ID '+entry.animalId);
    const stage={categoryId:art.categoryId,levelId:entry.levelId,version:entry.version,fingerprint,animalId:art.animalId,
      name:art.name,category:art.category,caption:art.caption,displayNumber:art.displayNumber,level};
    for(const role of ['collection','silhouette']){
      const info=art.assets[role];
      assert.equal(info.width,512);assert.equal(info.height,512);
      const bytes=await readFile(join(gallery,art.animalId,role+'.png'));
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      assert.equal(bytes.readUInt32BE(16),512);assert.equal(bytes.readUInt32BE(20),512);
      const path=artPackage(order,art.animalId)+'/'+art.animalId+'-'+role+'.png';
      images.set(path,bytes);stage[role]=path;
    }
    entries.push(stage);
  }
  assert.equal(images.size,200);
  return {entries,images};
}

export async function prepareOfficialContent(original){
  const baseline=original??await prepareReleaseContent();
  const entries=baseline.entries.slice(),images=new Map(baseline.images);
  for(const {entry,animal,assetBase} of await readZooRelease()){
    await verifyProof(entry);
    assert.equal(entries.length+1,animal.order);
    const stage={animalId:animal.animalId,name:animal.name,category:'动物园动物',categoryId:'zoo',caption:animal.caption,
      level:entry.level,levelId:entry.levelId,version:entry.version,fingerprint:entry.proof.fingerprint,
      displayNumber:animal.displayNumber,sortOrder:animal.order};
    for(const role of ['collection','silhouette']){
      const path=artPackage(animal.order,animal.animalId)+'/'+animal.animalId+'-'+role+'.png';
      const bytes=await readFile(join(root,assetBase,role+'.png'));
      assert.equal(bytes.readUInt32BE(16),512);assert.equal(bytes.readUInt32BE(20),512);
      assert(!images.has(path));images.set(path,bytes);stage[role]=path;
    }
    entries.push(stage);
  }
  for(const key of ['animalId','levelId'])assert.equal(new Set(entries.map(e=>e[key])).size,entries.length);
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

export async function buildWechat({launchR2=false,stage53=false,stage52=false,stage51=false,prepareOnly=false,devAds=false,clubAudioCheck=false,homePerf=false,zooReview=false,zooDifficulty=false,zooStage2Review=false,friendRankingEnabled=false,friendRankingReview=false}={}) {
  // Opt in explicitly. The R2 lab and the historical release target keep
  // their original boundaries, including the separate release approval.
  const trial=launchR2==='wechat-trial';
  const rc=launchR2==='wechat-rc';
  const online=rc||trial||launchR2==='authorized';
  const policy=await readJson(join(project,'ranking-release.json'));
  // RC uses the release policy, independent of the review permission.
  if(rc){
    if(policy.networkProfile!=='networked'||policy.friendRankingEnabled!==true)
      throw Error('RC 必须开启正式微信好友榜及联网配置');
    if(prepareOnly||stage51||stage52||stage53)throw Error('RC 禁止与旧版构建参数混用');
  }else if(online && (policy.networkProfile!=='networked'||policy.friendRankingEnabled!==true||(trial?policy.friendRankingReviewEnabled:policy.firstLaunchR2OnlineApproved)!==true))
    throw Error('R2 在线联调未授权');
  if(!online&&typeof launchR2!=='boolean')throw Error('无效的 R2 构建参数');
  if(launchR2)stage53=true;
  if(stage53 && (stage52||stage51))throw Error('请选择一个验收版本');
  if(stage53)stage52=true;
  if(stage52 && stage51)throw Error('请选择一个验收版本');
  if(stage52)stage51=true; // Same local-only launch, journal and privacy guards as 5.1.
  if(stage51 && [devAds,clubAudioCheck,homePerf,zooReview,zooDifficulty,zooStage2Review,friendRankingEnabled,friendRankingReview].some(Boolean))
    throw Error('210关本地验收须单独构建');
  if(zooStage2Review&&(zooDifficulty||zooReview))throw Error('请选择一项动物园试玩构建');
  if(zooDifficulty||zooStage2Review)zooReview=true;
  const sampleCatalog=zooStage2Review?'runtime-zoo-stage2.json':zooDifficulty?'runtime-zoo-hard.json':'runtime-zoo.json';
  const legacy=await prepareContent();
  await emit(join(project,'generated/catalog.json'),JSON.stringify(legacy.entries)+'\n');
  const release=await prepareReleaseContent();
  await emit(join(project,'generated/campaign.json'),JSON.stringify(release.entries)+'\n');
  // On a clean checkout TypeScript still resolves the default JSON when building a review edition.
  if((zooReview||stage51) && await textIfPresent(join(project,'generated/runtime-campaign.json'))===null){
    await emit(join(project,'generated/runtime-campaign.json'),JSON.stringify(release.entries.map(packStage))+'\n');
  }
  const source=zooReview&&!zooStage2Review?await prepareZooContent({difficulty:zooDifficulty}):await prepareOfficialContent(release);
  // The frozen catalog is an opt-in build input. Never replace the V1.1.0 build or its generated files.
  const integration=stage52?await import('../scripts/v1520/integration.mjs'):null;
  const base=stage51?await (await import('../scripts/v1510/content/index.mjs')).prepareStage51Content(source):source;
  const catalog=integration?await integration.withGallery(base):base;
  const content=rc?(await import('../scripts/v1211/content.mjs')).withChick(catalog):catalog;
  const localCatalog=stage53?'generated/runtime-stage53.json':stage52?'generated/runtime-stage52.json':'generated/runtime-stage51.json';
  const legacyFingerprints=stage51?Object.fromEntries(source.entries.map(s=>[s.levelId,s.fingerprint])):{};
  // The review edition selects the same released payloads and only changes access and storage scope.
  const entries=zooStage2Review?content.entries.filter(e=>e.categoryId==='zoo'):content.entries;
  const publishedArt=new Set(entries.flatMap(e=>[e.collection,e.silhouette]));
  const images=zooStage2Review?new Map([...content.images].filter(([path])=>publishedArt.has(path))):content.images;
  const packed=entries.map(packStage);
  for(const [index,stage] of packed.entries())assert.deepEqual(openStage(stage),entries[index]);
  await emit(join(project,stage51?localCatalog:zooReview?'generated/'+sampleCatalog:'generated/runtime-campaign.json'),JSON.stringify(packed)+'\n');
  const localModule=stage53?'generated/runtime-stage53.mjs':localCatalog;
  if(stage53){
    const {compactCatalog}=await import('../scripts/v1530/catalog.mjs');
    await emit(join(project,localModule),await compactCatalog(packed));
  }
  if(prepareOnly)return;
  const testChannels=[stage51,friendRankingReview,friendRankingEnabled,devAds,clubAudioCheck,homePerf,zooReview].filter(Boolean);
  if(testChannels.length>1)throw Error('请选择一种测试构建');
  const out = join(project,rc?'dist-wechat-rc':trial?'dist-wechat-trial':online?'dist-r2-authorized':launchR2?'dist-r2-review':stage53?'dist-stage53':stage52?'dist-stage52':stage51?'dist-stage51':friendRankingReview?'dist-friend-ranking-review':friendRankingEnabled?'dist-ranking-probe':zooStage2Review?'dist-zoo-stage2-review':zooDifficulty?'dist-zoo-difficulty-v2':zooReview?'dist-zoo':homePerf?'dist-home-perf':clubAudioCheck?'dist-club-audio':devAds?'dist-test':'dist');
  const template = await readJson(join(project,'templates/project.config.json'));
  const configured = await textIfPresent(join(project,'appid.local.txt'));
  let appid = configured;
  if(appid===null){
    // Keep a valid AppID already configured by the user in the import directory.
    const prior=await textIfPresent(join(out,'project.config.json'));
    const existing=prior ? JSON.parse(prior).appid : null;
    if(typeof existing==='string' && /^wx[0-9a-f]{16}$/.test(existing))appid=existing;
  }
  const label=zooStage2Review
    ?{projectname:'animal-catcher-zoo-stage2-review',description:'口袋动物捕捉 V0.30.0 · 动物园独立试玩'}
    :{projectname:devAds?'animal-catcher-v0263-test':'animal-catcher-v0263'};
  const config=makeProjectConfig({...template,...label},stage51?null:appid);
  if(stage52)Object.assign(config,{projectname:'animal-catcher-stage52-review',description:'口袋动物捕捉 V1.2.0 Stage5.2 · 图鉴本地验收',appid:'wx56489b7ba013ff7a'});
  if(stage53)Object.assign(config,{projectname:'animal-catcher-stage53-review',description:'口袋动物捕捉 V1.2.0 Stage5.3 · 本地专项验收'});
  else if(stage51&&!stage52)Object.assign(config,{projectname:'animal-catcher-stage51-local',description:'口袋动物捕捉 V1.2.0 · 210关本地验收',appid:'touristappid'});
  // This gate can change only in a reviewed source revision after the platform preconditions are met.
  const releaseAllowed=!testChannels.length&&policy.networkProfile==='networked'&&policy.friendRankingEnabled===true;
  // R2 is the only active score protocol. Older builds stay offline in this
  // branch. For a historical release use its tag and pinned source instead.
  const rankingMode=online?'release':launchR2?'review':'off';
  const boundary=launchR2&&!online?await import('../scripts/v1532/offline.mjs'):null;
  if(launchR2)Object.assign(config,{projectname:'animal-catcher-120-r2-local',description:'口袋动物捕捉 V1.2.0 R2 · 本机隔离验收'});
  if(online)Object.assign(config,{projectname:'animal-catcher-120-r2',description:'口袋动物捕捉 V1.2.0'});
  if(trial||rc){
    assert.equal(config.appid,'wx56489b7ba013ff7a');
    if(configured!==null)assert.equal(configured.trim(),config.appid,'联调项目与已验收 AppID 不一致');
    if(rc){
      config.projectname='animal-catcher-121-chick';
      config.description='口袋动物捕捉 V1.2.1';
      config.setting.uploadWithSourceMap=false;
    }else Object.assign(config,{projectname:'animal-catcher-120-wechat-trial',description:'口袋动物捕捉 V1.2.0 · 微信真机联调'});
  }
  if(friendRankingEnabled)Object.assign(config,{projectname:'pocket-animal-friend-ranking-probe',description:'口袋动物捕捉 V1.1.0 · 好友关系链技术验证'});
  if(friendRankingReview)Object.assign(config,{projectname:'pocket-animal-friend-ranking-review',description:'口袋动物捕捉 V1.1.0 · 好友榜验收'});
  const require = createRequire(import.meta.url);
  const check = spawnSync(process.execPath,[require.resolve('typescript/bin/tsc'),'-p',join(project,'tsconfig.json')],{cwd:root,stdio:'inherit'});
  if(check.status!==0)throw Error('小游戏 TypeScript 检查未通过');
  const commercial = online || !stage51 && !devAds && !zooReview && !clubAudioCheck && !homePerf;
  const units = commercial ? await productionAdUnits() : {};
  // Stage5.4's compile-time flag selects the accepted +1 energy award.
  // Runtime storage and score namespaces still come from WeChat itself.
  const stage54Reward=trial||rc;
  const compiled = await build({
    resolve:{alias:stage51?[{find:'../generated/runtime-campaign.json',replacement:join(project,localModule)}]:zooReview?[{find:'../generated/runtime-campaign.json',replacement:join(project,'generated',sampleCatalog)}]:[]},
    define:{__CHICK_RC__:JSON.stringify(rc),__WECHAT_TRIAL54__:JSON.stringify(stage54Reward),__FIRST_LAUNCH_R2__:JSON.stringify(!!launchR2),__STAGE53__:JSON.stringify(stage53),__STAGE52_ART__:JSON.stringify(stage52),__STAGE51_LOCAL__:JSON.stringify(stage51&&!launchR2),__LEGACY_LEVEL_DIGESTS__:JSON.stringify(legacyFingerprints),__RANK_RELEASE__:JSON.stringify(rc||releaseAllowed||launchR2),__FRIEND_RANK_MODE__:JSON.stringify(rankingMode),__FRIEND_DATA_APPROVED__:'false',__FRIEND_RANK_PROBE__:JSON.stringify(friendRankingEnabled),__ZOO_STAGE2_REVIEW__:JSON.stringify(zooStage2Review),__ZOO_REVIEW__:JSON.stringify(zooReview),__HOME_PERF__:JSON.stringify(homePerf),__CLUB_AUDIO_CHECK__:JSON.stringify(clubAudioCheck),__WECHAT_AD_UNITS__:JSON.stringify(units),__WECHAT_DEV_ADS__:JSON.stringify(devAds),__WECHAT_ENERGY__:JSON.stringify(commercial || stage51 || process.env.WECHAT_ENERGY_ENABLED!=='false')},configFile:false,root:project,publicDir:false,logLevel:'warn',plugins:[playerRulesPlugin()],
    build:{target:'es2018',write:false,sourcemap:false,minify:'esbuild',
      commonjsOptions:{include:[/node_modules/,/ranking-open-data[\\/]geometry\.js$/]},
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
  if(rc)assert(!modules.some(id=>/\/(rc2-actor\.mjs|rigs\.json)$/.test(id)),'RC2 首页不得加载旧动画');
  for(const id of modules){
    assert.ok(!/(?:^|\/)(?:analysis|solver|admin|backend|editor|tests|scripts)(?:\/|$)/.test(id),'非玩家模块：'+id);
  }
  const files = new Map(await playerAudioFiles());
  for(const [path,data] of await rc2Textures())files.set(path,data);
  // Only the old prototype uses this icon. Leave the verified source and other builds intact.
  if(stage53)files.delete('assets/rc2/cube.webp.bin');
  if(rc)for(const file of retiredHomeFiles)assert(files.delete(file),file);
  files.set('assets/ui/game-club-home.png',await readFile(join(project,'art/game-club-home.png')));
  for(const [path,png] of images){
    const [physical,data]=stage52?[path,png]:await galleryFile(path,png);
    assert(!files.has(physical),physical);
    files.set(physical,data);
  }
  const packages=[...new Set([...images.keys()].map(path=>path.split('/')[0]).filter(name=>/^gallery\d+$/.test(name)))].sort();
  const game=await readJson(join(project,'templates/game.json'));
  if(rankingMode!=='off'){
    game.openDataContext='ranking-open-data';
    for(const file of ['index.js','geometry.js']){
      const source=await readFile(join(project,'ranking-open-data',file),'utf8');
      const code=(releaseAllowed||launchR2) && file==='index.js'
        ?(await transformWithEsbuild(source,file,{
          target:'es2018',format:'iife',treeShaking:true,define:{__RANK_RELEASE__:'true'},minify:true,charset:'utf8',sourcemap:false,
        })).code
        :source;
      files.set('ranking-open-data/'+file,Buffer.from(boundary&&file==='index.js'?boundary.isolateLaunch(code,true):code));
    }
    files.set('assets/social/share-card.jpg',await readFile(join(project,'art/ranking/share-card.jpg')));
  }else{
    for(const file of ['ranking-open-data/index.js','ranking-open-data/geometry.js','assets/social/share-card.jpg']){
      await rm(join(out,file),{force:true});
    }
    try{await rmdir(join(out,'ranking-open-data'));}catch(error){if(!['ENOENT','ENOTEMPTY'].includes(error.code))throw error;}
  }
  game.subpackages=packages.map(name=>({name,root:name+'/'}));
  for(const name of packages)files.set(name+'/game.js',Buffer.from('"use strict";\n'));
  files.set('game.json',Buffer.from(format(game)));
  files.set('project.config.json',Buffer.from(format(config)));
  files.set('game.js',Buffer.from(boundary?boundary.isolateLaunch(chunk.code):integration&&!online?integration.isolate(chunk.code,stage53):chunk.code));
  if(rc){
    const {verifyCandidate}=await import('../scripts/v1600/candidate.mjs');
    await verifyCandidate(files,out);
  }
  const bytes=[...files.values()].reduce((sum,value)=>sum+value.length,0);
  const mainBytes=[...files].filter(([path])=>!packages.includes(path.split('/')[0])).reduce((sum,[,data])=>sum+data.length,0);
  assert.ok(mainBytes<4*1024*1024,'主包超出 4 MiB');
  assert.ok(bytes<30*1024*1024,'总包超出 30 MiB');
  for(const obsolete of ['assets/ui/home-meadow.jpg','assets/rc2/club.webp','assets/rc2/club.webp.bin',...Object.keys(convertedGallery),...[...files.keys()].filter(p=>p.endsWith('.webp.bin')).map(p=>p.slice(0,-4))])if(!files.has(obsolete))await rm(join(out,obsolete),{force:true});
  for(const [file,data] of files)await emit(join(out,file),data);
  // Remove only artefacts emitted by the previous order-based layout. Keep any
  // Developer Tools configuration or unrelated files in an existing import directory.
  for(const stage of entries.slice(3)){
    const previous='gallery'+String(Math.ceil(stage.level.order/10)).padStart(2,'0');
    for(const role of ['collection','silhouette']){
      const path=previous+'/'+stage.animalId+'-'+role+'.png';
      if(!files.has(path))await rm(join(out,path),{force:true});
    }
  }
  for(const old of ['gallery09','gallery10'].filter(name=>!packages.includes(name))){
    await rm(join(out,old,'game.js'),{force:true});
    try{await rmdir(join(out,old));}catch(error){if(!['ENOENT','ENOTEMPTY'].includes(error.code))throw error;}
  }
  // This file was generated by V0.26.1 and is superseded by the original web recording.
  await rm(join(out,'assets/audio/battle.mp3'),{force:true});
  console.log('微信小游戏目录 '+out);
  console.log((rc?'V1.2.1 · '+entries.length+' 关 · ':trial?'V1.2.0 Stage5.4 · '+entries.length+' 关 · ':launchR2?'V1.2.0 Stage5.3-R2 · '+entries.length+' 关 · ':stage53?'V1.2.0 Stage5.3 本地 · '+entries.length+' 关 · ':stage52?'V1.2.0 Stage5.2 本地 · '+entries.length+' 关 · ':stage51?'V1.2.0 Stage5.1 本地 · '+entries.length+' 关 · ':friendRankingReview?'V1.1.0 好友排行榜验收 · '+entries.length+' 关 · ':friendRankingEnabled?'V1.1.0 离线平台检查 · '+entries.length+' 关 · ':zooStage2Review?'V0.30.0 动物园独立试玩 · '+entries.length+' 关 · ':zooReview?'V0.30.0 第一阶段 · 5 个独立样例 · ':'V1.1.0 · 捕捉体验及 '+entries.length+' 关 · '+images.size+' 张图鉴素材 · ')+packages.length+' 个普通素材分包 · 主包 '+mainBytes+' 字节 · 总计 '+bytes+' 字节');
  console.log(rc?'已核验正式广告、好友榜与 V1.2.1 运行文件。仅在本地构建。':trial?'Stage5.4 微信本地构建完成。已启用原生广告和微信好友榜。':online?'R2 联网构建':stage51?'隔离模拟存档，禁用真实广告和排行联网。':config.appid?'已采用本地配置的 AppID。':'项目未设置 AppID，请在微信开发者工具中填写自己的小游戏 AppID。');
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const trial=process.argv.includes('--wechat-trial');
  const rc=process.argv.includes('--wechat-rc');
  if(rc&&process.argv.length!==3)throw Error('RC 必须独立构建，禁止混用其他开关');
  if(trial&&process.argv.length!==3)throw Error('微信联调必须独立构建，禁止混用离线或调试开关');
  await buildWechat({launchR2:rc?'wechat-rc':trial?'wechat-trial':process.argv.includes('--stage53-r2'),stage53:process.argv.includes('--stage53'),stage52:process.argv.includes('--stage52'),stage51:process.argv.includes('--stage51'),friendRankingReview:process.argv.includes('--friend-ranking-review'),friendRankingEnabled:process.argv.includes('--friend-ranking-probe'),zooStage2Review:process.argv.includes('--zoo-stage2-review'),zooReview:process.argv.includes('--zoo-stage1'),zooDifficulty:process.argv.includes('--zoo-difficulty-v2'),prepareOnly:process.argv.includes('--prepare'),devAds:process.argv.includes('--test-ads'),clubAudioCheck:process.argv.includes('--club-audio'),homePerf:process.argv.includes('--home-perf')});
}
