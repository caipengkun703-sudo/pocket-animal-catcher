import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
const files=JSON.parse(readFileSync(new URL('docs/protected-v0231-baseline.json',root),'utf8'));
assert.equal(files.length,39);
for(const file of files){
 const actual=createHash('sha256').update(readFileSync(new URL(file.file,root))).digest('hex');
 assert.equal(actual,file.baseline_sha256,file.file+' differs from V0.23.1');
}
console.log('PASS: all 39 protected files match the V0.23.1 baseline SHA-256.');
