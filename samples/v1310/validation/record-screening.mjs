// Run only when a recommendation is rejected and replaced. The screening
// archive is independent and never enters the final paired count.
import {createHash} from 'node:crypto';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {ids} from './common.mjs';
import assert from 'node:assert/strict';
const id=process.argv[2];assert(ids.includes(id));
const src='samples/v1310/proposal/';
const stats=JSON.parse(readFileSync(src+'data/'+id+'.stats.json','utf8'));
assert.equal(stats.fingerprint,process.argv[3]);
const dst='samples/v1310/validation/screened/'+id+'-'+stats.fingerprint.slice(0,10)+'/';
mkdirSync(dst,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const file of ['data/'+id+'.json','data/'+id+'.stats.json','data/'+id+'.proof.json','analysis/new/'+id+'-branches.json']){
 const bytes=readFileSync(src+file);
 if(file==='data/'+id+'.json')assert.equal(sha(bytes),stats.levelFileSha256);
 else assert.equal(JSON.parse(bytes).fingerprint,stats.fingerprint);
 const target=dst+file.split('/').at(-1);
 if(existsSync(target))assert.equal(sha(readFileSync(target)),sha(bytes));
 else writeFileSync(target,bytes);
}
for(const g of stats.groups){
 for(const suffix of ['json.gz','json']){
  const file=id+'-'+g.group+'.'+suffix,bytes=readFileSync(src+'analysis/new/'+file);
  if(suffix==='json.gz')assert.equal(g.traceSha256,sha(bytes));
  else assert.equal(JSON.parse(bytes).fingerprint,stats.fingerprint);
  if(existsSync(dst+file))assert.equal(sha(readFileSync(dst+file)),sha(bytes));
  else writeFileSync(dst+file,bytes);
 }
}
writeFileSync(dst+'excluded.json',JSON.stringify({status:'not selected',includedInFinalPairedCount:false,stats},null,2)+'\n');
