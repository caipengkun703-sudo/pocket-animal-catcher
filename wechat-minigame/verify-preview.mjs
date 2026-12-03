// Check the official preview receipt. DevTools may silently omit an extension
// even when the same pictures load in a local simulator or file-based test.
import assert from 'node:assert/strict';
import {readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export function checkReceipt(invoice, expected) {
  const items=invoice?.size?.packages;
  assert.ok(Array.isArray(items),'微信预览回执缺少分包体积');
  const sizes=new Map(items.map(({name,size})=>[name.replace(/^\/+|\/+$/g,''),size]));
  assert.equal(sizes.size,items.length,'回执中有重复的包名');
  assert.deepEqual([...sizes.keys()].sort(),['TOTAL',...expected.keys()].sort(),'官方回执与构建目录包名不符');
  let total=0;
  const packages=[];
  for(const [name,rawStaticBytes] of expected){
    const officialBytes=sizes.get(name);
    assert.ok(Number.isSafeInteger(officialBytes)&&officialBytes>=rawStaticBytes,
      '微信分发包缺少资源：'+name+' 官方 '+officialBytes+' 字节，登记静态资源共 '+rawStaticBytes+' 字节');
    packages.push({name,rawStaticBytes,officialBytes});
    total+=officialBytes;
  }
  assert.equal(total,invoice.size.total);
  assert.equal(total,sizes.get('TOTAL'));
  assert.ok(total<=30*1024*1024 && sizes.get('main')<=4*1024*1024,'微信官方报告包体超限');
  return {total,packages};
}

export async function verifyCandidateReceipt(invoicePath, directory) {
  const root=fileURLToPath(new URL('./',import.meta.url));
  const dist=directory??join(root,'dist');
  const game=JSON.parse(await readFile(join(dist,'game.json'),'utf8'));
  const expected=new Map([['main',0],...game.subpackages.map(({name})=>[name,0])]);
  const files=await readdir(dist,{recursive:true,withFileTypes:true});
  let newestBuild=0;
  for(const f of files){
    if(!f.isFile()||f.name==='project.private.config.json')continue;
    const path=join(f.parentPath,f.name),meta=await stat(path);
    newestBuild=Math.max(newestBuild,meta.mtimeMs);
    // Count every static payload, even a newly introduced extension DevTools might skip.
    if(f.name==='game.js'||f.name==='game.json'||f.name==='project.config.json')continue;
    const group=f.parentPath.slice(dist.length+1).split(/[/\\]/)[0];
    const key=expected.has(group)?group:'main';
    expected.set(key,expected.get(key)+meta.size);
  }
  assert.ok((await stat(invoicePath)).mtimeMs>=newestBuild,'该预览回执早于当前构建，请重新生成预览');
  const invoice=JSON.parse(await readFile(invoicePath,'utf8'));
  return checkReceipt(invoice,expected);
}

async function verify(){
  for(const [folder,build,report] of [
    ['preview-local','dist','preview-sizes'],
    ['preview-test-local','dist-test','preview-test-sizes']
  ]){
    const invoice=fileURLToPath(new URL('./'+folder+'/preview-info.json',import.meta.url));
    const directory=fileURLToPath(new URL('./'+build,import.meta.url));
    const result=await verifyCandidateReceipt(invoice,directory);
    await writeFile(new URL('../docs/v0263.1/'+report+'.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
    console.log(build+': '+result.packages.length+' packages, '+result.total+' bytes verified');
  }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)await verify();
