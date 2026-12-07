import type {Animal, Library} from '../../packages/operations/model.mjs';
import {decodeNativePng} from './native-png.ts';
import {nativeBoard,restorePixels,comparePixels} from './native-pixels.ts';
import {minimumDistance} from './palette-distance.ts';

export const sizes={small:22,medium:26,large:28} as const;
export type Variant=keyof typeof sizes;
export type Artwork=Variant|'collection'|'silhouette';
export type ArtEntry={animalId:string;categoryId:string;directory:string;native?:{width:number;height:number};files:Record<Artwork,string>};
export type CatalogAnimal={animal:Animal;art:ArtEntry;working:number;published:number;shipped:number};
export const basePath='/assets/animal-library/';
export function artworkPath(entry:ArtEntry,key:Artwork){
  const relative=entry.files[key];
  if(entry.native){
    const root='assets/zoo-stage';
    const allowed=key==='collection'||key==='silhouette'?[key+'.png']:['level.png'];
    if(entry.categoryId!=='zoo'||!/^animal-zoo-\d{3}$/.test(entry.animalId)||
        ![root+'1/'+entry.animalId,root+'2/'+entry.animalId].includes(entry.directory)||
        !allowed.some(file=>relative===entry.directory+'/'+file))throw Error('非法动物园素材路径');
    return '/'+relative;
  }
  const expected=entry.categoryId+'/'+entry.animalId+'/'+key+'.png';
  if(!/^[a-z0-9-]+$/i.test(entry.categoryId)||!/^[a-z0-9-]+$/i.test(entry.animalId)||relative!==expected)
    throw Error('清单素材路径与动物 ID 不一致：'+entry.animalId);
  return basePath+relative;
}
export function catalogAnimals(entries:ArtEntry[],workspace:Library,published:Library,release:readonly {animalId:string}[]=[]):CatalogAnimal[]{
  const assets=new Map(entries.map(e=>[e.animalId,e]));
  if(assets.size!==entries.length)throw Error('素材清单包含重复的动物 ID');
  const counts=(lib:Library)=>{
    const byId=new Map<string,number>();
    for(const e of lib.entries)if(e.animalId)byId.set(e.animalId,(byId.get(e.animalId)??0)+1);
    return byId;
  };
  const w=counts(workspace),p=counts(published),shipped=new Map<string,number>();
  for(const row of release)shipped.set(row.animalId,(shipped.get(row.animalId)??0)+1);
  return workspace.animals.flatMap(animal=>{
    const art=assets.get(animal.animalId);
    return art?[{animal,art,working:w.get(animal.animalId)??0,published:p.get(animal.animalId)??0,shipped:shipped.get(animal.animalId)??0}]:[];
  }).sort((a,b)=>a.animal.displayNumber-b.animal.displayNumber);
}
export function filterCatalog(rows:CatalogAnimal[],category:string,query:string,unmade:boolean){
  const term=query.trim().replace(/^#/,'').toLowerCase();
  return rows.filter(({animal,working,published,shipped})=>(!category||animal.categoryId===category)
    &&(!unmade||(!working&&!published&&!shipped))
    &&(!term||animal.name.toLowerCase().includes(term)||(/^\d+$/.test(term)&&animal.displayNumber===Number(term))));
}
export async function loadArtwork(entry:ArtEntry,key:Artwork,signal?:AbortSignal){
  const response=await fetch(artworkPath(entry,key),{signal});
  if(!response.ok)throw Error('读取素材失败（HTTP '+response.status+'）');
  return new Uint8Array(await response.arrayBuffer());
}
export async function importLibraryPixels(bytes:Uint8Array,variant:Variant,native?:{width:number;height:number}){
  const raster=await decodeNativePng(bytes);
  if(raster.width!==(native?.width??sizes[variant])||raster.height!==(native?.height??sizes[variant]))throw Error('素材实际尺寸与所选规格不一致');
  const board=nativeBoard(raster,[]);
  if(board.counts.includes(0))throw Error('素材没有实际使用全部六色');
  const diff=comparePixels(raster,restorePixels(board));
  if(diff.difference!==0)throw Error('像素校验失败，无法应用');
  return {board,diff,minimum:minimumDistance(board.palette)!};
}
