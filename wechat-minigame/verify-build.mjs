import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {prepareContent} from './build.mjs';

const out=new URL('./dist/',import.meta.url);
const {entries,images}=await prepareContent();
const config=JSON.parse(await readFile(new URL('project.config.json',out),'utf8'));
const game=JSON.parse(await readFile(new URL('game.json',out),'utf8'));
assert.equal(config.compileType,'game');
assert.equal(game.deviceOrientation,'portrait');
if(config.appid!==undefined)assert.match(config.appid,/^wx[0-9a-f]{16}$/);
const files=await readdir(out,{recursive:true,withFileTypes:true});
const buildFiles=files.filter(file=>file.isFile()&&file.name!=='project.private.config.json');
assert.equal(buildFiles.length,images.size+3,'构建目录中出现了额外的文件，请将非玩家文件移出后再打包');
const script=await readFile(new URL('game.js',out),'utf8');
assert.ok(script.length>0);
assert.doesNotMatch(script,/\b(?:validateSolution|solveLevel|referenceSolution)\s*:\s*(?:function|[a-zA-Z_$][\w$]*[,}])/);
assert.doesNotMatch(script,/\bwx\.(?:request|connectSocket|uploadFile|downloadFile)\s*\(/);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const [path,source] of images)assert.equal(sha(await readFile(new URL(path,out))),sha(source));
for(const [i,entry] of entries.entries()){
  assert.ok(script.includes(entry.fingerprint),'缺少真实队列指纹 '+entry.levelId);
  const src=new URL('../campaign/v0251/stage1/levels/'+String(i+1).padStart(3,'0')+'.json',import.meta.url);
  const {proof}=JSON.parse(await readFile(src,'utf8'));
  assert.ok(!script.includes(JSON.stringify(proof.path)),'玩家包包含研发证明');
}
const gameJsBytes=Buffer.byteLength(script);
const total=gameJsBytes+[...images.values()].reduce((n,bytes)=>n+bytes.length,0)
  +(await readFile(new URL('game.json',out))).length+(await readFile(new URL('project.config.json',out))).length;
assert.ok(total<4*1024*1024);
console.log(JSON.stringify({gameJsBytes,packageBytes:total,pngFiles:images.size,playerFiles:buildFiles.length,gameJsSha256:sha(script),
  levels:entries.map(({levelId,animalId,version,name,fingerprint})=>({levelId,animalId,version,name,fingerprint,replayed:true}))},null,2));
