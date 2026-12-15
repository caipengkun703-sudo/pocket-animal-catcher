// Read-only Node.js 24 verifier. Run from any directory after unpacking.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {model,validateSource,manifest,sha,parse,baseline,source} from './tools/model.mjs'
const root=dirname(fileURLToPath(import.meta.url))
const get=f=>readFileSync(join(root,f))
assert(Number(process.versions.node.split('.')[0])>=22,'请使用 Node.js 24 或更高版本')
const hashes=manifest(get('SHA256SUMS.txt'))
function all(dir,rel=''){
 const paths=[]
 for(const item of readdirSync(dir,{withFileTypes:true})){
  const name=rel+item.name
  assert(!item.isSymbolicLink(),'不允许符号链接 '+name)
  if(item.isDirectory())paths.push(...all(join(dir,item.name),name+'/'))
  else if(item.isFile())paths.push(name)
 }
 return paths
}
const files=all(root).filter(f=>f!=='SHA256SUMS.txt')
for (const [file,hash] of hashes){
 assert(lstatSync(join(root,file)).isFile(),file)
 assert.equal(sha(get(file)),hash,file)
}
const extra=files.filter(f=>!hashes.has(f))
assert.equal(extra.length,0,'发现额外文件 '+extra.join(', '))
const n=validateSource(root)
const freeze=parse(get('freeze.json'))
assert.equal(freeze.baseline,baseline);assert.equal(freeze.source.sha256,source)
assert.equal(freeze.status,'frozen');assert.equal(freeze.productionIntegrated,false)
for(const [file,hash] of Object.entries(freeze.indexes))assert.equal(sha(get(file)),hash,file)
console.log('SHA-256 OK',hashes.size,'files. Unchanged Stage3.3 files:',n)
const report=parse(execFileSync(process.execPath,[join(root,'content','verify-210.mjs')],{maxBuffer:5000000}))
assert.deepEqual(report,parse(get('reports/replay-210.json')))
const checked=model(root,report)
assert.deepEqual(checked,freeze.checks)
assert.deepEqual(report.full,freeze.replay)
assert.equal(report.full.wins,210);assert.equal(report.full.remaining,0);assert(report.full.peak<=5)
const gallery=Object.values(parse(get('gallery/index.json')).byAnimalId)
assert.deepEqual(['approved','pending_review','to_create'].map(s=>gallery.filter(x=>x.status===s).length),[130,4,76])
console.log('PASS',baseline)
console.log('关卡协议、逐色容量、队列、绑定、原生图与12倍预览、ID、分类和档位已复核。')
console.log('分类数量',checked.categories.join(' / '),'分档',JSON.stringify(checked.labels))
console.log('五槽无道具复演',JSON.stringify(report.full))
console.log('Stage4 按 ID 检查 130 组已验收，4 组外部样例待审，76 组待制作。未把外部样例视为已验收资源。')
console.log('仅核对历史模拟记录，本程序未重新模拟玩家。')
