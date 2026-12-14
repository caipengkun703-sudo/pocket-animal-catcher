// node samples/v120/wx/build.mjs [path-to-authorized-project.config.json]
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { assertLevel } from '../../../packages/visible-bonds/protocol.mjs';
import { fingerprint, replayPath, pressureMetrics, branchMetrics, scoreDifficulty } from '../../../packages/analysis/index.mjs';
import { createHash } from 'node:crypto';
import {playerRulesPlugin} from '../../../scripts/v0250/web-rules.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const json=f=>JSON.parse(readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const ids=['S01','S02','S03','S04','S05'];
const samples=await Promise.all(ids.map(async id=>{
 const read=suffix=>json(resolve(here,'../data/'+id+suffix+'.json'));
 const level=assertLevel(read('')), proof=read('.proof');
 const branches=json(resolve(here,'../analysis/'+id+'-branches.json'));
 assert.equal(level.id,id);
 const hash=await fingerprint(level);
 assert.equal(hash,branches.fingerprint);assert.equal(hash,proof.fingerprint);
 const {frames}=replayPath(level,proof.path);
 assert.equal(frames.at(-1).status,'win');
 const score=scoreDifficulty(pressureMetrics(frames),branchMetrics(branches.decisions)).value;
 assert.equal(level.referenceSolution,undefined);
 return {level,score,pixels:frames[0].remainingPixels};
}));
const {appid}=json(process.argv[2]||'D:/AnimalCatcher/v110-release/wechat-upload/project.config.json');
assert.equal(appid,'wx56489b7ba013ff7a');
const dist=resolve(here,'dist');
mkdirSync(dist,{recursive:true});
// Reuse the stable build's player-only projection. No editor solver or path data goes into the preview.
const strip=playerRulesPlugin();
const plugins=[{name:'player-rules',setup(api){
 api.onLoad({filter:/[\\/]core[\\/](legacy-kernel|index)\.js$/},({path})=>{
  const projection=strip.transform(readFileSync(path,'utf8'),path);
  if(projection)return {loader:'js',contents:projection.code};
 });
}}];
const {outputFiles}=await build({plugins,entryPoints:[resolve(here,'entry.mjs')],define:{__SAMPLES__:JSON.stringify(samples)},format:'iife',platform:'browser',bundle:true,write:false,target:'es2018',minify:true});
const js=outputFiles[0].text;
assert(!/(getStorageSync|setStorageSync|removeStorageSync|setUserCloudStorage|getFriendCloudStorage|createRewardedVideoAd|adunit-|shareAppMessage|wx\.request|fetch\(|leaderboard|fullPath|proofSha256)/.test(js));
const config={appid,projectname:'animal-catcher-v120-five-samples',description:'口袋动物捕捉 V1.2.0 Stage2 · 仅供独立预览',compileType:'game',setting:{es6:false,minified:false,urlCheck:true}};
writeFileSync(resolve(dist,'game.js'),js);
writeFileSync(resolve(dist,'project.config.json'),JSON.stringify(config,null,2));
writeFileSync(resolve(dist,'game.json'),JSON.stringify({deviceOrientation:'portrait',showStatusBar:false},null,2));
assert.deepEqual(readdirSync(dist).sort(),['game.js','game.json','project.config.json']);
console.log('5 samples verified, isolated package',Buffer.byteLength(js),createHash('sha256').update(js).digest('hex'));

