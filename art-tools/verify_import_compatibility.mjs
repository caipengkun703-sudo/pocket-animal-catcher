#!/usr/bin/env node
/**
 * Read actual PNGs and exercise the unchanged editor conversion/application APIs.
 * This is an algorithm check, NOT a browser/Canvas or visual-recognition test.
 * Run from any directory. TypeScript must be installed locally (npm ci), or pass
 * --typescript-root <an existing project with its own installed typescript>.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {inflateSync} from 'node:zlib';

const ownRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const value=name=>{const i=args.indexOf(name);if(i<0)return null;if(!args[i+1]||args[i+1].startsWith('--'))throw Error(`Missing ${name} value`);return args[i+1];};
if(args.includes('--help')){
 console.log('node art-tools/verify_import_compatibility.mjs [--root PROJECT] [--typescript-root PROJECT] [--expected-animals 8] [--report OUTPUT.json]');
 process.exit(0);
}
const root=path.resolve(value('--root')??ownRoot),library=path.join(root,'assets','animal-library');
const output=path.resolve(value('--report')??path.join(library,'reports','import-algorithm-report.json'));
const tsRoot=path.resolve(value('--typescript-root')??root);
const ts=createRequire(path.join(tsRoot,'package.json'))('typescript');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=filename=>JSON.parse(readFileSync(filename,'utf8').replace(/^\uFEFF/,''));
async function loadTypeScript(name){
 const code=readFileSync(path.join(root,'editor','src',name),'utf8');
 const compiled=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
 return import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
}

// Dependency-free decoder for the non-interlaced 8-bit PNGs in this library.
// Unsupported PNG encodings fail explicitly, rather than being silently sampled.
function decodePng(bytes){
 assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Invalid PNG signature');
 let width,height,channels,type,palette=null,alpha=null,ended=false;
 const chunks=[];
 for(let p=8;p<bytes.length;){
  assert.ok(p+12<=bytes.length,'Truncated PNG chunk');
  const length=bytes.readUInt32BE(p),kind=bytes.toString('ascii',p+4,p+8),end=p+12+length;
  assert.ok(end<=bytes.length,'Truncated PNG chunk data');
  const data=bytes.subarray(p+8,p+8+length);
  if(kind==='IHDR'){
   assert.equal(length,13,'Invalid IHDR');width=data.readUInt32BE(0);height=data.readUInt32BE(4);
   assert.equal(data[8],8,'Only 8-bit PNG is supported by this audit decoder');type=data[9];
   channels=({0:1,2:3,3:1,4:2,6:4})[type];assert.ok(channels,'Unsupported PNG color type');
   assert.equal(data[10],0,'Unsupported PNG compression');assert.equal(data[11],0,'Unsupported PNG filter');assert.equal(data[12],0,'Interlaced PNG is not supported by this audit decoder');
   assert.ok(width>0&&height>0&&width*height<=4_000_000,'Invalid/oversized PNG');
  }else if(kind==='PLTE')palette=data;
  else if(kind==='tRNS')alpha=data;
  else if(kind==='IDAT')chunks.push(data);
  else if(kind==='IEND'){ended=true;assert.equal(end,bytes.length,'Trailing PNG data');break;}
  p=end;
 }
 assert.ok(ended&&width&&height&&chunks.length,'Incomplete PNG');
 const inflated=inflateSync(Buffer.concat(chunks)),stride=width*channels;
 assert.equal(inflated.length,(stride+1)*height,'Unexpected decoded PNG length');
 const raw=new Uint8Array(stride*height);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){
  const filter=inflated[y*(stride+1)];assert.ok(filter<=4,'Unknown PNG filter');
  for(let x=0;x<stride;x++){
   const i=y*stride+x,a=x>=channels?raw[i-channels]:0,b=y?raw[i-stride]:0,c=y&&x>=channels?raw[i-stride-channels]:0;
   const predictor=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);
   raw[i]=(inflated[y*(stride+1)+x+1]+predictor)&255;
  }
 }
 const rgba=new Uint8ClampedArray(width*height*4);
 for(let i=0;i<width*height;i++){
  const s=i*channels,d=i*4;
  if(type===6)rgba.set(raw.subarray(s,s+4),d);
  else if(type===2){rgba.set(raw.subarray(s,s+3),d);rgba[d+3]=alpha&&raw[s]===alpha.readUInt16BE(0)&&raw[s+1]===alpha.readUInt16BE(2)&&raw[s+2]===alpha.readUInt16BE(4)?0:255;}
  else if(type===3){const p=raw[s]*3;assert.ok(palette&&p+3<=palette.length,'Invalid palette index');rgba.set(palette.subarray(p,p+3),d);rgba[d+3]=alpha?.[raw[s]]??255;}
  else{rgba[d]=rgba[d+1]=rgba[d+2]=raw[s];rgba[d+3]=type===4?raw[s+1]:alpha&&raw[s]===alpha.readUInt16BE(0)?0:255;}
 }
 return {width,height,rgba};
}
const hex=(rgba,i)=>'#'+[rgba[i*4],rgba[i*4+1],rgba[i*4+2]].map(n=>n.toString(16).padStart(2,'0')).join('');
const {convertPixels,maskBackground}=await loadTypeScript('image-conversion.ts');
const {imagePlan,fullCrop,targetRange}=await loadTypeScript('image-geometry.ts');
const {imageLevel}=await loadTypeScript('image-workflow.ts');
const {createDraft,assertDraftLevel,pixelStats}=await import(pathToFileURL(path.join(root,'packages/editor-model/index.js')));
const {createRules}=await import(pathToFileURL(path.join(root,'packages/core/index.js')));
const {assertLevel}=await import(pathToFileURL(path.join(root,'packages/level-format/index.js')));
const manifest=json(path.join(library,'manifest.json')),database=json(path.join(root,'packages/operations/animals.json'));
const sourceById=new Map(database.animals.map(a=>[a.animalId,a]));
const selected=manifest.animals.filter(a=>a.status==='ready');
const expected=Number(value('--expected-animals')??8);
assert.equal(selected.length,expected,'Unexpected number of produced animals (pending animals are not tested)');
assert.equal(new Set(selected.map(a=>a.animalId)).size,selected.length,'Duplicate animal ID');
const sizes={small:{size:22,min:300,max:400},medium:{size:26,min:400,max:500},large:{size:28,min:500,max:600}};
const records=[];
for(const animal of selected){
 for(const [variant,limits] of Object.entries(sizes)){
  const row={animalId:animal.animalId,name:animal.name,categoryId:animal.categoryId,displayNumber:animal.displayNumber,variant,file:animal.files?.[variant],status:'failed'};
  try{
   const db=sourceById.get(animal.animalId);assert.ok(db,'Unknown animal ID');
   for(const key of ['name','categoryId','displayNumber'])assert.equal(animal[key],db[key],`Animal ${key} changed`);
   assert.equal(typeof row.file,'string','Missing PNG mapping');const filename=path.resolve(library,row.file);
   assert.ok(filename.startsWith(library+path.sep),'Asset path escapes library');
   const bytes=readFileSync(filename),source=decodePng(bytes),{width,height,rgba}=source;
   row.sourceSha256=sha(bytes);row.width=width;row.height=height;
   assert.equal(width,limits.size);assert.equal(height,limits.size);
   const active=[],colors=new Map();let transparent=0;
   for(let i=0;i<width*height;i++){
    assert.ok(rgba[i*4+3]===0||rgba[i*4+3]===255,'Partially transparent pixel');
    if(!rgba[i*4+3]){transparent++;continue;}
    active.push(i);const c=hex(rgba,i);colors.set(c,(colors.get(c)??0)+1);
   }
   row.sourceCount=active.length;row.sourcePalette=[...colors].map(([hex,pixels])=>({hex,pixels}));
   assert.ok(transparent>0,'No transparent background');assert.equal(colors.size,6,'Not exactly six effective colors');
   assert.ok(active.length>=limits.min&&active.length<=limits.max,'Effective pixel count outside variant target');
   const plan=imagePlan(fullCrop(),width,height,width,'contain');
   assert.deepEqual(plan,{source:{x:0,y:0,w:width,h:height},destination:{x:0,y:0,w:width,h:height}},'Native-size import is not an identity sampling plan');
   const original=Buffer.from(rgba),settings={background:'alpha',tolerance:0,alphaThreshold:80,paletteMode:'extract',existingPalette:[...colors.keys()]};
   const mask=maskBackground(rgba,width,height,settings).mask;
   assert.equal(mask.filter(v=>!v).length,active.length,'Alpha masking changed opaque pixel count');
   const converted=convertPixels(rgba,width,height,settings);
   assert.deepEqual(converted,convertPixels(rgba,width,height,settings),'Non-deterministic conversion');
   assert.equal(converted.count,active.length);assert.equal(converted.cells.length,width*height);
   assert.deepEqual([...converted.palette].sort(),[...colors.keys()].sort(),'Automatic extraction changed the six source colors');
   const comparePixels=result=>{for(let i=0;i<width*height;i++)assert.equal(result.cells[i]<0?null:result.palette[result.cells[i]],rgba[i*4+3]?hex(rgba,i):null,`Pixel geometry/color changed at ${i}`);};
   comparePixels(converted);
   const existing=convertPixels(rgba,width,height,{...settings,paletteMode:'existing'});comparePixels(existing);
   assert.deepEqual(Buffer.from(rgba),original,'Conversion mutated source RGBA');
   const previous=createDraft({id:`draft-art-import-${animal.animalId}-${variant}`,order:31,size:width,name:animal.name}).level;
   const application={...converted,size:width,name:animal.name,sourceName:path.basename(filename),targetPixels:targetRange(limits.min,limits.max,width)};
   const applied=imageLevel(previous,application);assertDraftLevel(applied);
   assert.deepEqual(applied.board.cells,converted.cells);assert.deepEqual(applied.palette,converted.palette);assert.deepEqual(applied.queue,[[],[],[],[]]);
   assert.ok(previous.board.cells.every(c=>c===-1),'Applying image mutated previous draft');
   const rules=createRules({size:width,levelIndex:applied.rules.legacyLevelIndex,seed:applied.generation.seed,bondMilestones:applied.rules.bondMilestones});
   const generated=rules.generate(applied.board.cells,applied.generation.seed+applied.rules.legacyLevelIndex,applied.generation.difficulty);
   const withQueue={...applied,queue:generated.q};assertLevel(withQueue);
   const stats=pixelStats(withQueue);assert.equal(stats.balanced,true);assert.equal(stats.total,active.length);
   row.resultCount=converted.count;row.resultPalette=converted.palette;row.generatedBallCount=stats.balls;row.generatedColorCapacity=stats.capacity;
   row.checks={nativeDimensions:true,transparentMask:true,sixExactSourceColors:true,pixelPositionsAndColors:true,reproducible:true,draftApplication:true,sourceUnchanged:true,existingPaletteWhenIdentical:true,generatorCapacityConservation:true};
   row.status='passed';
  }catch(error){row.error=error.stack??String(error);}
  records.push(row);console.log(`${row.status.toUpperCase()} ${animal.name} ${variant}${row.error?' — '+row.error.split('\n')[0]:` ${row.resultCount} pixels / ${row.generatedBallCount} balls`}`);
 }
}
const report={
 format:'animal-library-import-algorithm-report',version:1,executedAt:new Date().toISOString(),
 testKind:'actual PNG decode + existing TypeScript conversion/application + shared generator; not browser acceptance',
 nodeVersion:process.version,typescriptVersion:ts.version,animalsTested:selected.length,pngsTested:records.length,
 passed:records.filter(r=>r.status==='passed').length,failed:records.filter(r=>r.status==='failed').length,
 editorSourceHashes:Object.fromEntries(['image-conversion.ts','image-geometry.ts','image-workflow.ts','ImageImporter.vue'].map(f=>[f,sha(readFileSync(path.join(root,'editor/src',f)))])),
 recommendedUiSettings:{size:'match native PNG: small=22, medium=26, large=28',fit:'contain',crop:{x:0,y:0,w:1,h:1},zoomPercent:100,centerXPercent:50,centerYPercent:50,background:'alpha',alphaThreshold:80,paletteMode:'extract',manualPalette:null,targetPixels:sizes},
 limitations:[
  'Browser decode, Canvas sampling, UI controls, secondary edits and persistence are checked separately by actual browser acceptance.',
  'ImageImporter enables smooth resampling. Non-native target size, zoom or fractional cropping can mix colors; preserve full image at the exact native size for lossless import.',
  'Automatic extraction may reorder palette indices. Exact RGB reconstructed at each opaque pixel is the compatibility requirement.',
  'Using a different current-draft palette or manual replacement intentionally changes colors. Existing-palette mode is lossless only if the current six colors match the PNG.',
  'Queue generation and capacity conservation do not prove that a level is solvable. No playable level or official publication is created by this script.',
  'This audit decoder accepts non-interlaced 8-bit PNG. Full asset quality validation uses Pillow independently.'
 ],records
};
mkdirSync(path.dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(`Report: ${output}\n${report.passed}/${records.length} passed`);
if(report.failed)process.exitCode=1;
