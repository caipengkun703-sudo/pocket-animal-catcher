// Run from the isolated repository root. All V1.1.0 files are read-only inputs.
import assert from 'node:assert/strict';
import {execFileSync as execute} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync as bytes, writeFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {prepareOfficialContent} from '../../../wechat-minigame/build.mjs';
import {galleryFile} from '../../../wechat-minigame/rc2-assets.mjs';
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs';
import {reference} from '../../../scripts/v0300/stage2-levels-common.mjs';
import {canonical, context, fingerprint, replayPath, DEFAULT_WEIGHTS} from '../../../packages/analysis/index.mjs';
import {assertLevel, validateLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {DIAGONAL_BOND_POLICY} from '../../../packages/visible-bonds/index.mjs';
import {importAsDraft, playableLevel, pixelStats} from '../../../packages/editor-model/index.js';
import {verifyProof} from '../../../packages/operations/model.mjs';

const release=process.argv[2] || 'D:/AnimalCatcher/v110-release';
const json=p=>JSON.parse(bytes(p,'utf8').replace(/^\uFEFF/,''));
const baseline=p=>json(join(release,'reports',p));
const digest=b=>createHash('sha256').update(b).digest('hex');
const fileHash=p=>digest(bytes(p));
const shaContents=obj=>digest(canonical(obj));
const git=(...args)=>execute('git',args,{encoding:'utf8',maxBuffer:8*1024*1024}).trim();
const tag='v1.1.0', base=git('rev-parse',tag+'^{commit}');
assert.equal(base,'62bc7a249acd309f53a739cc5adc490fd402ef33');
const changedPaths=git('diff','--name-only',base,'--','.',':(exclude)samples/v120/**');
assert.equal(changedPaths,'');
const paths=git('ls-tree','-rz','--name-only',base).split('\0').filter(Boolean);
const releaseFiles=baseline('release-sha256.json'), pkg=join(release,'wechat-upload');
const files=readdirSync(pkg,{recursive:true}).filter(f=>statSync(join(pkg,f)).isFile()).map(f=>f.replaceAll('\\','/'));
assert.deepEqual(files.sort(),Object.keys(releaseFiles).sort());
for(const p of files)assert.equal(fileHash(join(pkg,p)),releaseFiles[p],p);
const receipt=json(join(release,'upload-1.1.0.json')).size;
assert.deepEqual(receipt,baseline('wechat-receipt.json').size);
const localSize=files.reduce((n,p)=>n+statSync(join(pkg,p)).size,0);
assert.equal(localSize,baseline('rc-audit.json').release.totalBytes);
assert.equal(receipt.total,receipt.packages.slice(1).reduce((n,p)=>n+p.size,0));
const engine=baseline('protection.json');
for(const [p,expected] of Object.entries({...engine.engineHashes,...engine.protected}))assert.equal(fileHash(p),expected,p);
const sourceFiles=paths.filter(p=>/^(packages\/(analysis|difficulty-v2|editor-model|level-format|core|visible-bonds|runtime-rescue|economy|player-save|operations)\/|editor\/|wechat-minigame\/(src|ranking-open-data)\/|wechat-minigame\/(ranking-release|ad-units.production)\.json$)/.test(p)).sort();
const sourceHashes=Object.fromEntries(sourceFiles.map(p=>[p,fileHash(p)]));
const accepted=baseline('proofs/final-levels.json').rows;
const campaigns=await readOfficialEntries();
const {entries,images}=await prepareOfficialContent();
assert.equal(entries.length,125);assert.equal(images.size,250);
for (const key of ['levelId','animalId','name'])assert.equal(new Set(entries.map(e=>e[key])).size,125);
const catalog=[];
for(const [i,item] of entries.entries()){
  const rec=campaigns[i], prior=accepted[i];
  assert.equal(rec.levelId,item.levelId);assert.equal(rec.animalId,item.animalId);
  assert.equal(prior.animalId,item.animalId);assert.equal(prior.levelId,item.levelId);
  assert.deepEqual(rec.level,item.level);
  const hash=await fingerprint(assertLevel(item.level));
  assert.equal(hash,prior.fingerprint);assert.equal(hash,item.fingerprint);
  assert.equal(shaContents(rec.proof),prior.proofSha256);
  assert.equal(rec.proof.capacity,5);assert.equal(rec.proof.usesTools,false);
  assert(await verifyProof(rec));
  const stats=pixelStats(rec.level);assert(stats.balanced);
  const art={};
  for(const role of ['collection','silhouette']){
    const source=images.get(item[role]);
    const [runtimePath,packed]=await galleryFile(item[role],source);
    art[role]={sourceSHA256:digest(source),runtimePath,runtimeSHA256:digest(packed)};
    assert.equal(art[role].runtimeSHA256,releaseFiles[runtimePath],runtimePath);
  }
  catalog.push({order:i+1,id:item.levelId,animalId:item.animalId,name:item.name,category:item.categoryId,version:item.version,
      board:[item.level.board.width,item.level.board.height],valid:stats.total,balls:stats.balls,fingerprint:hash,proofHash:prior.proofSha256,proofLength:rec.proof.path.length,proofFiveSlotsNoTool:true,art});
}
const samples=['三角龙','七星瓢虫','剑龙','兰花螳螂','霸王龙'];
assert(!catalog.some(item=>samples.includes(item.name)));
const domain=bytes('wechat-minigame/ranking-open-data/index.js','utf8');
assert(domain.includes("const KEY = 'animal_collection_count_v1'") && domain.includes('n <= 125'));
const scenes=json('wechat-minigame/ad-units.production.json');
assert.equal(Object.keys(scenes).length,6);assert.equal(new Set(Object.values(scenes)).size,3);
const saved=json('wechat-minigame/ranking-release.json');
assert(saved.friendRankingEnabled);
// Monotonic laboratory fixtures: six solid vertical bands, never animal art, never saved to the game.
function fixture(width,height) {
  const cells=Array.from({length:width*height},(_,i)=>Math.floor((i%width)*6/width));
  const level={schemaVersion:'1.0.0',id:'size-probe',name:'尺寸边界',order:901,emoji:'◆',board:{width,height,cells},palette:['#305062','#b78241','#ffe761','#a7455f','#8ce299','#ffffff'],
    rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:900,bondPolicy:DIAGONAL_BOND_POLICY,bondMilestones:[]},
    generation:{algorithm:'legacy-v0229',seed:101,difficulty:2},queue:[[],[],[],[]]};
  let i=0;
  for(let c=0;c<6;c++)for(let left=cells.filter(x=>x===c).length;left>0;left-=12)level.queue[i%4].push({id:++i,c,n:Math.min(left,12)});
  return level;
}
const tests=[];
for(const [width,height] of [[64,64],[65,64],[64,65],[40,25],[25,40]]){
  const level=fixture(width,height);
  const item={width,height,count:width*height,valid:validateLevel(level).valid};
  assert.equal(item.valid,width<=64&&height<=64);
  if(item.valid){
    const draft=importAsDraft(level,[]);
    const parsed=playableLevel(draft);assert.deepEqual(parsed.board,level.board);
    const {rules,initial,total}=context(parsed);
    assert.equal(total,item.count);item.editorRoundTrip=true;
    if(total===1000){
      const start=performance.now();
      const proof=rules.solveLevel(initial,{budget:5000,total,capacity:5});
      item.solveMs=+(performance.now()-start).toFixed(3);
      item.visits=proof.visits;item.status=proof.status;
      assert.equal(proof.status,'solved');
      const {frames}=replayPath(parsed,proof.path);
      item.actions=proof.path.length;item.remaining=frames.at(-1).remainingPixels;
      assert.equal(item.remaining,0);assert.equal(frames.at(-1).status,'win');
    }
  }
  tests.push(item);
}
const output={date:'2026-12-14',node:process.version,branch:git('branch','--show-current'),baseTag:tag,base,trackedPathsOutsideSamplesChanged:changedPaths?changedPaths.split('\n'):[],
 originalFiles:paths.length,engineDigestCanonicalJSON:shaContents(engine.engineHashes),engineHashes:engine.engineHashes,additionalSourceFilesChecked:Object.keys(sourceHashes).length,sourceHashes,
 uploadedGame:{appId:json(join(pkg,'project.config.json')).appid,receipt,files:files.length,localSize,entry:releaseFiles['game.js'],filesComparedWithRelease:files.length,filesDigestCanonicalJSON:shaContents(releaseFiles)},
 catalog,checkedAnimals:samples,sameName:[],scoreStorage:'animal_collection_count_v1',scoreRange:[0,125],rankOptions:saved,scenes,referenceZooTargets:[50,55,60,65,70].map(reference),
 scoreWeights:DEFAULT_WEIGHTS,bench:{kind:'6 vertical bands, editor-model.importAsDraft + playableLevel + solveLevel + replayPath, serverless Node, no display',tests}};
writeFileSync(new URL('baseline.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({branch:output.branch,base,engine:output.engineDigestCanonicalJSON,protected:output.additionalSourceFilesChecked,catalog:catalog.length,steps:catalog.reduce((s,r)=>s+r.proofLength,0),tests,refs:output.referenceZooTargets.map(r=>[r.name,r.score])},null,2));

