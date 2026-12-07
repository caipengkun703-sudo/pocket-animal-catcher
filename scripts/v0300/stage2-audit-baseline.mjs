import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const revision='447f2d84a7703c3d8304528badb28680c3d3ebd5';
const phase=process.argv[2];
assert(['capture','compare'].includes(phase));
const output=process.env.ZOO_AUDIT_OUT??'docs/v0300-stage2/audit';
const path=join(output,'locked-inputs.json');
const hash=data=>createHash('sha256').update(data).digest('hex');
const files=new Set();
const want=p=>files.add(p);
for(let i=1;i<=100;i++){
  const n=String(i).padStart(3,'0');
  want(i<=3?'campaign/v0251/stage1/levels/'+n+'.json':'campaign/v0262.1-diagonal/entries/'+n+'.json');
}
for(const id of readdirSync('campaign/v0300/difficulty-v2/selected').filter(n=>n.endsWith('.json'))){
  want('campaign/v0300/difficulty-v2/selected/'+id);
  for(const role of ['collection.png','silhouette.png','metadata.json','level.png','sprite.txt'])want('assets/zoo-stage1/'+id.replace('.json','')+'/'+role);
}
for(const src of ['campaign/v0300/stage1/roster.json','public/diagonal-bonds/release.json','assets/cartoon-gallery/catalog.json',
  'assets/animal-library/manifest.json','wechat-minigame/content/Tutorial-00.json'])want(src);
const inputs=[...files].sort();
if(phase==='capture'){
  const packed=execFileSync('git',['cat-file','--batch'],{input:inputs.map(p=>revision+':'+p+'\n').join(''),maxBuffer:128*1024*1024});
  const records=[];
  let offset=0;
  for(const file of inputs){
    const end=packed.indexOf(10,offset),head=packed.toString('ascii',offset,end);
    assert.match(head,/^[a-f0-9]+ blob [0-9]+$/);
    const size=Number(head.split(' ')[2]),buffer=packed.subarray(end+1,end+1+size);
    records.push({file,bytes:size,sha256:hash(buffer)});offset=end+size+2;
  }
  writeFileSync(path,JSON.stringify({revision,files:records},null,2)+'\n');
}
const captured=JSON.parse(readFileSync(path));assert.equal(captured.revision,revision);
assert.deepEqual(inputs,captured.files.map(f=>f.file));
for(const item of captured.files){
  const current=readFileSync(item.file);
  assert.equal(current.length,item.bytes,item.file);assert.equal(hash(current),item.sha256,item.file);
}
console.log('Byte-for-byte identical to original commit:',inputs.length,'files; official boards, frozen zoo levels and artwork, practice, original catalogs.');
