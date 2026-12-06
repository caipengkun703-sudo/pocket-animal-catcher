import {readFile} from 'node:fs/promises';
import {verifyProof} from '../packages/operations/model.mjs';
const root=new URL('../',import.meta.url);
const json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'));
export async function prepareZooContent({difficulty=false}={}){
  const directory=difficulty?'campaign/v0300/difficulty-v2/selected/':'campaign/v0300/stage1/levels/';
  const {samples}=await json('campaign/v0300/stage1/roster.json'),entries=[],images=new Map();
  for(const {animalId,name,caption} of samples){
    const e=await json(directory+animalId+'.json');
    await verifyProof(e);
    const stage={animalId,name,category:'动物园动物',categoryId:'zoo',caption,level:e.level,levelId:e.levelId,
      version:e.version,fingerprint:e.proof.fingerprint,displayNumber:e.level.order};
    for(const role of ['collection','silhouette']){
      const path='assets/'+animalId+'-'+role+'.png';
      images.set(path,await readFile(new URL('assets/zoo-stage1/'+animalId+'/'+role+'.png',root)));stage[role]=path;
    }
    entries.push(stage);
  }
  return {entries,images};
}
