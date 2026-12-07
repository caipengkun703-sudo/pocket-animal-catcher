import roster from '../../campaign/v0300/stage2/roster.json';
import type {Library} from '../../packages/operations/model.mjs';
import type {ArtEntry} from './library-catalog';

export const zooArtwork:ArtEntry[]=roster.animals.map(a=>{
  const directory='assets/'+(a.sample?'zoo-stage1/':'zoo-stage2/')+a.animalId;
  const board=directory+'/level.png';
  return {animalId:a.animalId,categoryId:'zoo',directory,native:{width:a.width,height:a.height},
    files:{small:board,medium:board,large:board,collection:directory+'/collection.png',silhouette:directory+'/silhouette.png'}};
});

// The catalogue extension is additive. A curator's existing edits remain authoritative.
export function withZooAnimals(library:Library):Library{
  const ids=new Set(library.animals.map(a=>a.animalId)),numbers=new Set(library.animals.map(a=>a.displayNumber));
  const categories=library.categories.some(c=>c.categoryId==='zoo')?library.categories:
    [...library.categories,{categoryId:'zoo',name:roster.category,sortOrder:Math.max(0,...library.categories.map(c=>c.sortOrder))+1}];
  const animals=library.animals.slice();
  for(const a of roster.animals){
    if(ids.has(a.animalId))continue;
    // A curator can already be using this number. Keep that record editable.
    if(numbers.has(a.displayNumber))continue;
    animals.push({animalId:a.animalId,name:a.name,categoryId:'zoo',displayNumber:a.displayNumber,sortOrder:a.displayNumber,
      description:a.caption,enabled:true,image:null,silhouette:{mode:'alpha',assetId:null}});
    numbers.add(a.displayNumber);
  }
  return {...library,categories,animals};
}

export function zooNumberConflict(library:Library):string{
  const ids=new Set(library.animals.map(a=>a.animalId));
  const missing=roster.animals.filter(a=>!ids.has(a.animalId)).map(a=>'#'+a.displayNumber);
  return missing.length?'当前工作目录已有自定义动物占用 '+missing.join('、')+'。调整自定义动物编号后，可使用对应的动物园素材。':'';
}
