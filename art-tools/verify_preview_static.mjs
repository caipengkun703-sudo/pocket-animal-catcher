#!/usr/bin/env node
/** Static read-only verification, not browser or visual acceptance. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const library=path.join(project,'assets','animal-library');
const projectDatabase=path.join(project,'packages','operations','animals.json');
const database=existsSync(projectDatabase)?projectDatabase:path.join(project,'art-tools','source-data','animals.json');
const parse=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const manifest=parse(path.join(library,'manifest.json'));
const sandbox={window:{}};
vm.runInNewContext(readFileSync(path.join(library,'manifest-data.js'),'utf8'),sandbox,{timeout:5000});
const data=JSON.parse(JSON.stringify(sandbox.window.ANIMAL_LIBRARY));
const report={checkedAt:new Date().toISOString(),kind:'static-data-path-check',browserAcceptance:false,checks:[],passed:false};
function check(name,fn){fn();report.checks.push({name,passed:true});}
function resolveAsset(relative){assert.equal(typeof relative,'string');assert.ok(relative.length);assert.ok(!/^(?:[a-z]+:|\/|\\)/i.test(relative));const file=path.resolve(library,relative);assert.ok(file.startsWith(library+path.sep));assert.ok(existsSync(file),`Missing ${relative}`);return file;}
function pngSize(relative){const bytes=readFileSync(resolveAsset(relative));assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(bytes.toString('ascii',12,16),'IHDR');return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];}
check('inline manifest matches JSON manifest',()=>{const {metadataById,...inlineManifest}=data;assert.deepEqual(inlineManifest,manifest);assert.ok(metadataById);});
check('offline quality data exactly matches the latest measured report',()=>{
 const measured=parse(resolveAsset('quality-report.json'));
 vm.runInNewContext(readFileSync(resolveAsset('quality-data.js'),'utf8'),sandbox,{timeout:5000});
 const offline=JSON.parse(JSON.stringify(sandbox.window.ANIMAL_LIBRARY_QUALITY));
 const expected={};for(const key of ['schemaVersion','assetVersion','stage','checkedAt','databaseSha256','manifestSha256','summary'])expected[key]=measured[key]??null;
 expected.errors=measured.errors??[];expected.warnings=measured.warnings??[];expected.animalsById={};
 for(const a of measured.animals){const item={status:a.status,passed:a.passed===true,errors:a.errors??[],warnings:a.warnings??[],variants:{}};for(const [name,v] of Object.entries(a.variants??{})){const value={};for(const key of ['path','width','height','effectivePixels','colorCount','semiTransparentPixels','palette','minDeltaE00','sha256'])if(key in v)value[key]=v[key];Object.assign(value,{passed:v.passed===true,errors:v.errors??[],warnings:v.warnings??[]});item.variants[name]=value;}expected.animalsById[a.animalId]=item;}
 assert.deepEqual(offline,expected);
 assert.equal(offline.manifestSha256,createHash('sha256').update(readFileSync(path.join(library,'manifest.json'))).digest('hex'),'Quality report does not describe the current manifest');
 assert.equal(offline.assetVersion,manifest.assetVersion);assert.equal(offline.stage,manifest.stage);assert.equal(offline.databaseSha256,manifest.sourceDatabaseSha256);
});
check('100 unchanged catalog identities and four categories',()=>{const db=parse(database);assert.equal(data.animals.length,100);assert.deepEqual(data.categories,db.categories);assert.equal(data.categories.length,4);for(const a of data.animals){const source=db.animals.find(x=>x.animalId===a.animalId);assert.ok(source);for(const key of ['name','categoryId','displayNumber'])assert.equal(a[key],source[key]);}assert.equal(new Set(data.animals.map(a=>a.animalId)).size,100);});
const ready=data.animals.filter(a=>a.status==='ready');
check('declared production stage matches actual catalog completeness',()=>{if(data.stage===1){assert.equal(ready.length,8);assert.equal(data.animals.filter(a=>a.status==='pending').length,92);}else{assert.equal(data.stage,2);assert.equal(data.styleApproved,true);assert.equal(ready.length,data.expectedReadyAnimals);if(data.productionStatus==='complete'){assert.equal(ready.length,100);assert.equal(data.animals.filter(a=>a.status==='pending').length,0);}else assert.equal(data.productionStatus,'in-progress');}for(const a of data.animals.filter(a=>a.status==='pending'))assert.equal(a.files,null);});
check('preview HTML local dependencies and JavaScript syntax',()=>{const html=readFileSync(path.join(library,'animal-library-preview.html'),'utf8');for(const file of ['preview.css','preview.js','manifest-data.js','quality-data.js']){assert.ok(html.includes(`"${file}"`));resolveAsset(file);}assert.ok(html.indexOf('src="quality-data.js"')<html.indexOf('src="preview.js"'));new vm.Script(readFileSync(path.join(library,'preview.js'),'utf8'));assert.ok(!/https?:\/\//i.test(html),'Preview must not depend on network assets');});
let primaryPngFiles=0,simulationPngFiles=0;
for(const animal of ready){
 check(`${animal.animalId}: metadata matches embedded preview data`,()=>{assert.deepEqual(data.metadataById[animal.animalId],parse(resolveAsset(animal.files.metadata)));resolveAsset(animal.files.palette);});
 const meta=data.metadataById[animal.animalId];
 for(const [key,side] of [['small',22],['medium',26],['large',28],['collection',512],['silhouette',512]]){
  check(`${animal.animalId}/${key}: PNG path and preview statistics`,()=>{assert.deepEqual(pngSize(animal.files[key]),[side,side]);primaryPngFiles++;const v=meta.variants[key];assert.equal(v.width,side);assert.equal(v.height,side);assert.ok(Array.isArray(v.errors));assert.equal(v.errors.length,0);assert.equal(v.semiTransparentPixels,0);assert.equal(v.palette.reduce((sum,c)=>sum+c.count,0),v.effectivePixels);for(const c of v.palette){assert.match(c.hex,/^#[0-9a-f]{6}$/i);assert.ok(Math.abs(c.percentage-c.count/v.effectivePixels*100)<1e-8);}if(key!=='silhouette'){assert.equal(v.palette.length,6);assert.equal(v.colorCount,6);assert.ok(v.minDeltaE00>=30);}});
 }
 for(const mode of ['grayscale','protanopia','deuteranopia','tritanopia']){
  check(`${animal.animalId}/${mode}: real auxiliary PNG path`,()=>{assert.deepEqual(pngSize(meta.previews[mode]),[28,28]);simulationPngFiles++;});
 }
}
report.passed=true;report.summary={catalogAnimals:100,readyAnimals:ready.length,pendingAnimals:data.animals.filter(a=>a.status==='pending').length,primaryPngFiles,simulationPngFiles,checks:report.checks.length};
report.limitations=['Only local paths, metadata contracts, PNG signature/IHDR and JavaScript syntax were checked.','Full PNG decoding and numerical quality are checked by validate_library.py.','No browser was controlled, no DOM interactions or file downloads were claimed by this script.'];
const destination=path.join(library,'reports','preview-static-report.json');mkdirSync(path.dirname(destination),{recursive:true});writeFileSync(destination,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,...report.summary,report:path.relative(project,destination)}));
