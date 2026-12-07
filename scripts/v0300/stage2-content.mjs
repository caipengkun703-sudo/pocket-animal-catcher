import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {canonical} from '../../packages/analysis/index.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {assetPath,levelPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';
import {readDiagonalEntries} from '../diagonal-bonds/release-entries.mjs';
import {diagonalPlayerFiles} from '../diagonal-bonds/content.mjs';

const root=new URL('../../',import.meta.url);
const read=path=>readFile(new URL(path,root));
const json=async path=>JSON.parse(await read(path));
const encode=value=>Buffer.from(canonical(value));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export const zooCategory={categoryId:'zoo',name:'动物园动物',sortOrder:5};

export async function readZooRelease(){
  const [{animals},accepted]=await Promise.all([json('campaign/v0300/stage2/roster.json'),json('campaign/v0300/stage1/roster.json')]);
  const ids=new Map(accepted.names.map(a=>[a.animalId,a]));
  const samples=new Set(accepted.samples.map(a=>a.animalId));
  assert.equal(ids.size,25);
  assert.equal(new Set(animals.map(a=>a.animalId)).size,ids.size);
  const rows=await Promise.all(animals.map(async animal=>{
    const original=ids.get(animal.animalId);
    assert.equal(original?.name,animal.name);
    assert.equal(original.displayNumber,animal.displayNumber);
    assert.equal(!!animal.sample,samples.has(animal.animalId));
    const source=animal.sample?'campaign/v0300/difficulty-v2/selected':'campaign/v0300/stage2/levels';
    const entry=await json(source+'/'+animal.animalId+'.json');
    assert.equal(entry.animalId,animal.animalId);
    assert.equal(entry.level.id,entry.levelId);
    assert.equal(entry.level.referenceSolution,undefined);
    assert.notEqual(entry.enabled,false);
    assert.notEqual(entry.archived,true);
    assert.equal(entry.level.board.width,animal.width);
    assert.equal(entry.level.board.height,animal.height);
    return {entry,animal:{...animal,displayNumber:original.displayNumber},assetBase:'assets/'+(animal.sample?'zoo-stage1/':'zoo-stage2/')+animal.animalId+'/'};
  }));
  return rows.sort((a,b)=>a.animal.order-b.animal.order);
}
export async function readOfficialEntries(){
  const [base,zoo]=await Promise.all([readDiagonalEntries(),readZooRelease()]);
  for(const [index,{animal}] of zoo.entries())assert.equal(animal.order,base.length+index+1);
  const entries=[...base,...zoo.map(({entry,animal})=>({...entry,name:animal.name,sortOrder:animal.order,
    enabled:true,archived:false,analysisSummary:entry.analysisSummary??null}))];
  for(const key of ['levelId','animalId'])assert.equal(new Set(entries.map(e=>e[key])).size,entries.length);
  return entries;
}
export async function officialPlayerFiles(){
  const [files,zoo]=await Promise.all([diagonalPlayerFiles(),readZooRelease()]);
  const prior=JSON.parse(files.get(pointerPath)),oldPath=manifestPath(prior.releaseId);
  const {manifest}=JSON.parse(files.get(oldPath));
  manifest.categories.push(zooCategory);
  for(const {entry,animal,assetBase} of zoo){
    await verifyProof(entry);
    assert.equal(animal.order,manifest.levels.length+1);
    const sha256=entry.proof.fingerprint;
    manifest.levels.push({levelId:entry.levelId,animalId:entry.animalId,name:animal.name,version:entry.version,sortOrder:animal.order,sha256});
    files.set(levelPath(sha256),encode(entry.level));
    const art={};
    for(const role of ['collection','silhouette']){
      const webp=!animal.sample;
      const mime=webp?'image/webp':'image/png';
      const bytes=await read(assetBase+role+(webp?'.webp':'.png'));
      const digest=hash(bytes);
      if(webp){
        assert.equal(bytes.toString('ascii',12,16),'VP8L','无损图鉴格式');
        const size=bytes.readUInt32LE(21);
        assert.equal((size&0x3fff)+1,512);assert.equal(((size>>>14)&0x3fff)+1,512);
      }else{
        assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
        assert.equal(bytes.readUInt32BE(16),512);assert.equal(bytes.readUInt32BE(20),512);
      }
      art[role]=digest;
      if(!files.has(assetPath(digest,mime))){
        manifest.assets.push({sha256:digest,mime,bytes:bytes.length,width:512,height:512});
        files.set(assetPath(digest,mime),bytes);
      }
    }
    manifest.animals.push({animalId:animal.animalId,name:animal.name,categoryId:zooCategory.categoryId,description:animal.caption,
      sortOrder:animal.displayNumber,displayNumber:animal.displayNumber,enabled:true,version:1,assets:art,galleryArt:'0.30.0',galleryCaption:animal.caption});
  }
  for(const [list,key] of [[manifest.animals,'animalId'],[manifest.levels,'levelId'],[manifest.animals,'displayNumber']]){
    assert.equal(new Set(list.map(row=>row[key])).size,list.length);
  }
  manifest.releaseId=3000000;
  const pointer={releaseId:manifest.releaseId,sha256:hash(encode(manifest))};
  files.delete(oldPath);files.set(manifestPath(pointer.releaseId),encode({...pointer,manifest}));files.set(pointerPath,encode(pointer));
  return files;
}

export async function editorCatalogBytes(summary=false){
  const entries=await readOfficialEntries();
  if(summary)return encode(entries.map(({levelId,animalId})=>({levelId,animalId})));
  // This route belongs to the development editor. Player distributions contain only board fingerprints.
  const rows=[];
  for(const entry of entries){
    await verifyProof(entry);
    const {levelId,animalId,sortOrder,name,version,level,proof}=entry;
    rows.push({levelId,animalId,sortOrder,name,version,level,verifiedPath:proof.path});
  }
  return encode(rows);
}
