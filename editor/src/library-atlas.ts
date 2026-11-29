import {clone,sha,type Asset,type Library} from '../../packages/operations/model.mjs';
import {decodeNativePng} from './native-png.ts';
import {loadArtwork,type ArtEntry} from './library-catalog.ts';

async function readAsset(entry:ArtEntry,kind:'collection'|'silhouette',signal?:AbortSignal):Promise<Asset>{
  const bytes=await loadArtwork(entry,kind,signal);
  const image=await decodeNativePng(bytes);
  if(image.width!==512||image.height!==512)throw Error('图鉴素材必须为 512 × 512');
  const hash=await sha(bytes);
  const chunks:string[]=[];
  for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return {assetId:'asset-'+hash,sha256:hash,dataUrl:'data:image/png;base64,'+btoa(chunks.join(''))};
}
export async function prepareAtlas(entry:ArtEntry,signal?:AbortSignal){
  const [image,silhouette]=await Promise.all([readAsset(entry,'collection',signal),readAsset(entry,'silhouette',signal)]);
  return {image,silhouette};
}
export function withAtlas(workspace:Library,animalId:string,pair:Awaited<ReturnType<typeof prepareAtlas>>){
  const next=clone(workspace),animal=next.animals.find(a=>a.animalId===animalId);
  if(!animal)throw Error('该动物已从工作目录移除，请刷新资料库');
  next.assets[pair.image.assetId]=pair.image;
  next.assets[pair.silhouette.assetId]=pair.silhouette;
  animal.image=pair.image.assetId;
  animal.silhouette={mode:'asset',assetId:pair.silhouette.assetId};
  return next;
}
