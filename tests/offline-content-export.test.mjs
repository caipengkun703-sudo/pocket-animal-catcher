import {before,test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {baselineContentFiles} from '../scripts/v0242/baseline-content.mjs';
import {contentFiles} from '../packages/offline-content/pack.mjs';
import {assetPath,levelPath,manifestPath,pointerPath} from '../packages/offline-content/layout.mjs';

let files;
const parsed=bytes=>JSON.parse(new TextDecoder().decode(bytes));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
before(async()=>{files=await baselineContentFiles();});
function fixture() {
  const pin=parsed(files.get(pointerPath));
  const source={
    manifest: async p=>parsed(files.get(manifestPath(p.releaseId))),
    board: async (_p,row)=>({...row,level:parsed(files.get(levelPath(row.sha256)))}),
    image: async (_p,row)=>Uint8Array.from(files.get(assetPath(row.sha256))).buffer
  };
  return {pin,source};
}
test('offline R1 has only the two public indexes, 100 validated boards and 500 original PNGs',async()=>{
  const {pin,source}=fixture(),{manifest}=await source.manifest(pin);
  assert.equal(manifest.levels.length,100);assert.equal(manifest.animals.length,100);assert.equal(files.size,602);
  assert.equal(pin.sha256,'1996db23e1d7f6933eeae29e9b5d8d7e3899bb248619aaa1132b8c867fdeec95');
  for(const e of manifest.levels){const bytes=files.get(levelPath(e.sha256));assert.equal(sha(bytes),e.sha256);assert.ok(!Object.hasOwn(parsed(bytes),'referenceSolution'));}
  for(const a of manifest.assets)assert.equal(sha(files.get(assetPath(a.sha256))),a.sha256);
});
test('freezing and exporting a release through its published DTO reproduces the built-in resource files',async()=>{
  const {pin,source}=fixture();
  assert.deepEqual(await contentFiles(pin,source),files);
});
test('whole export fails on a mismatched snapshot before reading files',async()=>{
  const {pin,source}=fixture();
  await assert.rejects(contentFiles({...pin,releaseId:2},{...source,manifest:()=>source.manifest(pin)}),/发布版本/);
});
test('an incomplete or stale level response cannot produce a downloadable offline release',async()=>{
  const {pin,source}=fixture(),first=async (p,row)=>({...await source.board(p,row),version:row.version+1});
  await assert.rejects(contentFiles(pin,{...source,board:first}),/关卡版本/);
  await assert.rejects(contentFiles(pin,{...source,image:async()=>new ArrayBuffer(24)}),/素材/);
});
