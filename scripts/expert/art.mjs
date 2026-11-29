import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
// Node 22.12 needs a TypeScript loader. Use the project's compiler only on that runtime.
async function editorModule(file){
  const url=new URL('../../editor/src/'+file+'.ts',import.meta.url);
  try{return await import(url.href);}catch(error){
    if(error.code!=='ERR_UNKNOWN_FILE_EXTENSION')throw error;
    const {default:ts}=await import('typescript');
    const js=ts.transpileModule(fs.readFileSync(url,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
    return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  }
}
const {decodeNativePng}=await editorModule('native-png');
const {nativeBoard,comparePixels,restorePixels}=await editorModule('native-pixels');
const {minimumDistance}=await editorModule('palette-distance');
export const root=new URL('../../',import.meta.url);
export const read=p=>JSON.parse(fs.readFileSync(new URL(p,root),'utf8'));
export const artBase='assets/animal-library/';
export const animals=read(artBase+'manifest.json').animals;
export const num=n=>String(n).padStart(3,'0');
export function write(path,value){
  const url=new URL(path,root);
  fs.mkdirSync(new URL('.',url),{recursive:true});
  const temp=new URL(url.href+'.'+process.pid+'.tmp');
  fs.writeFileSync(temp,JSON.stringify(value)+'\n');
  fs.renameSync(temp,url);
}
export const exists=p=>fs.existsSync(new URL(p,root));
export async function artwork(number,requestedSize){
  // Rotate habitats so each ten-level chapter visits all four collections.
  const index=(number-1)%4*25+Math.floor((number-1)/4);
  const animal=animals[index],size=requestedSize??(number<=20?'medium':'large');
  assert.ok(['medium','large'].includes(size));
  const file=artBase+animal.files[size], bytes=fs.readFileSync(new URL(file,root));
  const raster=await decodeNativePng(bytes), board=nativeBoard(raster,[]);
  const delta=minimumDistance(board.palette);
  assert.equal(comparePixels(raster,restorePixels(board)).difference,0);
  assert.ok(board.count>=400&&board.count<=800&&board.counts.every(n=>n>0)&&delta>=20);
  return {number,animalId:animal.animalId,name:animal.name,category:animal.categoryId,displayNumber:animal.displayNumber,file,
    sha256:createHash('sha256').update(bytes).digest('hex'),pixels:board.count,counts:board.counts,minDeltaE00:delta,
    board:{width:board.size,height:board.size,cells:board.cells},palette:board.palette};
}
