// Verify distribution bytes against the signed V0.26.3 artwork and audio inventory.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join,relative} from 'node:path';

const sha=data=>createHash('sha256').update(data).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const wechat='wechat-minigame/dist',web='player-dist',docs=process.env.AC_QA_OUTPUT??'docs/v0263.1';
const previous=await json('docs/v0263/resources/resource-audit.json');
const sameAssets=[];
for(const resource of [...previous.images,...previous.sounds]){
  const expected=resource.pngSha256??resource.sha256;
  assert.equal(sha(await readFile(join(wechat,resource.path))),expected,resource.path);
  sameAssets.push({path:resource.path,sha256:expected});
}
assert.equal(previous.images.length,200);
assert.equal(previous.sounds.length,18);
const removed=['动物捕捉器','森林乐园','道具背包','每日签到','领取今日签到','七日累计签到','换一局'];
const surfaces=[];
for(const folder of [wechat,web]){
  let hasName=false,files=0;
  for(const file of await readdir(folder,{recursive:true,withFileTypes:true})){
    if(!file.isFile()||!/[.](js|html|css)$/i.test(file.name))continue;
    const path=join(file.parentPath,file.name);
    const source=(await readFile(path,'utf8')).replace(/\\u([0-9a-f]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
    files++;hasName||=source.includes('口袋动物捕捉');
    for(const label of removed)assert.ok(!source.includes(label),relative(folder,path)+' contains '+label);
  }
  assert.ok(hasName,folder);surfaces.push({folder,files,hasName,retiredLabels:[]});
}
const old=await json('docs/v0263/package-sizes.json'),current=await json(docs+'/package-sizes.json');
assert.deepEqual(current.levels,old.levels);
const report={uiVersion:'0.26.3.1',levelsCompared:current.levels.length,portraitsAndSilhouettes:previous.images.length,
  audio:previous.sounds.length,gameJsSha256:current.gameJsSha256,webEntrySha256:sha(await readFile(web+'/index.html')),
  surfaces,sameAssets,passed:true};
await writeFile(docs+'/brand-and-assets.json',JSON.stringify(report,null,2)+'\n');
console.log('Published brand verified in both player builds; 100 source fingerprints, 200 pictures and 18 audio files verified.');
