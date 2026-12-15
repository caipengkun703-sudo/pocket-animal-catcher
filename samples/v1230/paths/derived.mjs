// Read existing records only. Check both groups, their aggregate totals and historical derived display fields.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {fingerprint} from '../../../packages/analysis/index.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const root=resolve(here,'../../v1220')
const sha=x=>createHash('sha256').update(x).digest('hex')
const get=p=>JSON.parse(readFileSync(root+'/'+p+'.json','utf8'))
// Isolate the original pure summary function. Do not import or execute the generator.
const src=readFileSync(root+'/analysis/verify.mjs','utf8')
const fn=src.slice(src.indexOf('function summarize('),src.indexOf('function simulate('))
assert(fn.startsWith('function summarize('))
const {summarize}=await import('data:text/javascript;base64,'+Buffer.from('export '+fn).toString('base64'))
const columns=['winRate','averageSteps','averageRemaining','averagePressure','averagePairs','averageActivations']
function derived(t){
 const {wins,runs,steps,pressure,remaining,pairs,activations}=t
 return {winRate:wins/runs,averageSteps:steps/runs,averageRemaining:remaining/runs,averagePressure:pressure/(5*steps),averagePairs:pairs/runs,averageActivations:activations/runs}
}
const differences=[],issues=[],verified=[],rerun=[]
let groupRows=0,combinedRows=0,trials=0
for(const side of ['old','new'])for(const {id,frozen} of get('analysis/roster')){
 if(frozen)continue
 const f='data/'+side+'/'+id
 const stats=get(f+'.stats'),hash=await fingerprint(get(f))
 assert.equal(stats.fingerprint,hash)
 let logs=stats.groups.map(group=>{
  const file=root+'/analysis/'+side+'/'+id+'-'+group.group+'.json.gz',buf=readFileSync(file)
  assert.equal(group.traceSha256,sha(buf))
  const j=JSON.parse(gunzipSync(buf));assert.equal(j.fingerprint,hash)
  assert.equal(j.seed,group.seed)
  for(const [i,p] of group.policies.entries()){
   const rows=j.traces[i]
   assert.equal(rows.length,1000)
   const result=summarize(p.strategy,rows)
   assert.deepEqual(result.totals,p.totals)
   const refs=derived(p.totals)
   for(const field of columns) assert.equal(p[field],refs[field])
   groupRows++
   trials+=rows.length
  }
  return j
 })
 for(const [i,p] of stats.policies.entries()){
  const rows=logs.flatMap(g=>g.traces[i])
  assert.equal(rows.length,2000)
  const result=summarize(p.strategy,rows)
  assert.deepEqual(result.totals,p.totals)
  assert.equal(result.wins,p.wins)
  assert.deepEqual(result.failures,p.failures)
  const correct=derived(p.totals)
  const actual=Object.fromEntries(columns.map(k=>[k,p[k]]))
  const mismatch=columns.filter(k=>actual[k]!==correct[k])
  if(mismatch.length)differences.push({side,id,hash,strategy:p.strategy,summaryFile:f+'.stats.json',statsSha256:sha(readFileSync(root+'/'+f+'.stats.json')),
    observed:actual,correct,mismatch,matchesOtherStrategy:stats.policies.filter(x=>x!==p&&columns.every(k=>derived(x.totals)[k]===actual[k])).map(x=>x.strategy)})
  if(columns.some(k=>result[k]!==correct[k]))rerun.push({side,id,strategy:p.strategy})
  combinedRows++
 }
 verified.push({id,side,fingerprint:hash,groups:stats.groups.map(g=>g.traceSha256)})
}
const report={stage:'Stage2.2',generatorSha256:sha(src),summarizeSha256:sha(fn),nodeVersion:process.version,groupRows,combinedRows,trials,rerun,differences,verified}
console.log(groupRows,combinedRows,trials,differences.length,'disagree with direct rerun',rerun)
writeFileSync(here+'/derived-audit.json',JSON.stringify(report,null,2)+'\n')
