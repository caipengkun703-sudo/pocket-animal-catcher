// Negative controls operate on in-memory copies only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {verifyCandidate} from './candidate.mjs';

assert(process.env.STAGE6_RC_DIR,'Missing STAGE6_RC_DIR');
const dir=resolve(process.env.STAGE6_RC_DIR);
const files=new Map();
for(const e of readdirSync(dir,{recursive:true,withFileTypes:true})){
  if(!e.isFile())continue;
  const file=join(e.parentPath,e.name);
  files.set(relative(dir,file).replaceAll('\\','/'),readFileSync(file));
}
test('RC1 original output passes checks, with no unknown files',async()=>verifyCandidate(files,dir));
for(const [name,path,transform] of [
  ['wrong AppID','project.config.json',s=>s.replace('wx56489b7ba013ff7a','touristappid')],
  ['debug switch','game.json',s=>JSON.stringify({...JSON.parse(s),debug:true})],
  ['missing open data context','game.json',s=>s.replace('ranking-open-data','off')],
  ['changed ad slot','game.js',s=>s.replace('adunit-d5ee38cba21d4393','adunit-0000000000000000')],
  ['wrong energy amount','game.js',s=>s.replace('adAmount:1','adAmount:2')],
  ['local review wrapper','ranking-open-data/index.js',s=>s+'/* isolated-self */'],
  ['old namespace','ranking-open-data/index.js',s=>s.replaceAll('acf12_','old_')],
  ['unexpected source map','game.js',s=>s+'\n//# sourceMappingURL=game.js.map']
]){
  test('RC1 rejects '+name,async()=>{
    const altered=new Map(files);
    const actual=files.get(path).toString();
    const value=transform(actual);
    assert.notEqual(value,actual);
    altered.set(path,Buffer.from(value));
    await assert.rejects(verifyCandidate(altered,dir),{code:'ERR_ASSERTION'});
  });
}
test('RC1 rejects a stale file in an existing output location',async()=>{
  await assert.rejects(verifyCandidate(files,resolve('scripts/v1600')),/非构建文件/);
});
