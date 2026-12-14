// node samples/v1220/wx/build.mjs [path-to-authorized-project.config.json]
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { assertLevel } from '../../../packages/visible-bonds/protocol.mjs';
import { fingerprint, replayPath } from '../../../packages/analysis/index.mjs';
import { createHash } from 'node:crypto';
import {playerRulesPlugin} from '../../../scripts/v0250/web-rules.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const json=f=>JSON.parse(readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const count=Number(process.env.WX_SUBSET||125);
assert([25,50,75,100,125].includes(count),'subset boundary');
const out=count===125?'dist':'../../../node_modules/.wx-stage22-'+count;
const roster=json(resolve(here,'../analysis/roster.json')).slice(0,count);
for(const field of ['id','levelId','animalId'])assert.equal(new Set(roster.map(r=>r[field])).size,count);
roster.forEach(({id,order},i)=>{
 assert.equal(order,i+1);
 assert.equal(id,'R'+String(order).padStart(3,'0'));
});
const samples=await Promise.all(roster.map(async ({id,name,animalId,levelId,internalOrder,oldHash})=>{
 const variants={};
 for(const type of ['old','new']){
  const read=suffix=>json(resolve(here,'../data/'+type+'/'+id+suffix+'.json'));
  const level=assertLevel(read('')),proof=read('.proof');
  assert.equal(level.id,levelId);assert.equal(level.order,internalOrder);
  assert.equal(await fingerprint(level),proof.fingerprint);
  if(type==='old')assert.equal(proof.fingerprint,oldHash);
  assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false);
  const {frames}=replayPath(level,proof.path);
  assert.equal(frames.at(-1).status,'win');
  assert.equal(level.referenceSolution,undefined);
  variants[type]={id,name,animalId,level,pixels:frames[0].remainingPixels};
 }
 return variants;
}));
const {appid}=json(process.argv[2]||resolve(here,'../../v1210/wx/dist/project.config.json'));
assert.equal(appid,'wx56489b7ba013ff7a');
const dist=resolve(here,out);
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
assert(!/(getStorage|setStorage|removeStorage|clearStorage|requestPayment|reportEvent|wx\.login|wx\.authorize|setUserCloudStorage|getFriendCloudStorage|createRewardedVideoAd|adunit-|shareAppMessage|wx\.request|fetch\(|leaderboard|fullPath|proofSha256)/.test(js));
const config={appid,projectname:'pocket-animal-catcher-1220-blind-test',description:'口袋动物捕捉 V1.2.0 Stage2.2 · 新旧关卡盲测',compileType:'game',setting:{es6:false,minified:false,urlCheck:true}};
writeFileSync(resolve(dist,'game.js'),js);
writeFileSync(resolve(dist,'project.config.json'),JSON.stringify(config,null,2));
writeFileSync(resolve(dist,'game.json'),JSON.stringify({deviceOrientation:'portrait',showStatusBar:false},null,2));
if(count===125)assert.deepEqual(readdirSync(dist).filter(f=>f!=='project.private.config.json').sort(),['game.js','game.json','project.config.json']);
console.log(count,'new and',count,'original levels verified. Isolated trial game.js:',Buffer.byteLength(js),createHash('sha256').update(js).digest('hex'));
