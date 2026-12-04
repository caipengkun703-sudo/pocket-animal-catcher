import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyCandidateReceipt} from '../../wechat-minigame/verify-preview.mjs';
const out=resolve(process.env.AC_QA_OUTPUT??'docs/v0281/release');
const data=async p=>JSON.parse(await readFile(p,'utf8'));
const baseline=await data('docs/v0280/release/package-sizes.json'),sizes=await data(resolve(out,'package-sizes.json'));
assert.deepEqual(sizes.levels,baseline.levels);
const old=(await data('docs/v0280/release/brand-and-assets.json')).sameAssets;
const mixes=await data('wechat-minigame/music/leveled-cues/manifest.json');
const unchanged=[],adjusted=[];
for(const {path,sha256} of old){
  const bytes=await readFile(resolve('wechat-minigame/dist',path)),hash=createHash('sha256').update(bytes).digest('hex');
  if(path.startsWith('assets/audio/sfx/')){
    const clip=mixes[path.split('/').at(-1).slice(0,-4)];assert.equal(clip.before.sha256,sha256);assert.equal(clip.after.sha256,hash);adjusted.push(path);
  }else{assert.equal(hash,sha256,path);unchanged.push(path);}
}
assert.equal(unchanged.length,201);assert.equal(adjusted.length,17);
for(const [dir,qr,name] of [['dist','preview-local','preview-sizes'],['dist-test','preview-test-local','preview-test-sizes']]){
  const verified=await verifyCandidateReceipt(resolve('wechat-minigame',qr,'preview-info.json'),resolve('wechat-minigame',dir));
  await writeFile(resolve(out,name+'.json'),JSON.stringify(verified,null,2));
}
await writeFile(resolve(out,'content-stability.json'),JSON.stringify({baseCommit:'4bc3037',identicalLevelFingerprints:sizes.levels.length,unchanged,leveledOriginalEffects:adjusted,passed:true},null,2));
console.log('100 level fingerprints, 200 gallery images, original music, 17 leveled cues, 2 official preview receipts verified');
