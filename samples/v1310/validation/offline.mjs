// Build this read-only verifier with esbuild in the source checkout; run verify-review.mjs from the extracted review ZIP.
import {readFileSync,existsSync} from 'node:fs'
import {dirname,resolve,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {fingerprint,replayPath,context,transition} from '../../../packages/analysis/index.mjs'
const root=dirname(fileURLToPath(import.meta.url))
const bytes=f=>{const p=resolve(root,f),s=relative(root,p);assert(!s.startsWith('..')&&!isAbsolute(s));return readFileSync(p)}
const json=f=>JSON.parse(bytes(f))
const sha=b=>createHash('sha256').update(b).digest('hex')
if(existsSync(resolve(root,'SHA256SUMS.txt'))){
 const rows=String(bytes('SHA256SUMS.txt')).trim().split(/\r?\n/)
 for(const line of rows)assert.equal(sha(bytes(line.slice(66))),line.slice(0,64),line)
 console.log('Archive file digests verified',rows.length)
}
const report=json('validation/comparison.json'),signals=json('paths/signals.json')
assert.deepEqual(report.levels.map(x=>x.order).sort(),[132,135,144,145,159,163,164])
const frozen=existsSync(resolve(root,'candidate-175/reports/candidate-175.json'))?json('candidate-175/reports/candidate-175.json').levels:null
let steps=0,paired=0,decisions=0
for(const row of report.levels){
 const id=row.id
 const a=json('original/data/'+id+'.json'),b=json('proposal/data/'+id+'.json'),swaps=structuredClone(a)
 if(frozen){
   const original=frozen[row.order-1]
   assert.equal(original.fingerprint,row.original.fingerprint)
   assert.equal(original.data.sha256,row.original.fileSha256)
   assert.equal(original.V2,row.original.V2)
 }
 for(const [col,one,two] of row.changes){
  const lane=swaps.queue[col-1],x=lane[one-1],y=lane[two-1]
  assert(!x.bond&&!x.pendingBond&&!y.bond&&!y.pendingBond)
  lane[one-1]=y;lane[two-1]=x
 }
 assert.deepEqual(swaps,b)
 assert.equal(row.original.label,row.proposal.label)
 const logs=[]
 for(const [side,l] of [['original',a],['proposal',b]]){
  const score=row[side],proof=json(side+'/data/'+id+'.proof.json')
  assert.equal(score.fileSha256,sha(bytes(side+'/data/'+id+'.json')))
  assert.equal(await fingerprint(l),score.fingerprint)
  assert.equal(proof.fingerprint,score.fingerprint)
  assert(proof.capacity===5&&!proof.usesTools&&!proof.ad&&!proof.rescue)
  const {frames}=replayPath(l,proof.path)
  assert.equal(frames.at(-1).status,'win')
  assert.equal(frames.at(-1).remainingPixels,0)
  assert(frames.every(f=>f.pressure.allocationOccupancy<=5))
  assert.equal(proof.path.length,score.steps)
  steps+=score.steps
  const z=json('paths/'+side+'/'+id+'.json'),s=signals.find(x=>x.id===id)[side]
  assert.deepEqual(s.summary,z.summary)
  assert.equal(z.summary.unknown+z.summary.twoUnknown,0)
  assert.equal(z.turns.length,proof.path.length)
  for(const t of z.turns){
    assert.equal(t.column,proof.path[t.step-1]+1)
    assert.equal(t.unknown,0)
    decisions++
  }
  if(id==='N34'){
    const c=context(l),two=transition(c,transition(c,c.initial,3).state,3)
    assert.equal(two.status,'play')
    if(side==='original')assert.equal(c.rules.solveLevel(two.state,{capacity:5,total:c.total,budget:50000}).status,'unsolved')
    else {
      assert.deepEqual(s.rightTwice.cols.slice(0,2),[4,4])
      assert.equal(replayPath(l,s.rightTwice.cols.map(k=>k-1)).frames.at(-1).status,'win')
    }
  }
  assert.equal(score.groups.length,2)
  assert.notEqual(score.groups[0].seed,score.groups[1].seed)
  logs.push(score.groups.map(g=>{
    const buf=bytes(side+'/analysis/new/'+id+'-'+g.group+'.json.gz')
    assert.equal(sha(buf),g.traceSha256)
    const raw=JSON.parse(gunzipSync(buf))
    assert.equal(raw.fingerprint,score.fingerprint);assert.equal(raw.seed,g.seed)
    assert.deepEqual(raw.strategies,row.byStrategy.map(x=>x.strategy))
    return raw.traces
  }))
 }
 const seen=new Set()
 for(let k=0;k<4;k++){
  let left=0,right=0
  for(let g=0;g<2;g++){
   const first=logs[0][g][k],second=logs[1][g][k]
   assert.equal(first.length,1000);assert.equal(second.length,1000)
   for(const [j,t] of first.entries()){
     assert.equal(t.seed,second[j].seed)
     assert(!seen.has(t.seed));seen.add(t.seed)
     left+=Number(t.failure==='none');right+=Number(second[j].failure==='none')
     paired++
   }
  }
  assert.equal(left,row.original.wins[k]);assert.equal(right,row.proposal.wins[k])
 }
 console.log(row.order,id,'OK',row.original.V2,'->',row.proposal.V2)
}
assert.equal(steps,896);assert.equal(decisions,steps);assert.equal(paired,56000)
console.log({fiveSlotProofs:14,steps,decisions,paired,simulatedRunsInLogs:paired*2,opening44:'unsolved -> win'})
