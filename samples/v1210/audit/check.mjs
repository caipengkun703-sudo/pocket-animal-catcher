// Run at repository root. Read-only against V1.1.0 and Stage2.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync as read, readdirSync, statSync, writeFileSync as write} from 'node:fs';
import {join} from 'node:path';
import {zipSync,unzipSync} from 'fflate';
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {canonical,fingerprint} from '../../../packages/analysis/index.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import {prepareOfficialContent} from '../../../wechat-minigame/build.mjs';
import {galleryFile} from '../../../wechat-minigame/rc2-assets.mjs';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const dir='samples/v1210/',prev='samples/v120/',outside=process.argv[2]??'D:/AnimalCatcher';
const sha=b=>createHash('sha256').update(b).digest('hex'),readJson=p=>JSON.parse(read(p,'utf8').replace(/^\uFEFF/,''));
const root=join(outside,'v110-release'),tag=git('rev-parse','v1.1.0^{commit}'),source=git('rev-parse','01cb20e^{commit}');
assert.equal(tag,'62bc7a249acd309f53a739cc5adc490fd402ef33');
assert.equal(source,'01cb20e249eaab70f6f93e704d3060789d43bd11');
assert.equal(git('diff','--name-only',source,'--','.',':(exclude)samples/v1210/**'),'');
assert.equal(git('diff','--name-only',tag,'--','.',':(exclude)samples/v1210/**',':(exclude)samples/v120/**'),'');
const stage2Zip=join(outside,'pocket-animal-catcher-v1.2.0-stage2-samples.zip');
const stage2Hash=sha(read(stage2Zip));assert.equal(stage2Hash,'956c5e092ea20f00652aa53404c4898b2aa7922061770ac22cb0c631aa47c15b');
assert(read(stage2Zip+'.sha256','utf8').includes(stage2Hash));
const prior=unzipSync(read(stage2Zip)),stage2={};
for(const p of git('ls-files','-z',prev).split('\0').filter(Boolean)){
  const k=p.slice(prev.length);assert(prior[k]);assert.equal(sha(read(p)),sha(prior[k]),k);stage2[k]=sha(prior[k]);
}
assert.equal(Object.keys(stage2).length,163);
const base=readJson(prev+'audit/baseline.json');
const release=readJson(join(root,'reports/release-sha256.json'));
const pkg=join(root,'wechat-upload');
const files=readdirSync(pkg,{recursive:true}).filter(f=>statSync(join(pkg,f)).isFile()).map(p=>p.replaceAll('\\','/')).sort();
assert.deepEqual(files,Object.keys(release).sort());assert.equal(files.length,320);
for(const p of files)assert.equal(sha(read(join(pkg,p))),release[p],p);
assert.equal(sha(canonical(release)),base.uploadedGame.filesDigestCanonicalJSON);
for(const [p,digest] of Object.entries(base.sourceHashes))assert.equal(sha(read(p)),digest,p);
const engines={};
for(const p of Object.keys(base.engineHashes))engines[p]=sha(read(p));
assert.deepEqual(engines,base.engineHashes);
assert.equal(sha(canonical(engines)),base.engineDigestCanonicalJSON);
const archive={},entries=await readOfficialEntries(),index=[],{images,entries:catalog}=await prepareOfficialContent();
assert.equal(entries.length,125);assert.equal(images.size,250);
for(const [idx,e] of entries.entries()){
 const item=base.catalog[idx],a=catalog[idx];
 assert.equal(e.levelId,item.id);assert.equal(e.animalId,item.animalId);
 assert.equal(e.sortOrder,item.order);assert.equal(a.categoryId,item.category);assert.equal(a.name,item.name);
 assert.equal(e.level.id,e.levelId);assert.equal(e.version,item.version);
 assert.equal(await fingerprint(assertLevel(e.level)),item.fingerprint);
 assert.equal(sha(canonical(e.proof)),item.proofHash);assert.equal(e.proof.capacity,5);assert.equal(e.proof.usesTools,false);
 assert(pixelStats(e.level).balanced);assert(await verifyProof(e));
 for(const role of ['collection','silhouette']){
  const raw=images.get(a[role]),ref=item.art[role];
  assert.equal(sha(raw),ref.sourceSHA256);
  const [p,data]=await galleryFile(a[role],raw);
  assert.equal(p,ref.runtimePath);assert.equal(sha(data),release[p]);assert.equal(release[p],ref.runtimeSHA256);
 }
 const file='entries/'+String(e.sortOrder).padStart(3,'0')+'.json';
 archive[file]=Buffer.from(JSON.stringify(e)+'\n');
 index.push({...item,file,entrySha256:sha(archive[file])});
}
assert.equal(new Set(index.map(e=>e.animalId)).size,125);
assert.equal(new Set(index.map(e=>e.id)).size,125);
const meta={source,tag,index};
archive['index.json']=Buffer.from(JSON.stringify(meta,null,2)+'\n');
mkdirSync(dir+'backup',{recursive:true});
const zipName=dir+'backup/official-125.zip';
if(!existsSync(zipName))write(zipName,zipSync(archive,{level:7,mtime:new Date(2026,11,14,0,0,0)}));
const copy=unzipSync(read(zipName));
assert.deepEqual(Object.keys(archive).sort(),Object.keys(copy).sort());
for(const k in archive)assert.equal(sha(copy[k]),sha(archive[k]),k);
const backup={sha256:sha(read(zipName)),entries:entries.length,unpackedFiles:Object.keys(copy).length,proofSteps:entries.reduce((s,e)=>s+e.proof.path.length,0)};
write(dir+'backup/official-125.zip.sha256',backup.sha256+'  official-125.zip\n');
const roster=readJson(dir+'analysis/roster.json');assert.equal(roster.length,10);
const selected=roster.map(({id,order,animalId,levelId,oldHash,name})=>{
 const row=index[order-1];
 assert.equal(name,row.name);assert.equal(animalId,row.animalId);assert.equal(levelId,row.id);assert.equal(oldHash,row.fingerprint);
 assert.deepEqual(readJson(dir+'data/old/'+id+'.json'),entries[order-1].level);
 return {sample:id,name,order,category:row.category,animalId,levelId,originalFingerprint:oldHash,internalOrder:entries[order-1].level.order};
});
const results={source,tag,branch:git('branch','--show-current'),node:process.version,backup,selected,
 stage2ZipSha256:stage2Hash,acceptedFilesCompared:Object.keys(stage2).length,stage2,
 engineDigest:sha(canonical(engines)),engines,sourceFilesMatched:Object.keys(base.sourceHashes).length,sourceHashes:base.sourceHashes,
 catalog:index,protectedRuntime:{...base.uploadedGame,score:base.scoreStorage,scoreRange:base.scoreRange,rankOptions:base.rankOptions,scenes:base.scenes}};
write(dir+'audit/protection.json',JSON.stringify(results,null,2)+'\n');
console.log(backup,results.engineDigest,results.sourceFilesMatched,results.acceptedFilesCompared);
