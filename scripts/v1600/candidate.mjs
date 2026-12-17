// Offline build gate. The approved runtime includes both domains, the compiled
// catalog, and every subpackage. RC compiles the release guard as true, not a channel string.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir} from 'node:fs/promises';
import {relative} from 'node:path';

// RC2 includes the gallery fox in the main package and retires ten legacy home files.
const chick='ce47022dbff6a1dc984a71f6cf8727d3240aaa760b53eadd00151929492c7f3e';
export function runtimeDigest(files) {
  const paths=[...files.keys()].filter(k=>k!=='project.config.json').sort();
  const rows=paths.map(k=>[k,createHash('sha256').update(files.get(k)).digest('hex')]);
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

export async function verifyCandidate(files,out){
  const text=k=>files.get(k).toString('utf8');
  const config=JSON.parse(text('project.config.json')), game=JSON.parse(text('game.json'));
  assert.equal(config.appid,'wx56489b7ba013ff7a');
  assert.equal(config.compileType,'game');
  assert.equal(config.projectname,'animal-catcher-121-chick');
  assert.equal(config.description,'口袋动物捕捉 V1.2.1');
  assert.equal(config.setting.urlCheck,true);
  assert.equal(config.setting.uploadWithSourceMap,false);
  assert(!game.debug && !config.setting.debug && !config.isGameTourist);
  assert.equal(game.openDataContext,'ranking-open-data');
  assert.equal(game.subpackages.length,9);
  const main=text('game.js'), domain=text('ranking-open-data/index.js');
  for (const marker of ['createRewardedVideoAd','adAmount:1','getOpenDataContext','scope.WxFriendInteraction','requirePrivacyAuthorize','getAccountInfoSync','1.2.1'])
    assert(main.includes(marker),marker);
  for (const marker of ['getFriendCloudStorage','getUserCloudStorage','setUserCloudStorage','acf12_'])
    assert(domain.includes(marker),marker);
  assert.doesNotMatch(main+domain,/wechat-trial|isolated-self|pocket\.animals\.lab\.r2|仅在本机体验|查看诊断|VConsole|sourceMappingURL/i);
  assert.equal(files.size,480);
  assert(files.has('assets/R002-hd.webp.bin'));
  assert.doesNotMatch(main,/重新体验捕捉|practice-book|rc2\/(?:mascots|animation)\/|chick-B\.webp/);
  const digest=runtimeDigest(files);
  assert.equal(digest,chick,'RC 运行文件与候选冻结摘要不一致，停止输出');
  // Do not silently package (or delete) stale files, local IDE settings or links.
  const disk=await readdir(out,{recursive:true,withFileTypes:true}).catch(e=>{
    if(e.code==='ENOENT')return [];
    throw e;
  });
  for(const d of disk){
    const path=relative(out,d.parentPath).split('\\').concat(d.name).filter(Boolean).join('/');
    assert(d.isDirectory()||d.isFile()&&files.has(path),'输出目录包含非构建文件，请另存后重试 '+path);
  }
  console.log('1.2.1 runtime SHA-256',digest);
}
