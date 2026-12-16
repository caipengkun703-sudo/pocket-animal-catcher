import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import textures from './art/rc2/files.json' with {type:'json'};
import visuals from './art/rc2/visuals.json' with {type:'json'};
import gallery from './art/rc2/gallery.json' with {type:'json'};
import {packGalleryPng} from './pack-gallery.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
async function readAsset(row){
  const bytes=await readFile(new URL('./art/rc2/'+row.file,import.meta.url));
  assert.equal(sha(bytes),row.sha256,row.file);
  return bytes;
}
// Retain the historical textures for standalone design comparisons only.
export const retiredHomeFiles=Object.values(visuals.brands).flatMap(b=>[b.image+'.bin',b.atlas+'.bin']);
export async function rc2Textures(){
  // WeChat draws the approved club icon with its native game-club-home.png tile.
  const canvasTextures=textures.filter(row=>row.output!=='assets/rc2/club.webp');
  const pairs=await Promise.all(canvasTextures.map(async row=>[row.output+".bin",await readAsset(row)]));
  return new Map(pairs);
}
export async function galleryFile(path,source){
  const image=gallery[path];
  if(!image)return [path,await packGalleryPng(source)];
  assert.equal(sha(source),image.original,'Source portrait changed: '+path);
  return [image.output+".bin",await readAsset(image)];
}
export const convertedGallery=gallery;
