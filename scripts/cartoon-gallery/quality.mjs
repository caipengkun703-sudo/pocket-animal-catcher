import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {stageContentFiles} from '../v0251/player-content.mjs';
import {galleryContentFiles} from './content.mjs';
import {manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {canonical} from '../../packages/analysis/index.mjs';
const base='assets/cartoon-gallery/';
const {animals}=JSON.parse(await readFile(base+'manifest.json'));
const report={scope:'首批八种，PNG 与无损 WebP 均实际解码。所有坐标由左上角起算。',animals:[]};
function raw(path){
 const result=spawnSync('ffmpeg',['-loglevel','error','-i',path,'-frames:v','1','-f','rawvideo','-pix_fmt','rgba','pipe:1'],{maxBuffer:8*1024*1024});assert.equal(result.status,0,result.stderr.toString());assert.equal(result.stdout.length,512*512*4);return result.stdout;
}
for(const animal of animals){
 const folder=base+animal.animalId+'/';
 const png=raw(folder+'collection.png'),webp=raw(folder+'collection.webp'),shadow=raw(folder+'silhouette.webp'),shadowPng=raw(folder+'silhouette.png');
 let alphaDifferences=0,visibleRgbDifferences=0,nonMonochrome=0,visible=0,partial=0,x0=512,x1=-1,y0=512,y1=-1;
 for(let i=0;i<png.length;i+=4){
   const alpha=png[i+3];
   if(alpha!==shadow[i+3]||alpha!==webp[i+3]||alpha!==shadowPng[i+3])alphaDifferences++;
   if(!alpha)continue;visible++;if(alpha<255)partial++;
   const x=i/4%512,y=Math.floor(i/4/512);x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
   if(png[i]!==webp[i]||png[i+1]!==webp[i+1]||png[i+2]!==webp[i+2])visibleRgbDifferences++;
   for(const b of [shadow,shadowPng])if(b[i]!==48||b[i+1]!==65||b[i+2]!==66)nonMonochrome++;
 }
 assert.deepEqual([alphaDifferences,visibleRgbDifferences,nonMonochrome],[0,0,0]);
 assert.ok(partial>0&&visible>20000&&x0>=25&&x1<=486&&y0>=25&&y1<=486);
 report.animals.push({id:animal.animalId,name:animal.name,number:animal.displayNumber,sourceSize:animal.sourceSize,width:512,height:512,visible,transparent:512*512-visible,partial,extent:[x0,y0,x1,y1],alphaDifferences,visibleRgbDifferences,nonMonochrome,portraitBytes:animal.assets.collection.bytes,silhouetteBytes:animal.assets.silhouette.bytes});
}
const before=await stageContentFiles(),after=await galleryContentFiles(),manifest=files=>JSON.parse(files.get(manifestPath(JSON.parse(files.get(pointerPath)).releaseId))).manifest;
const old=manifest(before),fresh=manifest(after);
assert.deepEqual(old.levels,fresh.levels);
const catalog=JSON.parse(await readFile('public/expert100-v2/release.json','utf8')).payload.entries;
const replay=[];
for(const [i,row] of fresh.levels.entries()){
 const entry=i<10?JSON.parse(await readFile('campaign/v0251/stage1/levels/'+String(i+1).padStart(3,'0')+'.json')):catalog.find(e=>e.levelId===row.levelId);
 assert.equal(createHash('sha256').update(canonical(entry.level)).digest('hex'),row.sha256);
 assert.equal(row.animalId,entry.animalId);assert.ok(await verifyProof(entry));
 replay.push({levelId:row.levelId,animalId:row.animalId,boardSha256:row.sha256,slots:entry.proof.capacity,usesTools:entry.proof.usesTools,steps:entry.proof.path.length});
}
await writeFile('docs/cartoon-gallery/replay.json',JSON.stringify(replay,null,2)+'\n');
report.boardCount=fresh.levels.length;report.boardHashesUnchanged=true;
report.originalAnimalCount=fresh.animals.length;report.unchangedPixelGalleryAnimals=92;
report.newArtBytes=report.animals.reduce((s,a)=>s+a.portraitBytes+a.silhouetteBytes,0);
const oldIds=new Set(old.animals.filter(a=>animals.some(r=>r.animalId===a.animalId)).flatMap(a=>Object.values(a.assets)));
report.oldEightAssetBytes=old.assets.filter(a=>oldIds.has(a.sha256)).reduce((s,a)=>s+a.bytes,0);
async function tree(path){let list=[];for(const row of await readdir(path,{withFileTypes:true})){const file=resolve(path,row.name);if(row.isDirectory())list.push(...await tree(file));else list.push(file);}return list;}
const player=await tree('gallery-dist');
report.playerFileCount=player.length;report.playerBytes=0;for(const f of player)report.playerBytes+=(await readFile(f)).length;
const pixelFiles=(await tree('assets/animal-library')).filter(f=>/[/\\](?:small|medium|large|collection|silhouette)\.png$/.test(f));
assert.equal(pixelFiles.length,500);
const gitPath=f=>f.replaceAll('\\','/').slice(process.cwd().length+1);
const tracked=spawnSync('git',['ls-tree','-r','4194c9a','assets/animal-library'],{encoding:'utf8',maxBuffer:12e6});
const blobShas=new Map(tracked.stdout.trimEnd().split(/\r?\n/).map(line=>{const [header,path]=line.split('\t');return [path,header.split(' ')[2]];}));
for(const path of pixelFiles){const bytes=await readFile(path);const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');assert.equal(actual,blobShas.get(gitPath(path)));}
report.checkedOriginalPixelPngs=pixelFiles.length;
await writeFile('docs/cartoon-gallery/quality.json',JSON.stringify(report,null,2)+'\n');