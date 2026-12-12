import {rc2Textures,galleryFile,convertedGallery} from './rc2-assets.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {productionAdUnits} from './production-ads.mjs';
import {artPackage,prepareOfficialContent} from './build.mjs';
import {readOfficialEntries} from '../scripts/v0300/stage2-content.mjs';
import {packStage} from './packed-level.mjs';
import {packGalleryPng} from './pack-gallery.mjs';
import {playerAudioFiles} from './music.mjs';

const out=fileURLToPath(new URL('./dist/',import.meta.url));
const {entries,images}=await prepareOfficialContent();
const music=await playerAudioFiles();
const source=await readOfficialEntries();
const read=path=>readFile(join(out,path));
const json=async path=>JSON.parse(await read(path));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const config=await json('project.config.json'),game=await json('game.json');
assert.equal(config.compileType,'game');
assert.equal(game.deviceOrientation,'portrait');
if(config.appid!==undefined)assert.match(config.appid,/^wx[0-9a-f]{16}$/);
const packages=[...new Set(entries.slice(3).map(e=>artPackage(e.level.order,e.animalId)))].sort();
assert.equal(new Set(entries.map(e=>e.categoryId)).size,5);
assert.deepEqual(game.subpackages,packages.map(name=>({name,root:name+'/'})));
const members=await readdir(out,{recursive:true,withFileTypes:true});
const actual=members.filter(item=>item.isFile()).map(item=>relative(out,join(item.parentPath,item.name)).replaceAll('\\','/'))
  .filter(path=>path!=='project.private.config.json').sort();
assert.deepEqual(await read('assets/ui/game-club-home.png'),await readFile(new URL('./art/game-club-home.png',import.meta.url)));
const textures=await rc2Textures();
for(const [path,data] of textures)assert.deepEqual(await read(path),data);
const physical=p=>convertedGallery[p]?convertedGallery[p].output+".bin":p;
const social=['ranking-open-data/index.js','ranking-open-data/geometry.js','assets/social/share-card.jpg'];
assert.equal(game.openDataContext,'ranking-open-data');
assert.deepEqual(await read(social[2]),await readFile(new URL('./art/ranking/share-card.jpg',import.meta.url)));
const domain=(await read(social[0])).toString('utf8');
for (const api of ['getUserCloudStorage','setUserCloudStorage','getFriendCloudStorage','getSharedCanvas']) assert.ok(domain.includes(api));
assert.doesNotMatch(domain,/reviewDiagnostics|尚无开放域调用|\.type===["']read["']|postMessage\(/);
const expected=[...social,...textures.keys(),'game.js','game.json','project.config.json','assets/ui/game-club-home.png',...[...images.keys()].map(physical),...music.keys(),...packages.map(n=>n+'/game.js')].sort();
assert.deepEqual(actual,expected,'构建目录必须只含已登记的玩家文件');
const script=(await read('game.js')).toString('utf8');
assert.doesNotMatch(script,/\b(?:validateSolution|solveLevel|referenceSolution)\s*:\s*(?:function|[a-zA-Z_$][\w$]*[,}])/);
assert.doesNotMatch(script,/\bwx\.(?:request|connectSocket|uploadFile|downloadFile)\s*\(/);
assert.doesNotMatch(script,/跳过教学|重新体验教学|animal-catcher-tutorial-v1|T05 绑定/,'正式小游戏不得载入历史教学');
for (const feature of ['scope.WxFriendInteraction','getOpenDataContext','shareAppMessage','getPrivacySetting','requirePrivacyAuthorize']) assert.ok(script.includes(feature));
assert.doesNotMatch(script,/RANK-1026|查看诊断|排行榜诊断|reviewDiagnostics|getFriendCloudStorage|setUserCloudStorage|please go to mp/);
const productionUnits = await productionAdUnits();
for (const id of new Set(Object.values(productionUnits))) assert.ok(script.includes(id),'正式包缺少配置的激励视频广告位');
assert.ok(script.includes('createRewardedVideoAd'));
assert.doesNotMatch(script,/create(?:BannerAd|InterstitialAd|SplashAd)|setEnableDebug\(\{enableDebug:true/);
assert.doesNotMatch(script,/vconsole|模拟失败|仅供开发验收|test-0262:|zoo-stage2-review:|任意关卡解锁|自动通关/i);
for(const [path,original] of images)assert.equal(sha(await read(physical(path))),sha((await galleryFile(path,original))[1]));
const galleryBytes=(await Promise.all([...images.keys()].map(async p=>(await read(physical(p))).length))).reduce((a,b)=>a+b,0);
for(const [path,original] of music)assert.equal(sha(await read(path)),sha(original));
for(const [i,entry] of entries.entries()){
  assert.ok(script.includes(entry.fingerprint),'缺少真实队列指纹 '+entry.levelId);
  assert.ok(!script.includes(JSON.stringify(source[i].proof.path)),'玩家包包含研发证明');
}
const groups=new Map(['main',...packages].map(name=>[name,0]));
for(const path of actual){
  const name=groups.has(path.split('/')[0])?path.split('/')[0]:'main';
  groups.set(name,groups.get(name)+(await read(path)).length);
}
const main=groups.get('main'),total=[...groups.values()].reduce((sum,n)=>sum+n,0);
assert.ok(main<=4*1024*1024 && total<=30*1024*1024);
const report={
  rewardedVideo:{mode:'wechat',configuredScenes:Object.keys(productionUnits),placementCount:new Set(Object.values(productionUnits)).size},
  gameJsSha256:sha(script),gameJsBytes:Buffer.byteLength(script),mainPackageBytesIncludingProjectConfig:main,
  buildBytesIncludingProjectConfig:total,files:actual.length,configuredAppId:Boolean(config.appid),
  gallery:{files:images.size,bytes:galleryBytes,sourceBytes:[...images.values()].reduce((sum,b)=>sum+b.length,0),format:'Lossless 512 x 512 PNG / WebP'},
  packedStageJsonBytes:Buffer.byteLength(JSON.stringify(entries.map(packStage))),
  rawLevelJsonBytes:Buffer.byteLength(JSON.stringify(entries.map(e=>e.level))),
  levelDataMeasurement:'Canonical compact JSON length of the shipped boards, before lossless level packing; encoded fields are included in game.js.',
  mediaAudioBytes:[...music.values()].reduce((sum,b)=>sum+b.length,0),
  audioMedia:Object.fromEntries([...music].map(([path,b])=>[path,b.length])),
  audioNote:'The original web MP3 is shared by home and battle; 17 local sound clips render all 13 web cues, including tone variants.',
  subpackages:Object.fromEntries([...groups].filter(([name])=>name!=='main')),
  limits:{source:'https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html',retrieved:'2026-12-12',mainMiB:4,totalMiB:30,ordinarySubpackageLimit:null,independentMiB:4},
  levels:entries.map(({levelId,animalId,version,level,sortOrder,fingerprint})=>({order:sortOrder??level.order,levelId,animalId,version,fingerprint}))
};
console.log(JSON.stringify(report,null,2));
