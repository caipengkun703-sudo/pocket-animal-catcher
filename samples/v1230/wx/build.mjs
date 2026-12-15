// node samples/v1230/wx/build.mjs [path-to-authorized-project.config.json]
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
const base='../remaster-125-v2-candidate/';
const roster=json(resolve(here,base+'manifest.json')).levels;
const out='dist',count=125;
const proposed=new Set(readdirSync(resolve(here,'../proposals/data')).filter(k=>/^R\d{3}\.json$/.test(k)).map(f=>f.slice(0,-5)));
assert(proposed.size>0,'No queue proposals found');
for(const id of proposed)assert(roster.some(r=>r.id===id&&!r.stage21),id+' unknown or locked');
for(const field of ['id','levelId','animalId'])assert.equal(new Set(roster.map(r=>r[field])).size,count);
roster.forEach(({id,displayOrder},i)=>assert.equal(id,'R'+String(i+1).padStart(3,'0')));
const samples=await Promise.all(roster.map(async ({id,name,animalId,levelId,internalOrder,fingerprint:expected})=>{
 const pair={};
 for(const type of proposed.has(id)?['current','proposal']:['current']){
  const read=(file,kind)=>json(resolve(here,type==='current'?base+kind+'/'+file:'../proposals/data/'+file));
  const level=assertLevel(read(id+'.json','levels')),proof=read(id+'.proof.json','proofs');
  assert.equal(level.id,levelId);assert.equal(level.order,internalOrder);
  assert.equal(await fingerprint(level),proof.fingerprint);
  if(type==='current')assert.equal(proof.fingerprint,expected);
  else{
   assert.notEqual(proof.fingerprint,expected);
   for (const field of ['board','palette','rules','name'])assert.deepEqual(level[field],pair.current.level[field]);
   const byBall=l=>l.queue.flat().map(b=>[b.id,b.n,b.c,b.bond]).sort((a,b)=>a[0]-b[0]);
   assert.deepEqual(byBall(level),byBall(pair.current.level));
  }
  assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false);
  const {frames}=replayPath(level,proof.path);
  assert.equal(frames.at(-1).status,'win');
  assert.equal(frames.at(-1).remainingPixels,0);
  assert.equal(level.referenceSolution,undefined);
  pair[type]={id,name,animalId,level,pixels:frames[0].remainingPixels};
 }
 return pair;
}));
const {appid}=json(process.argv[2]||resolve(here,'../../v1220/wx/dist/project.config.json'));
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
const config={appid,projectname:'pocket-animal-catcher-1230-review',description:'口袋动物捕捉 V1.2.0 Stage2.3 · 当前与建议队列对照',compileType:'game',setting:{es6:false,minified:false,urlCheck:true}};
writeFileSync(resolve(dist,'game.js'),js);
writeFileSync(resolve(dist,'project.config.json'),JSON.stringify(config,null,2));
writeFileSync(resolve(dist,'game.json'),JSON.stringify({deviceOrientation:'portrait',showStatusBar:false},null,2));
assert.deepEqual(readdirSync(dist).filter(f=>f!=='project.private.config.json').sort(),['game.js','game.json','project.config.json']);
console.log(count,'current and',proposed.size,'queue proposals verified. Isolated trial game.js:',Buffer.byteLength(js),createHash('sha256').update(js).digest('hex'));
