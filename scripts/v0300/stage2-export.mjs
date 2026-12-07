// Read-only development export. Proofs are never imported by either player's build.
import {mkdir,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readOfficialEntries,readZooRelease} from './stage2-content.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
const entries=await readOfficialEntries();
const base=JSON.parse(readFileSync('packages/operations/animals.json','utf8'));
const zoo=await readZooRelease();
const animals=[...base.animals.map(a=>({...a,collection:'assets/cartoon-gallery/'+a.animalId+'/collection.png',
  silhouette:'assets/cartoon-gallery/'+a.animalId+'/silhouette.png'})),...zoo.map(({animal,assetBase})=>({
  animalId:animal.animalId,categoryId:'zoo',displayNumber:animal.displayNumber,name:animal.name,description:animal.caption,
  collection:assetBase+'collection.png',silhouette:assetBase+'silhouette.png',board:assetBase+'level.png'}))];
assert.equal(animals.length,125);assert.equal(entries.length,125);
for(const e of entries){
  assert(await verifyProof(e),e.levelId);const animal=animals.find(a=>a.animalId===e.animalId);assert(animal);
  animal.levelId=e.levelId;animal.formalOrder=e.sortOrder;
  for(const f of [animal.collection,animal.silhouette])assert(readFileSync(f).length>0);
}
const out='docs/v0300-stage2/release/';await mkdir(out,{recursive:true});
await writeFile(out+'125-levels.json',JSON.stringify(entries)+'\n');
await writeFile(out+'125-animals.json',JSON.stringify({categories:[...base.categories,{categoryId:'zoo',name:'动物园动物',sortOrder:5}],
  animals:animals.sort((a,b)=>a.displayNumber-b.displayNumber)},null,2)+'\n');
console.log('Exported complete editor/QA dataset:',entries.length,'levels with proofs and',animals.length,'catalog mappings.');
